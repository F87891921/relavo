-- Fire hull fra sikkerhetsgjennomgangen 2026-12-20.

-- 1. espd_lever og skatteattest_lever var bare trukket tilbake fra anon og authenticated.
--    Standardretten til PUBLIC sto igjen, så begge kunne fortsatt kalles over REST.
--    Appen kaller dem med service role.
revoke execute on function public.espd_lever(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.skatteattest_lever(uuid, date, text, text, text, text) from public, anon, authenticated;
grant execute on function public.espd_lever(uuid, text, text, text, text) to service_role;
grant execute on function public.skatteattest_lever(uuid, date, text, text, text, text) to service_role;

-- 2. Kvoten for enkeltkontroll telte radene som finnes. Kunden kan slette en kontroll
--    og dermed få den tilbake. Nå telles det som er brukt.
alter table public.organisasjoner
  add column if not exists kontroller_brukt integer not null default 0,
  add column if not exists status_for_sletting text;

update public.organisasjoner o
   set kontroller_brukt = (select count(*) from public.kontroller k where k.organisasjon_id = o.id);

create or replace function public.begrens_kontroller()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_plan text; v_kjopt integer; v_brukt integer;
begin
  select plan, kontroller_kjopt, kontroller_brukt into v_plan, v_kjopt, v_brukt
    from organisasjoner where id = new.organisasjon_id for update;
  if v_plan = 'engangs' and coalesce(v_brukt, 0) >= coalesce(v_kjopt, 0) then
    raise exception 'Ingen kontroller igjen.' using hint = 'kontrollkvote';
  end if;
  update organisasjoner set kontroller_brukt = coalesce(kontroller_brukt, 0) + 1 where id = new.organisasjon_id;
  return new;
end $$;

-- 3. Betalingen åpnet kontoen på den planen organisasjonen sto på i øyeblikket, og planen
--    kunne byttes etter at kassen var åpnet. Nå følger planen med betalingen (metadata på økten).
drop function if exists public.registrer_betaling(text, uuid, text);

create or replace function public.registrer_betaling(p_okt text, p_org uuid, p_kunde text, p_plan text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_rader integer;
begin
  if p_plan is not null and p_plan not in ('engangs', 'start', 'vekst', 'bygg') then
    raise exception 'Ukjent plan på betalingen: %', p_plan;
  end if;

  insert into stripe_hendelser (okt) values (p_okt) on conflict (okt) do nothing;
  get diagnostics v_rader = row_count;
  if v_rader = 0 then return false; end if;

  update organisasjoner
     set aktivert = case when status = 'venter_betaling' then now() else aktivert end,
         plan = case when status = 'venter_betaling' and p_plan is not null then p_plan else plan end,
         kontroller_kjopt = kontroller_kjopt + case when coalesce(p_plan, plan) = 'engangs' then 1 else 0 end,
         status = case when status = 'venter_betaling' then 'aktiv' else status end,
         stripe_okt_id = p_okt,
         stripe_kunde_id = coalesce(p_kunde, stripe_kunde_id)
   where id = p_org;
  return true;
end $$;

revoke execute on function public.registrer_betaling(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.registrer_betaling(text, uuid, text, text) to service_role;

-- 4. De to nye feltene er ikke kundens å endre.
create or replace function public.vern_organisasjonsfelt()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if er_ansatt() then return new; end if;

  if new.status            is distinct from old.status
  or new.plan              is distinct from old.plan
  or new.betalingsmate     is distinct from old.betalingsmate
  or new.forskuddsbetaling is distinct from old.forskuddsbetaling
  or new.aktivert          is distinct from old.aktivert
  or new.aktivert_av       is distinct from old.aktivert_av
  or new.avslag_grunn      is distinct from old.avslag_grunn
  or new.stripe_kunde_id   is distinct from old.stripe_kunde_id
  or new.stripe_okt_id     is distinct from old.stripe_okt_id
  or new.bestilt           is distinct from old.bestilt
  or new.offert_id         is distinct from old.offert_id
  or new.avtalt_total      is distinct from old.avtalt_total
  or new.avtale_mnd        is distinct from old.avtale_mnd
  or new.kontroller_kjopt  is distinct from old.kontroller_kjopt
  or new.kontroller_brukt  is distinct from old.kontroller_brukt
  or new.status_for_sletting is distinct from old.status_for_sletting
  or new.slettes_den       is distinct from old.slettes_den
  then
    raise exception 'Plan og kontostatus endres ikke herfra.' using errcode = '42501';
  end if;
  return new;
end $$;

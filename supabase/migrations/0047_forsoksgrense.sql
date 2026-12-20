-- Grense for hvor ofte åpne skjema kan brukes (registrering, glemt passord, kontakt,
-- forespørsler til leverandører). Uten den kunne en robot opprette kontoer eller få
-- oss til å sende e-post i det uendelige. Nøkkelen er et avtrykk, aldri selve
-- IP-adressen eller e-postadressen. Bare serveren (service role) bruker dette.
create table if not exists public.forsok (
  nokkel text not null,
  tid timestamptz not null default now()
);
create index if not exists forsok_nokkel_tid on public.forsok (nokkel, tid);
alter table public.forsok enable row level security;

create or replace function public.innenfor_grense(p_nokkel text, p_maks integer, p_sekunder integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_n integer;
begin
  -- Rydder det som er eldre enn et døgn, så tabellen ikke vokser.
  delete from forsok where tid < now() - interval '1 day';
  select count(*) into v_n from forsok
   where nokkel = p_nokkel and tid > now() - make_interval(secs => p_sekunder);
  if v_n >= p_maks then return false; end if;
  insert into forsok (nokkel) values (p_nokkel);
  return true;
end $$;

revoke execute on function public.innenfor_grense(text, integer, integer) from public, anon, authenticated;
grant execute on function public.innenfor_grense(text, integer, integer) to service_role;

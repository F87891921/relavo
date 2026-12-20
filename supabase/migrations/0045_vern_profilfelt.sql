-- En kundeadministrator kunne sette ansatt = true på sin egen profil og dermed bli Relavo-ansatt
-- (policyen «Administrator endrer profiler i egen organisasjon» sjekker bare organisasjonen).
-- Disse feltene endres nå bare av superadmin eller av serveren (service role).
create or replace function public.vern_profilfelt()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if er_superadmin() then return new; end if;

  if new.ansatt          is distinct from old.ansatt
  or new.ansatt_rolle    is distinct from old.ansatt_rolle
  or new.id              is distinct from old.id
  or new.organisasjon_id is distinct from old.organisasjon_id
  then
    raise exception 'Ansattstatus og organisasjon endres ikke herfra.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists vern_profilfelt on public.profiler;
create trigger vern_profilfelt
  before update on public.profiler
  for each row execute function public.vern_profilfelt();

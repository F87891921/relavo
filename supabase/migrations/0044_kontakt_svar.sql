-- Svar på henvendelser fra kontaktskjemaet, skrevet i /internt/kontakt.
-- Hvert svar sendes som e-post til avsenderen og lagres her, slik at
-- tråden kan leses i admin og ingen svarer to ganger uten å vite det.
create table if not exists kontakt_svar (
  id uuid primary key default gen_random_uuid(),
  henvendelse_id uuid not null references kontakt_henvendelser(id) on delete cascade,
  tekst text not null check (length(trim(tekst)) > 0),
  fra_navn text,
  sendt_av uuid references auth.users(id) on delete set null,
  epost_sendt boolean not null default false,
  opprettet timestamptz not null default now()
);

create index if not exists kontakt_svar_henvendelse_idx on kontakt_svar (henvendelse_id, opprettet);

alter table kontakt_svar enable row level security;

create policy "Ansatte leser svar" on kontakt_svar
  for select using (er_ansatt());

create policy "Ansatte skriver svar" on kontakt_svar
  for insert with check (er_ansatt());

create policy "Ansatte oppdaterer svar" on kontakt_svar
  for update using (er_ansatt()) with check (er_ansatt());

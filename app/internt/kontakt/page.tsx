import { krevAnsatt } from "@/lib/tilgang-ansatt";
import { StaffShell } from "@/components/StaffShell";
import { Side, Sidehode, Kort, Tabell, Merke, Tall, Rad } from "@/components/ui";
import { kontaktKategoriTekst } from "@/lib/sak";
import { MarkerBehandlet } from "@/components/internt/MarkerBehandlet";
import { KontaktSvar, type TidligereSvar } from "@/components/internt/KontaktSvar";

export default async function InterntKontaktSide() {
  const { supabase, t } = await krevAnsatt();

  const { data: henvendelser } = await supabase
    .from("kontakt_henvendelser")
    .select("id, navn, epost, organisasjon, telefon, kategori, melding, behandlet, opprettet, sprak")
    .order("opprettet", { ascending: false });

  // Tabellen finnes ikke før migrasjon 0044 er kjørt; da vises siden som før.
  const { data: svarRader } = await supabase
    .from("kontakt_svar")
    .select("id, henvendelse_id, tekst, fra_navn, epost_sendt, opprettet")
    .order("opprettet", { ascending: true });
  const svarPer = new Map<string, TidligereSvar[]>();
  for (const r of svarRader ?? []) {
    const liste = svarPer.get(r.henvendelse_id) ?? [];
    liste.push(r);
    svarPer.set(r.henvendelse_id, liste);
  }

  const alle = henvendelser ?? [];
  const nya = alle.filter((h) => !h.behandlet);

  return (
    <StaffShell aktivtSteg="kontakt">
      <Side>
        <Sidehode
          tittel={t.ansattsider.kontakt.tittel}
          tekst={t.ansattsider.kontakt.tekst}
        />

        <Rad>
          <Tall verdi={String(alle.length)} merke={t.internt.meldingerTotalt} />
          <Tall
            verdi={String(nya.length)}
            merke={t.internt.ubehandlet}
            tone={nya.length ? "brudd" : undefined}
          />
          <Tall
            verdi={String(alle.filter((h) => h.kategori === "demo").length)}
            merke={t.internt.vilSeDemo}
          />
          <Tall
            verdi={String(alle.filter((h) => h.kategori === "priser").length)}
            merke={t.internt.sporOmPris}
          />
        </Rad>

        <Kort>
          <Tabell
            kolonner={[t.internt.avsender, t.internt.gjelder, t.internt.melding, t.internt.inn, ""]}
            tom={t.internt.ingenMeldinger}
            rader={alle.map((h) => [
              <div key="a">
                <div className="font-semibold">
                  {h.navn}
                  {h.sprak !== "no" && (
                    <span className="ml-1.5 text-[10.5px] font-bold text-accent">{String(h.sprak).toUpperCase()}</span>
                  )}
                </div>
                <a
                  href={`mailto:${h.epost}`}
                  className="text-[11.5px] text-accent hover:underline"
                >
                  {h.epost}
                </a>
                {h.organisasjon && (
                  <div className="text-[11.5px] text-faint">{h.organisasjon}</div>
                )}
                {h.telefon && (
                  <div className="text-[11.5px] text-faint">{h.telefon}</div>
                )}
              </div>,
              <Merke key="k" tone={h.kategori === "demo" ? "aksent" : "noytral"}>
                {kontaktKategoriTekst(h.kategori)}
              </Merke>,
              <div key="m">
                <span className="text-dim whitespace-pre-line block max-w-[46ch]">{h.melding}</span>
                <KontaktSvar id={h.id} epost={h.epost} svar={svarPer.get(h.id) ?? []} />
              </div>,
              <span key="i" className="text-faint whitespace-nowrap">
                {new Date(h.opprettet).toLocaleDateString("sv-SE")}
              </span>,
              <MarkerBehandlet key="b" id={h.id} behandlet={h.behandlet} />,
            ])}
          />
        </Kort>
      </Side>
    </StaffShell>
  );
}

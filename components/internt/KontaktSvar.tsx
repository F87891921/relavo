"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useOrd } from "@/components/Sprakgiver";
import { FELT_FULL } from "@/components/ui/felt";
import { svarPaaHenvendelse } from "@/app/internt/handlinger";

export type TidligereSvar = { id: string; tekst: string; fra_navn: string | null; epost_sendt: boolean; opprettet: string };

/**
 * Tråden under en henvendelse: svarene vi har sendt, og en rute for å
 * skrive et nytt. Svaret går som e-post fra post@relavo.no til avsenderen.
 */
export function KontaktSvar({ id, epost, svar }: { id: string; epost: string; svar: TidligereSvar[] }) {
  const t = useOrd().internt;
  const router = useRouter();
  const [apen, setApen] = useState(false);
  const [tekst, setTekst] = useState("");
  const [feil, setFeil] = useState("");
  const [sendtNa, setSendtNa] = useState(false);
  const [venter, start] = useTransition();

  return (
    <div className="mt-3 max-w-[60ch]">
      {svar.length > 0 && (
        <div className="space-y-2 mb-2">
          {svar.map((s) => (
            <div key={s.id} className="rounded-lg bg-accent/5 border border-accent/15 px-3 py-2">
              <div className="text-[11px] text-faint mb-0.5">
                {t.ksFra.replace("{navn}", s.fra_navn ?? "Relavo")} · {new Date(s.opprettet).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" })}
                {!s.epost_sendt && <span className="ml-1.5 text-bad font-semibold">{t.ksIkkeSendt}</span>}
              </div>
              <div className="text-[12.5px] whitespace-pre-line">{s.tekst}</div>
            </div>
          ))}
        </div>
      )}

      {!apen ? (
        <button type="button" onClick={() => { setApen(true); setSendtNa(false); }} className="text-[12.5px] font-semibold text-accent hover:underline">
          {svar.length ? t.ksSvarIgjen : t.ksSvar}
        </button>
      ) : (
        <div>
          <label className="block text-[11.5px] font-semibold mb-1">{t.ksTil.replace("{epost}", epost)}</label>
          <textarea
            rows={5}
            value={tekst}
            onChange={(e) => setTekst(e.target.value)}
            className={`${FELT_FULL} max-w-none w-full resize-y mb-2`}
            autoFocus
          />
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={venter || tekst.trim().length < 2}
              onClick={() =>
                start(async () => {
                  setFeil("");
                  const r = await svarPaaHenvendelse(id, tekst);
                  if (!r.ok) setFeil(r.feil);
                  else {
                    setTekst("");
                    setApen(false);
                    setSendtNa(true);
                  }
                  router.refresh();
                })
              }
              className="text-[12.5px] font-semibold px-3 py-1.5 rounded-lg bg-accent text-white disabled:opacity-50"
            >
              {venter ? t.ksSender : t.ksSend}
            </button>
            <button type="button" onClick={() => setApen(false)} className="text-[12.5px] text-dim hover:underline">
              {t.ksAvbryt}
            </button>
          </div>
          <div className="text-[11px] text-faint mt-1.5">{t.ksHjelp}</div>
        </div>
      )}
      {sendtNa && <div className="text-[11.5px] text-good mt-1.5">{t.ksSendt}</div>}
      {feil && <div className="text-[11.5px] text-bad mt-1.5">{feil}</div>}
    </div>
  );
}

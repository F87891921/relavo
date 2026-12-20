"use server";

import { createClient } from "@/lib/supabase/server";
import { innenforGrense, klientIp } from "@/lib/forsok";
import { varsleOssOmHenvendelse } from "@/lib/varsling";
import { ord, aktivtSprak } from "@/lib/sprak";

export type Svar = { ok: true } | { ok: false; feil: string };

const t = (fd: FormData, n: string) => String(fd.get(n) ?? "").trim();

/**
 * Kontaktskjemaet på forsiden. Skrives av folk som ikke er logget inn, så
 * det går gjennom anon-nøkkelen — policyen i 0008 tillater innsetting og
 * ingenting annet. Ingen kan lese hva andre har sendt inn.
 */
export async function sendHenvendelse(fd: FormData): Promise<Svar> {
  const navn = t(fd, "navn");
  const epost = t(fd, "epost");
  const melding = t(fd, "melding");

  if (!navn) return { ok: false, feil: ord().feil.skrivNavnet };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(epost))
    return { ok: false, feil: ord().feil.ugyldigEpost };
  if (melding.length < 10)
    return { ok: false, feil: ord().feil.skrivMerOmHva };

  // Enkel sperre mot skjemaroboter: et felt mennesker ikke ser og derfor
  // aldri fyller ut.
  if (t(fd, "nettsted")) return { ok: true };

  // Hver henvendelse gir et varsel til oss. Fem i timen fra samme avsender er nok for et menneske.
  if (!(await innenforGrense("kontakt", klientIp(), 5, 3600)))
    return { ok: false, feil: ord().feil.forMangeForsok };

  const supabase = createClient();

  const { error } = await supabase.from("kontakt_henvendelser").insert({
    navn,
    epost,
    organisasjon: t(fd, "organisasjon") || null,
    telefon: t(fd, "telefon") || null,
    kategori: t(fd, "kategori") || "annet",
    melding,
    sprak: aktivtSprak(),
  });

  if (error) return { ok: false, feil: ord().feil.kunneIkkeSendeInn };

  // Henvendelsen er lagret uansett. Varselet er for at noen skal se den i
  // dag og ikke neste gang noen åpner lista.
  await varsleOssOmHenvendelse({
    navn,
    epost,
    organisasjon: t(fd, "organisasjon") || null,
    telefon: t(fd, "telefon") || null,
    kategori: t(fd, "kategori") || "annet",
    melding,
  });

  return { ok: true };
}

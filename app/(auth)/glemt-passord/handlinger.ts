"use server";

import { headers } from "next/headers";
import { admin } from "@/lib/supabase/admin";
import { innenforGrense, klientIp } from "@/lib/forsok";
import { sendEpost } from "@/lib/epost";
import { ord, aktivtSprak } from "@/lib/sprak";
import { glemtPassordBrev } from "@/lib/epostbrev";

/**
 * Send en lenke for å velge nytt passord.
 *
 * Lenken lages her og sendes fra vår egen avsender, ikke av Supabase. To
 * grunner: Supabases e-post er engelsk og kommer fra «Supabase Auth», og
 * den vanlige lenken (PKCE) virker bare i nettleseren som ba om den. Den som
 * ber om nytt passord på pc-en og åpner e-posten på mobilen ville fått en
 * feilmelding. Tokenet verifiseres i /auth/bekreft uten noen kode fra
 * nettleseren.
 *
 * Skjemaet svarer likt enten adressen har konto eller ikke (endret 2026-12-20):
 * ellers kunne hvem som helst finne ut hvem som er kunde ved å prøve adresser.
 * Teksten ber den som ikke får brev om å sjekke at adressen er skrevet riktig.
 * «ukjent» brukes bare når det som er skrevet ikke er en e-postadresse.
 */
export type GlemtSvar = "sendt" | "ukjent" | "feil";

export async function glemtPassord(epost: string): Promise<GlemtSvar> {
  const adresse = epost.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adresse)) {
    console.warn("glemt-passord: ugyldig adresse, ingenting sendt");
    return "ukjent";
  }

  // Samme adresse kan ikke få mer enn tre brev i timen, og samme avsender ikke prøve mer enn ti adresser.
  // Brevet som alt er sendt gjelder fortsatt, så svaret til den første er «sendt».
  if (!(await innenforGrense("glemt-ip", klientIp(), 10, 3600))) return "feil";
  if (!(await innenforGrense("glemt-epost", adresse, 3, 3600))) return "sendt";

  const { data, error } = await admin().auth.admin.generateLink({
    type: "recovery",
    email: adresse,
  });
  const token = data?.properties?.hashed_token;
  // Skjemaet svarer likt uansett. Her står det hvorfor ingenting ble sendt,
  // uten adressen: ukjent adresse er den vanligste grunnen (feil adresse skrevet).
  if (error || !token) {
    console.warn("glemt-passord: ingen lenke laget:", error?.message ?? "ingen token (ukjent adresse)");
    return /not found|no user/i.test(error?.message ?? "") || !error ? "sendt" : "feil";
  }

  const h = headers();
  const proto = h.get("x-forwarded-proto") ?? "https";
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const lenke = `${proto}://${host}/auth/bekreft?token_hash=${encodeURIComponent(token)}&type=recovery`;

  const svar = await sendEpost({ til: adresse, ...glemtPassordBrev(ord().glemt, lenke, aktivtSprak()) });
  // Skjemaet svarer likt uansett, så feilen må stå i loggen — ellers får ingen vite at utsendingen ikke virker.
  if (!svar.ok) {
    console.error("glemt-passord: e-post ikke sendt:", svar.feil);
    return "feil";
  }
  console.info("glemt-passord: e-post sendt");
  return "sendt";
}

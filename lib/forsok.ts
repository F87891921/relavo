import { createHash } from "crypto";
import { headers } from "next/headers";
import { admin } from "@/lib/supabase/admin";

/**
 * Grense for hvor ofte åpne skjema kan brukes (migrasjon 0047).
 *
 * Nøkkelen er et avtrykk av IP-adressen eller e-postadressen, aldri verdien
 * selv. Svarer ikke basen, slipper vi forsøket gjennom: registrering og
 * innlogging skal aldri stoppe fordi tellingen ikke virker.
 */
export function klientIp(): string {
  const h = headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "ukjent";
}

export async function innenforGrense(slag: string, hvem: string, maks: number, sekunder: number): Promise<boolean> {
  try {
    const avtrykk = createHash("sha256").update(hvem).digest("hex").slice(0, 32);
    const { data, error } = await admin().rpc("innenfor_grense", {
      p_nokkel: `${slag}:${avtrykk}`,
      p_maks: maks,
      p_sekunder: sekunder,
    });
    if (error) {
      console.warn("forsøksgrense: kunne ikke telle:", error.message);
      return true;
    }
    return data !== false;
  } catch (e) {
    console.warn("forsøksgrense: kunne ikke telle:", e);
    return true;
  }
}

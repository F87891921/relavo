"use server";

import { revalidatePath } from "next/cache";
import { krevAnsatt, krevSuperadmin } from "@/lib/tilgang-ansatt";
import { validerOrgnr } from "@/lib/orgnr";
import { orgnrFeil } from "@/lib/orgnrtekst";
import { ord } from "@/lib/sprak";
import { kredittvurder } from "@/lib/kreditt";
import { grunnUrl } from "@/lib/url";
import { sendEpost, epostOppsatt } from "@/lib/epost";
import { tilbudBrev, kontaktSvarBrev } from "@/lib/epostbrev";
import { RELAVO } from "@/lib/relavo";
import { erSprak } from "@/lib/sprak/felles";
import { offertnummer, regnUt } from "@/lib/offert";

export type Svar = { ok: true } | { ok: false; feil: string };

const tekst = (fd: FormData, n: string) => String(fd.get(n) ?? "").trim();

/* ---------------------------------------------------------------- Leads */

export async function nyttLead(fd: FormData): Promise<Svar> {
  const { supabase, user } = await krevAnsatt();

  const bolag = tekst(fd, "bolag");
  if (!bolag) return { ok: false, feil: ord().feil.bolagsnamnMangler };

  const { error } = await supabase.from("leads").insert({
    bolag,
    kontakt: tekst(fd, "kontakt") || null,
    epost: tekst(fd, "epost") || null,
    kalla: tekst(fd, "kalla") || null,
    status: tekst(fd, "status") || "ny",
    nasta: tekst(fd, "nasta") || null,
    notis: tekst(fd, "notis") || null,
    opprettet_av: user.id,
  });

  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/leads");
  revalidatePath("/internt/attgora");
  return { ok: true };
}

export async function settLeadStatus(id: string, status: string): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  const { error } = await supabase.from("leads").update({ status }).eq("id", id);
  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/leads");
  return { ok: true };
}

/* ------------------------------------------------------------- Offerter */

export async function nyOfferte(fd: FormData): Promise<Svar> {
  const { supabase, user } = await krevAnsatt();

  const kund = tekst(fd, "kund");
  if (!kund) return { ok: false, feil: ord().feil.kundeMangler };

  // Fritt tilbud: et avtalt antall kontroller til en avtalt pris, utenfor
  // planene. Settes antallet, er det den prisen som gjelder.
  const frittAntall = Number(tekst(fd, "fritt_antall")) || null;
  const frittPris = Number(tekst(fd, "fritt_pris").replace(/\s/g, "")) || null;

  if (frittAntall && !frittPris)
    return { ok: false, feil: ord().feil.frittPris };
  if (frittPris && !frittAntall)
    return { ok: false, feil: ord().feil.frittAntall };

  const orgNr = tekst(fd, "org_nr").replace(/\s/g, "");
  if (orgNr) {
    const sjekk = validerOrgnr(orgNr);
    if (!sjekk.ok) return { ok: false, feil: orgnrFeil(ord(), sjekk.feil) };
  }

  // «Auto»: samme språk som kunden hadde på siden da de skrev til oss.
  // Finnes ingen henvendelse fra den adressen, er det norsk.
  let sprak = tekst(fd, "sprak");
  if (!erSprak(sprak)) {
    const adresse = tekst(fd, "kontakt_epost").toLowerCase();
    const { data: h } = adresse
      ? await supabase
          .from("kontakt_henvendelser")
          .select("sprak")
          .ilike("epost", adresse)
          .order("opprettet", { ascending: false })
          .limit(1)
          .maybeSingle()
      : { data: null };
    sprak = erSprak(h?.sprak) ? h.sprak : "no";
  }

  const { error } = await supabase.from("offerter").insert({
    kund,
    lead_id: tekst(fd, "lead_id") || null,
    plan: tekst(fd, "plan") || "standard",
    ar: Number(tekst(fd, "ar")) || 1,
    rabatt: Number(tekst(fd, "rabatt")) || 0,
    giltig_til: tekst(fd, "giltig_til") || null,
    betalingsfrist: Number(tekst(fd, "betalingsfrist")) || 30,
    status: tekst(fd, "status") || "utkast",
    org_nr: orgNr || null,
    fakturaadresse: tekst(fd, "fakturaadresse") || null,
    kontaktperson: tekst(fd, "kontaktperson") || null,
    kontakt_epost: tekst(fd, "kontakt_epost") || null,
    sprak,
    fritt_antall: frittAntall,
    fritt_pris: frittPris,
    notat: tekst(fd, "notat") || null,
    opprettet_av: user.id,
  });

  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/offerter");
  return { ok: true };
}

/**
 * Søk blant kunder og leads. Brukes når man skriver et navn i tilbuds- eller
 * fakturaskjemaet — da slipper man å skrive inn organisasjonsnummer og
 * adresse på nytt for noen vi allerede kjenner.
 */
export type Kundetreff = {
  navn: string;
  org_nr: string | null;
  kilde: "kunde" | "lead";
  organisasjon_id: string | null;
  kontaktperson: string | null;
  kontakt_epost: string | null;
};

export async function sokKunder(q: string): Promise<Kundetreff[]> {
  const { supabase } = await krevAnsatt();
  const sok = q.trim();
  if (sok.length < 2) return [];

  const [{ data: organisasjoner }, { data: leads }] = await Promise.all([
    supabase
      .from("organisasjoner")
      .select("id, navn, org_nr")
      .ilike("navn", `%${sok}%`)
      .limit(6),
    supabase
      .from("leads")
      .select("id, bolag, kontakt, epost")
      .ilike("bolag", `%${sok}%`)
      .limit(6),
  ]);

  const ut: Kundetreff[] = [];

  for (const o of organisasjoner ?? [])
    ut.push({
      navn: o.navn,
      org_nr: o.org_nr,
      kilde: "kunde",
      organisasjon_id: o.id,
      kontaktperson: null,
      kontakt_epost: null,
    });

  for (const l of leads ?? [])
    // Er selskapet allerede kunde, er kundetreffet det mest presise.
    if (!ut.some((x) => x.navn.toLowerCase() === l.bolag.toLowerCase()))
      ut.push({
        navn: l.bolag,
        org_nr: null,
        kilde: "lead",
        organisasjon_id: null,
        kontaktperson: l.kontakt,
        kontakt_epost: l.epost,
      });

  return ut;
}

/**
 * Send tilbudet.
 *
 * Kunden får en lenke til tilbudet, ikke et vedlegg. Da kan de svare der de
 * leser det — og vi ser at det er lest, hva de svarte og hvorfor. Et pdf-
 * vedlegg gir oss ingen av delene.
 *
 * Er ingen e-postleverandør koblet til, sendes ingenting. Da får personalen
 * lenken og en mailto tilbake, og kan sende den fra sin egen post. Det som
 * ikke skjer, er at grensesnittet sier «skickad» om et brev som aldri gikk.
 */
export type Sendesvar =
  | { ok: true; lenke: string; epostSendt: boolean; grunn?: string }
  | { ok: false; feil: string };

export async function sendOfferte(id: string, epost: string): Promise<Sendesvar> {
  const { supabase, user, profil } = await krevAnsatt();

  const { data: o, error: hentFeil } = await supabase
    .from("offerter")
    .select(
      "id, token, kund, kontaktperson, kontakt_epost, plan, ar, rabatt, fritt_antall, fritt_pris, giltig_til, opprettet, status, sprak",
    )
    .eq("id", id)
    .maybeSingle();

  if (hentFeil || !o) return { ok: false, feil: ord().feil.offertFinnesIkke };

  const mottaker = (epost || o.kontakt_epost || "").trim();

  const { error } = await supabase
    .from("offerter")
    .update({
      sendt: new Date().toISOString(),
      sendt_av: user.id,
      // Bare utkast går videre til skickad. Er den redan besvarad, skal et
      // nytt utsendelse ikke sette den tilbake.
      ...(o.status === "utkast" ? { status: "skickad" } : {}),
      ...(mottaker && mottaker !== o.kontakt_epost ? { kontakt_epost: mottaker } : {}),
    })
    .eq("id", id);

  if (error) return { ok: false, feil: error.message };

  const lenke = `${grunnUrl()}/offert/${o.token}`;
  revalidatePath("/internt/offerter");
  revalidatePath(`/internt/offerter/${id}`);

  if (!mottaker)
    return { ok: true, lenke, epostSendt: false, grunn: ord().feil.ingenEpostadresse };

  if (!epostOppsatt())
    return {
      ok: true,
      lenke,
      epostSendt: false,
      grunn: ord().feil.ingenEpostleverandor,
    };

  const r = regnUt(o);
  const brev = tilbudBrev({
    sprak: erSprak(o.sprak) ? o.sprak : "no",
    kontakt: o.kontaktperson,
    plan: r.planNavn,
    total: new Intl.NumberFormat("nb-NO").format(r.totalt),
    lenke,
    giltigTil: o.giltig_til,
    avsender: profil.navn ?? "Relavo",
    nummer: offertnummer(o.id, o.opprettet),
  });

  const sendt = await sendEpost({ til: mottaker, ...brev });

  if (!sendt.ok) return { ok: true, lenke, epostSendt: false, grunn: sendt.feil };
  return { ok: true, lenke, epostSendt: true };
}

/* -------------------------------------------------------------- Varsler */

export async function markerVarselLest(id: string): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  const { error } = await supabase
    .from("interne_varsler")
    .update({ lest: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/attgora");
  return { ok: true };
}

export async function markerAlleVarslerLest(): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  const { error } = await supabase
    .from("interne_varsler")
    .update({ lest: new Date().toISOString() })
    .is("lest", null);
  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/attgora");
  return { ok: true };
}

export async function settOffertStatus(id: string, status: string): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  const { error } = await supabase.from("offerter").update({ status }).eq("id", id);
  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/offerter");
  revalidatePath(`/internt/offerter/${id}`);
  return { ok: true };
}

/* ----------------------------------------------------------- Fakturaer */

export async function nyFaktura(fd: FormData): Promise<Svar> {
  const { supabase, user } = await krevAnsatt();

  const kunde = tekst(fd, "kunde_navn");
  const belopp = Number(tekst(fd, "belopp").replace(/\s/g, ""));
  const forfall = tekst(fd, "forfall");

  if (!kunde) return { ok: false, feil: ord().feil.kundeMangler };
  if (!Number.isFinite(belopp) || belopp < 0)
    return { ok: false, feil: ord().feil.belopUgyldig };
  if (!forfall) return { ok: false, feil: ord().feil.forfallMangler };

  // Løpenummer per år. Krasjer to samtidige mot unique-regelen, feiler den
  // ene høyt i stedet for å skrive to fakturaer med samme nummer.
  const aar = new Date().getFullYear();
  const { count } = await supabase
    .from("fakturaer")
    .select("id", { count: "exact", head: true })
    .like("nummer", `${aar}-%`);

  const nummer = `${aar}-${String((count ?? 0) + 1).padStart(4, "0")}`;

  const { error } = await supabase.from("fakturaer").insert({
    kunde_navn: kunde,
    organisasjon_id: tekst(fd, "organisasjon_id") || null,
    nummer,
    belopp,
    forfall,
    status: tekst(fd, "status") || "obetald",
    org_nr: tekst(fd, "org_nr").replace(/\s/g, "") || null,
    fakturaadresse: tekst(fd, "fakturaadresse") || null,
    referanse: tekst(fd, "referanse") || null,
    opprettet_av: user.id,
  });

  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/fakturering");
  revalidatePath("/internt/attgora");
  return { ok: true };
}

export async function settFakturaStatus(id: string, status: string): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  const { error } = await supabase.from("fakturaer").update({ status }).eq("id", id);
  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/fakturering");
  revalidatePath("/internt/attgora");
  return { ok: true };
}

/* -------------------------------------------------------- Kredittsjekk */

export type KredittResultat =
  | { ok: true; id: string; vurdering: string }
  | { ok: false; feil: string };

export async function kjorKredittsjekk(fd: FormData): Promise<KredittResultat> {
  const { supabase, user } = await krevAnsatt();

  const validering = validerOrgnr(tekst(fd, "orgnr"));
  if (!validering.ok) return { ok: false, feil: validering.feil };

  const svar = await kredittvurder(validering.orgnr);
  if (!svar.ok) return { ok: false, feil: svar.feil };

  const { data, error } = await supabase
    .from("kredittsjekker")
    .insert({
      org_nr: validering.orgnr,
      navn: svar.enhet.navn,
      vurdering: svar.vurdering,
      begrunnelse: svar.begrunnelse,
      registerdata: { enhet: svar.enhet, regnskap: svar.regnskap },
      utfort_av: user.id,
    })
    .select("id")
    .single();

  if (error) return { ok: false, feil: error.message };

  revalidatePath("/internt/kreditt");
  return { ok: true, id: data.id, vurdering: svar.vurdering };
}

/* ------------------------------------------------------- Kontaktskjema */

export async function settBehandlet(id: string, behandlet: boolean): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  const { error } = await supabase
    .from("kontakt_henvendelser")
    .update({ behandlet })
    .eq("id", id);
  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/kontakt");
  return { ok: true };
}

/**
 * Svar på en henvendelse direkte fra admin. Svaret lagres først og sendes
 * så som e-post fra post@relavo.no, med samme adresse som svar-til, slik at
 * kunden kan svare videre. Henvendelsen merkes som behandlet.
 *
 * Feiler sendingen, beholder vi svaret, men merker at e-posten ikke gikk,
 * og sier det — grensesnittet skal aldri påstå at noe er sendt når det ikke er det.
 */
export async function svarPaaHenvendelse(id: string, tekst: string): Promise<Svar> {
  const { supabase, user, profil } = await krevAnsatt();
  const innhold = tekst.trim();
  if (innhold.length < 2) return { ok: false, feil: ord().feil.skrivMerOmHva };

  const { data: h, error: hentFeil } = await supabase
    .from("kontakt_henvendelser")
    .select("navn, epost, melding")
    .eq("id", id)
    .single();
  if (hentFeil || !h) return { ok: false, feil: hentFeil?.message ?? "Fant ikke henvendelsen." };

  const avsender = profil.navn?.trim() || "Relavo";
  const { data: rad, error } = await supabase
    .from("kontakt_svar")
    .insert({ henvendelse_id: id, tekst: innhold, fra_navn: avsender, sendt_av: user.id })
    .select("id")
    .single();
  if (error || !rad) return { ok: false, feil: error?.message ?? "Kunne ikke lagre svaret." };

  const brev = kontaktSvarBrev({ navn: h.navn, tekst: innhold, opprinnelig: h.melding, avsender });
  const sendt = await sendEpost({ til: h.epost, ...brev, svarTil: RELAVO.epost });

  if (sendt.ok) {
    await supabase.from("kontakt_svar").update({ epost_sendt: true }).eq("id", rad.id);
    await supabase.from("kontakt_henvendelser").update({ behandlet: true }).eq("id", id);
  }

  revalidatePath("/internt/kontakt");
  if (!sendt.ok) return { ok: false, feil: `Svaret er lagret, men e-posten ble ikke sendt: ${sendt.feil}` };
  return { ok: true };
}

/* --------------------------------------------------------- Personalroller */

/**
 * Gör en kollega till personal, eller tar bort det.
 *
 * Bara superadmin. Flagget avgör hvem som ser andre kunders data, og den
 * avgjørelsen skal ikke kunne tas av den som allerede er inne.
 */
export async function settAnsatt(
  id: string,
  ansatt: boolean,
  niva: "superadmin" | "personal" | null,
): Promise<Svar> {
  const { supabase, profil, user } = await krevAnsatt();

  if (profil.ansatt_rolle !== "superadmin")
    return { ok: false, feil: ord().feil.bareSuperadmin };

  if (id === user.id)
    return { ok: false, feil: ord().feil.ikkeEgenTilgang };

  const { error } = await supabase
    .from("profiler")
    .update({ ansatt, ansatt_rolle: ansatt ? (niva ?? "personal") : null })
    .eq("id", id);

  if (error) return { ok: false, feil: error.message };

  revalidatePath("/internt/team");
  return { ok: true };
}

/* ---------------------------------------------------- Kontoer som venter */

/**
 * Åpne kontoen.
 *
 * For fakturakunder er dette punktet der kredittkontrollen er gjort og
 * vurdert. Vi venter ikke på pengene: en kommune er ingen kredittrisiko, og
 * fire ukers venting mister kunden. Vil vi likevel ha pengene først, settes
 * forskudd i stedet — da åpnes kontoen av betalingMottatt().
 */
/**
 * Hvert inngrep i en kundekonto føres i tilgangsloggen. Begrunnelsen er
 * obligatorisk i basen, ikke bare her — en rad uten begrunnelse er verdiløs
 * ved en granskning, og da skal den ikke kunne skrives.
 *
 * Loggingen kan ikke velte handlingen. Er kontoen åpnet, er den åpnet, og
 * en feilet logglinje skal ikke få det til å se ut som den ikke er det.
 * Den havner i serverloggen i stedet.
 */
async function logg(
  supabase: Awaited<ReturnType<typeof krevAnsatt>>["supabase"],
  organisasjon: string,
  handling: string,
  begrunnelse: string,
) {
  const { error } = await supabase.rpc("logg_tilgang", {
    p_organisasjon: organisasjon,
    p_handling: handling,
    p_begrunnelse: begrunnelse,
  });
  if (error) console.error("tilgangslogg:", handling, error.message);
}

export async function godkjennKonto(
  id: string,
  begrunnelse = "Kredittsjekk godkjent",
): Promise<Svar> {
  const { supabase, user } = await krevAnsatt();
  const { error } = await supabase
    .from("organisasjoner")
    .update({
      status: "aktiv",
      aktivert: new Date().toISOString(),
      aktivert_av: user.id,
      avslag_grunn: null,
    })
    .eq("id", id);
  if (error) return { ok: false, feil: error.message };

  // Enkeltkontroll mot faktura: en kontroll følger med når vi åpner kontoen.
  await supabase
    .from("organisasjoner")
    .update({ kontroller_kjopt: 1 })
    .eq("id", id)
    .eq("plan", "engangs")
    .eq("kontroller_kjopt", 0);

  // Fakturaplanen følger av avtalen: én rad per avtaleår, med påminnelse i god tid.
  await supabase.rpc("lag_fakturaplan", { p_org: id });

  await logg(supabase, id, "Kontoen åpnet", begrunnelse);

  revalidatePath("/internt/onboarding");
  revalidatePath("/internt/attgora");
  revalidatePath("/internt/logg");
  return { ok: true };
}

/** Vi vil ha pengene før kontoen åpnes. Brukes når kredittkontrollen skurrer. */
export async function krevForskudd(id: string): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  const { error } = await supabase
    .from("organisasjoner")
    .update({ forskuddsbetaling: true, status: "venter_betaling" })
    .eq("id", id);
  if (error) return { ok: false, feil: error.message };

  await logg(supabase, id, "Forskudd krevd", "Kredittsjekken ga grunn til å ta betalt først");

  revalidatePath("/internt/onboarding");
  revalidatePath("/internt/logg");
  return { ok: true };
}

/** Forskuddsfakturaen er betalt. Nå åpnes kontoen. */
export async function betalingMottatt(id: string): Promise<Svar> {
  return godkjennKonto(id, "Forskuddsbetalingen er mottatt");
}

export async function avslaKonto(id: string, grunn: string): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  if (!grunn.trim())
    return { ok: false, feil: ord().feil.skrivAvslagsgrunn };

  const { error } = await supabase
    .from("organisasjoner")
    .update({ status: "avslatt", avslag_grunn: grunn.trim() })
    .eq("id", id);
  if (error) return { ok: false, feil: error.message };

  await logg(supabase, id, "Kontoen avslått", grunn.trim());

  revalidatePath("/internt/onboarding");
  revalidatePath("/internt/logg");
  return { ok: true };
}

/**
 * Alt vi har på samme selskap.
 *
 * Store kommuner har flere oppføringer hos oss: én konto per enhet, og ofte
 * et lead ved siden av fra før de ble kunde. Velger man «Bergen kommune» i
 * tilbudsskjemaet, skal man se hvilke det gjelder — ikke gjette.
 *
 * Og viktigst: lead-nedtrekket skal bare vise leads på det samme selskapet.
 * Før kunne man velge kunde Bergen og koble tilbudet til et lead i
 * Trondheim, og da pekte tilbudet to steder samtidig.
 */
export type Relatert = {
  leads: { id: string; bolag: string; kontakt: string | null; status: string }[];
  kontoer: { id: string; navn: string; org_nr: string | null; plan: string; status: string }[];
};

export async function relaterteFor(navn: string): Promise<Relatert> {
  const { supabase } = await krevAnsatt();
  const sok = navn.trim();
  if (sok.length < 2) return { leads: [], kontoer: [] };

  // Første ord er nok: «Bergen kommune» og «Bergen kommune — Etat for
  // utbygging» hører sammen, og et fullt navnetreff ville skilt dem.
  const rot = sok.split(/[\s—–-]+/)[0];

  const [{ data: leads }, { data: kontoer }] = await Promise.all([
    supabase
      .from("leads")
      .select("id, bolag, kontakt, status")
      .ilike("bolag", `${rot}%`)
      .not("status", "in", '("vunnen","forlorad")')
      .order("bolag")
      .limit(12),
    supabase
      .from("organisasjoner")
      .select("id, navn, org_nr, plan, status")
      .ilike("navn", `${rot}%`)
      .order("navn")
      .limit(12),
  ]);

  return { leads: leads ?? [], kontoer: kontoer ?? [] };
}

/* -------------------------------------------------------------- Fortnox */

/**
 * Speil fakturaene fra Fortnox.
 *
 * Fakturaene skrives i Fortnox. Dette henter dem inn så kontoen i Relavo
 * viser hva som faktisk er fakturert — uten at noen taster det samme to
 * ganger. Fortnox eier tallene; vi eier bare kopien.
 *
 * Fakturanummeret fra Fortnox er nøkkelen, så en ny synk oppdaterer de
 * samme radene i stedet for å lage dubletter.
 */
export type Synksvar =
  | { ok: true; nye: number; oppdaterte: number }
  | { ok: false; feil: string };

export async function synkFortnox(): Promise<Synksvar> {
  const { user } = await krevAnsatt();
  const { hentFakturaer } = await import("@/lib/fortnox");
  const { admin } = await import("@/lib/supabase/admin");

  const svar = await hentFakturaer();
  const db = admin();

  if (!svar.ok) {
    await db.from("integrasjoner").upsert({
      navn: "fortnox",
      sist_feil: svar.feil,
      oppdatert: new Date().toISOString(),
    });
    return { ok: false, feil: svar.feil };
  }

  const { data: fantes } = await db
    .from("fakturaer")
    .select("fortnox_id")
    .not("fortnox_id", "is", null);
  const kjente = new Set((fantes ?? []).map((f) => f.fortnox_id));

  let nye = 0;
  let oppdaterte = 0;

  // Fortnox-kontoet har fakturaer fra før Relavo. Bare det som er Relavos
  // kommer inn: fakturaer til en kunde vi har (samme org.nr) eller som er
  // merket «Relavo» i referansen. Resten lagres ikke i det hele tatt.
  const { data: orgs } = await db.from("organisasjoner").select("id, org_nr");
  const orgPerNr = new Map(
    (orgs ?? []).filter((o) => o.org_nr).map((o) => [String(o.org_nr).replace(/\D/g, ""), o.id as string]),
  );

  for (const f of svar.data) {
    const nr = f.OrganisationNumber?.replace(/\D/g, "") || null;
    const orgId = nr ? (orgPerNr.get(nr) ?? null) : null;
    const merket = /relavo/i.test(f.YourReference ?? "");
    if (!orgId && !merket) continue;

    const id = String(f.DocumentNumber);
    kjente.has(id) ? oppdaterte++ : nye++;

    // Kansellerte fakturaer er kreditnota hos oss. Betalt avgjøres av at
    // det ikke står noe igjen, ikke av en egen status — Fortnox' Balance er
    // det som faktisk er ubetalt.
    const status = f.Cancelled
      ? "kreditnota"
      : f.Balance <= 0
        ? "betald"
        : new Date(f.DueDate) < new Date()
          ? "forfallen"
          : "obetald";

    await db.from("fakturaer").upsert(
      {
        fortnox_id: id,
        nummer: id,
        kunde_navn: f.CustomerName,
        org_nr: nr,
        organisasjon_id: orgId,
        referanse: f.YourReference || null,
        belopp: Math.round(f.Total),
        forfall: f.DueDate,
        status,
        fortnox_synk: new Date().toISOString(),
        opprettet_av: user.id,
      },
      { onConflict: "fortnox_id" },
    );
  }

  await db.from("integrasjoner").upsert({
    navn: "fortnox",
    sist_synk: new Date().toISOString(),
    sist_feil: null,
    oppdatert: new Date().toISOString(),
  });

  revalidatePath("/internt/fakturering");
  return { ok: true, nye, oppdaterte };
}

/**
 * Første kobling. Tokenene limes inn fra Fortnox' utviklerportal én gang;
 * etter det fornyer lib/fortnox seg selv.
 */
export async function koblFortnox(fd: FormData): Promise<Svar> {
  await krevAnsatt();
  const tilgang = String(fd.get("tilgangstoken") ?? "").trim();
  const fornyelse = String(fd.get("fornyelsestoken") ?? "").trim();
  if (!tilgang || !fornyelse)
    return { ok: false, feil: ord().feil.beggeTokens };

  const { admin } = await import("@/lib/supabase/admin");
  const { error } = await admin().from("integrasjoner").upsert({
    navn: "fortnox",
    tilgangstoken: tilgang,
    fornyelsestoken: fornyelse,
    // Vi vet ikke hvor lenge det innlimte tokenet varer. Sett det som
    // utløpt, så fornyes det på første kall — det er tryggere enn å gjette
    // en time og få 401 midt i en synk.
    utloper: new Date(0).toISOString(),
    sist_feil: null,
    oppdatert: new Date().toISOString(),
  });

  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/fakturering");
  return { ok: true };
}

/* ---------------------------------------------------- Fakturaplan og kunder */

export async function settPlanStatus(id: string, status: "fakturert" | "betalt"): Promise<Svar> {
  const { supabase } = await krevAnsatt();
  const { error } = await supabase
    .from("fakturaplan")
    .update({ status, ...(status === "fakturert" ? { fakturert: new Date().toISOString() } : {}) })
    .eq("id", id);
  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/fakturering");
  return { ok: true };
}

/** Notat om at vi har tatt kontakt. Kunden hviler fra inaktivitetsvarsler i 30 dager. */
export async function loggKontakt(organisasjonId: string, notat: string): Promise<Svar> {
  const { supabase, user } = await krevAnsatt();
  if (!notat.trim()) return { ok: false, feil: ord().feil.manglerNavn };
  const { error } = await supabase
    .from("kundekontakt")
    .insert({ organisasjon_id: organisasjonId, notat: notat.trim(), opprettet_av: user.id });
  if (error) return { ok: false, feil: error.message };
  revalidatePath("/internt/aktivitet");
  return { ok: true };
}


/* -------------------------------------------------------------- Rabattkoder */

/** Bare superadmin: en rabatt er en margin, og margin ser ikke alle. */
export async function lagRabattkode(fd: FormData): Promise<Svar> {
  await krevSuperadmin();
  const { lagKampanjekode } = await import("@/lib/stripe");

  const kode = tekst(fd, "kode").toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (kode.length < 3) return { ok: false, feil: "Koden må ha minst tre tegn (bokstaver, tall, - og _)." };

  const type = tekst(fd, "type");
  const verdi = Number(tekst(fd, "verdi").replace(",", "."));
  if (!Number.isFinite(verdi) || verdi <= 0) return { ok: false, feil: "Skriv en rabatt større enn null." };
  if (type === "prosent" && verdi > 100) return { ok: false, feil: "Prosent kan ikke være over 100." };

  const varighet = (tekst(fd, "varighet") || "once") as "once" | "repeating" | "forever";
  const maneder = Number(tekst(fd, "maneder")) || undefined;
  if (varighet === "repeating" && !maneder) return { ok: false, feil: "Skriv hvor mange måneder rabatten gjelder." };
  if (varighet === "repeating" && maneder && (maneder < 1 || maneder > 36 || !Number.isInteger(maneder))) return { ok: false, feil: "Antall måneder må være et helt tall mellom 1 og 36." };

  const maks = Number(tekst(fd, "maks")) || undefined;
  const utloper = tekst(fd, "utloper") || undefined;

  const r = await lagKampanjekode({
    kode,
    ...(type === "prosent" ? { prosent: verdi } : { belopNok: verdi }),
    varighet,
    maneder,
    maksBruk: maks,
    utloper,
  });
  if (!r.ok) return r;
  revalidatePath("/internt/rabatt");
  return { ok: true };
}

export async function slaAvRabattkode(id: string): Promise<Svar> {
  await krevSuperadmin();
  const { slaAvKampanjekode } = await import("@/lib/stripe");
  const r = await slaAvKampanjekode(id);
  if (!r.ok) return r;
  revalidatePath("/internt/rabatt");
  return { ok: true };
}

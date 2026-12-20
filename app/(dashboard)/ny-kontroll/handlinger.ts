"use server";

import { revalidatePath } from "next/cache";
import { krevProfil } from "@/lib/tilgang";
import { validerOrgnr } from "@/lib/orgnr";
import { slaOppOrgEllerBedrift, type Enhet } from "@/lib/brreg";
import { HMS_PUNKTER, type Svar, type Resultat } from "@/lib/kontroll";
import { finnJav } from "@/lib/jav";
import { erRenholdsbransje, tolkStatus } from "@/lib/renhold";
import { hentSentralgodkjenning, type Sentralgodkjenning } from "@/lib/dibk";
import { screenSanksjoner, type Sanksjonstreff } from "@/lib/screening";
import { ord } from "@/lib/sprak";
import { grenseFeil, hentGrenser } from "@/lib/grenser";
import { hentRegnskap } from "@/lib/regnskap";
import { lagIndikatorer } from "@/lib/indikatorer";
import { proffIndikatorer, kreditStatus } from "@/lib/proff";
import { proffComplianceIndikatorer, complianceStatus } from "@/lib/proff-compliance";
import { lagNokkeltall } from "@/lib/nokkeltall";
import { nyBruk, proffKostnad } from "@/lib/proffpris";
import { orgnrFeil, brregFeil } from "@/lib/orgnrtekst";

/**
 * Kjører kontrollen og lagrer den. Oppslaget gjøres på nytt her, på
 * serveren — verdiene nettleseren sender inn er det brukeren så, ikke noe
 * vi kan la bestemme hva som havner i dokumentasjonen.
 */
export async function kjorKontroll(svar: Svar): Promise<Resultat> {
  const { supabase, profil, user } = await krevProfil();

  // Kvoten sjekkes før oppslagene. Proff koster per oppslag, og basen stopper
  // først når kontrollen lagres — da er pengene allerede brukt.
  const grenser = await hentGrenser(supabase, profil.organisasjon_id);
  if (grenser.kontrollerIgjen === 0) return { ok: false, feil: ord().grenser.feilKontroll };

  const validering = validerOrgnr(svar.orgnr);
  if (!validering.ok) return { ok: false, feil: orgnrFeil(ord(), validering.feil) };

  const oppslag = await slaOppOrgEllerBedrift(validering.orgnr);
  if (oppslag.status !== "funnet") {
    return {
      ok: false,
      feil:
        oppslag.status === "ikke-funnet"
          ? ord().feil.fantIngenEnhet
          : brregFeil(ord(), oppslag.melding),
    };
  }
  const enhet = oppslag.enhet;

  // Renholdsregisteret slås opp før vurderingen, så resultatet kan inngå i
  // kravlista. Bare for renholdsselskaper — for andre bransjer er registeret
  // ikke relevant, og en linje om det ville bare vært støy.
  let renhold: { status: string; godkjent: boolean } | null = null;
  if (erRenholdsbransje(enhet.bransje)) {
    const { data } = await supabase
      .from("renholdsvirksomheter")
      .select("status, godkjent")
      .eq("org_nr", enhet.orgnr)
      .maybeSingle();
    renhold = data ?? { status: "Ikke i registeret", godkjent: false };
  }

  // Begge er tilleggskilder: feiler de, skal kontrollen fortsatt kunne
  // kjøres. Da står de som «ikke kontrollert», ikke som «ingen funn».
  const [dibk, sanksjoner] = await Promise.all([
    hentSentralgodkjenning(enhet.orgnr).catch(
      () => ({ status: "feil", melding: "Oppslaget feilet" }) as Sentralgodkjenning,
    ),
    screenSanksjoner(supabase, { navn: enhet.navn, orgnr: enhet.orgnr }).catch(
      () => ({ treff: [], listeDato: null, kjort: false, rollerScreenet: false }),
    ),
  ]);

  // Skatteattesten ligger på leverandøren og er gyldig i seks måneder, så
  // den gjelder på tvers av anskaffelser. Den hentes før vurderingen fordi
  // § 5i-linja avhenger av den — og den hentes på organisasjonsnummer, for
  // leverandørraden opprettes først lenger ned.
  const { data: attest } = await supabase
    .from("skatteattester")
    .select("utstedt, leverandorer!inner(org_nr)")
    .eq("leverandorer.org_nr", enhet.orgnr)
    .order("utstedt", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Indikasjoner fra årsregnskapet. Feiler oppslaget, er det bare ingen indikasjoner.
  // Registre og Proff hentes samtidig. Etter hverandre tok det over 20 sekunder.
  const bruk = nyBruk();
  const [regnskap, kreditInd, complianceInd] = await Promise.all([
    hentRegnskap(enhet.orgnr).catch(() => []),
    proffIndikatorer(enhet.orgnr, bruk),
    proffComplianceIndikatorer(enhet.orgnr, enhet.navn, bruk),
  ]);
  const indikatorer = [...lagIndikatorer(enhet, regnskap), ...kreditInd, ...complianceInd];
  if (dibk.status === "ikke_registrert")
    indikatorer.push({
      id: "dibk-ikke-registrert",
      niva: "info",
      tittel: "Ikke registrert hos DiBK",
      tekst: "Selskapet har ikke sentral godkjenning. Ordningen har vært frivillig siden 2016, så dette er ikke et avvik.",
    });
  const proff = { kredit: kreditStatus(kreditInd), compliance: complianceStatus(complianceInd) };
  const nokkeltall = lagNokkeltall(regnskap, enhet.ansatte);

  const { krav, kilder, risiko: kravRisiko } = vurder(
    enhet, svar, renhold, dibk, sanksjoner,
    attest ? { utstedt: attest.utstedt as string } : null,
    { proff, harRegnskap: regnskap.length > 0 },
  );

  // Risikoen bygger på kravene. Men en varsel-indikasjon (for eksempel omsetning
  // uten ansatte, eller betalingsanmerkninger) skal ikke stå under «lav risiko».
  const risiko = kravRisiko === "lav" && indikatorer.some((i) => i.niva === "varsel") ? "middels" : kravRisiko;

  // Leverandøren må finnes før kontrollen kan peke på den. Er selskapet
  // kontrollert før, gjenbrukes raden — ellers legges den inn nå.
  const { data: finnes } = await supabase
    .from("leverandorer")
    .select("id")
    .eq("org_nr", enhet.orgnr)
    .maybeSingle();

  let leverandorId = finnes?.id as string | undefined;

  if (!leverandorId) {
    const { data: ny, error: leverandorFeil } = await supabase
      .from("leverandorer")
      .insert({
        organisasjon_id: profil.organisasjon_id,
        navn: enhet.navn,
        org_nr: enhet.orgnr,
        bransje: enhet.bransje,
        sted: enhet.sted,
        ansatte: enhet.ansatte,
        risiko,
        sist_kontrollert: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (leverandorFeil) return { ok: false, feil: grenseFeil(leverandorFeil.message, ord()) };
    leverandorId = ny.id;
  } else {
    await supabase
      .from("leverandorer")
      .update({ risiko, sist_kontrollert: new Date().toISOString() })
      .eq("id", leverandorId);
  }

  // Etter grenen over er den alltid satt, men det ser ikke typene. Sjekken
  // er ekte nok: uten leverandør er det ingenting å knytte kontrollen til.
  if (!leverandorId)
    return { ok: false, feil: ord().feil.ingenLeverandorKnytning };

  const { data: kontroll, error } = await supabase
    .from("kontroller")
    .insert({
      organisasjon_id: profil.organisasjon_id,
      leverandor_id: leverandorId,
      utfort_av: user.id,
      risiko,
      krav,
      kilder,
      indikatorer,
      nokkeltall,
      proff_kostnad: proffKostnad(bruk),
    })
    .select("id")
    .single();

  if (error) return { ok: false, feil: grenseFeil(error.message, ord()) };

  // Jav-kontrollen kjøres etter at kontrollen er lagret, og får ikke velte
  // den. Feiler oppslaget mot rolleregisteret, er kontrollen fortsatt gyldig
  // — jav-delen står da bare som ikke utført.
  try {
    const jav = await finnJav(supabase, {
      organisasjonId: profil.organisasjon_id,
      leverandorId: leverandorId,
      orgnr: enhet.orgnr,
    });

    if (jav.treff.length) {
      await supabase.from("jav_treff").insert(
        jav.treff.map((t) => ({
          organisasjon_id: profil.organisasjon_id,
          kontroll_id: kontroll.id,
          deltaker_id: t.deltaker_id,
          leverandor_id: t.leverandor_id,
          type_kobling: t.type_kobling,
          detaljer: t.detaljer,
        })),
      );
    }
  } catch {
    // Bevisst stille: kontrollen er allerede lagret og skal ikke rulles
    // tilbake fordi en tilleggssjekk ikke gikk gjennom.
  }

  revalidatePath("/leverandorer");
  revalidatePath("/oversikt");
  revalidatePath("/jav");

  return { ok: true, kontrollId: kontroll.id, risiko };
}

/**
 * Vurderingen. Registerflaggene er de harde: konkurs, tvangsavvikling og
 * avvikling er avvisningsgrunner etter § 24-2 og settes til brudd uansett
 * hva som er krysset av. Punktene brukeren ikke har bekreftet blir stående
 * som «ikke kontrollert» — de blir aldri stilltiende godkjent.
 */
function vurder(
  enhet: Enhet,
  svar: Svar,
  renhold: { status: string; godkjent: boolean } | null,
  dibk: Sentralgodkjenning,
  sanksjoner: {
    treff: Sanksjonstreff[];
    listeDato: string | null;
    kjort: boolean;
    rollerScreenet: boolean;
  },
  attest: { utstedt: string } | null,
  ekstra: {
    proff: { kredit: "ok" | "feil" | null; compliance: "ok" | "treff" | "feil" | null };
    harRegnskap: boolean;
  },
) {
  const krav: { ref: string; status: "ok" | "no" | "na"; tekst: string }[] = [];

  // Sanksjoner står først. Er det treff, er det det som avgjør om man i
  // det hele tatt kan handle med selskapet — før alt annet i lista.
  //
  // Proffs søk (selskap og personer i styre og ledelse) teller når det er
  // gjort. Navnetreff er aldri «brudd» her: de står som uavklart og må
  // kontrolleres manuelt, fordi mange heter det samme.
  const proffSanksjon = ekstra.proff.compliance;
  if (proffSanksjon === "ok") {
    krav.push({
      ref: "Sanksjoner",
      status: "ok",
      tekst: "Ingen treff på sanksjons- eller PEP-lister for selskapet og personene i styre og ledelse (Proff).",
    });
  } else if (proffSanksjon === "treff") {
    krav.push({
      ref: "Sanksjoner",
      status: "na",
      tekst: "Mulig treff på sanksjonsliste. Se indikasjonene under og kontroller manuelt før avtale inngås.",
    });
  } else if (!sanksjoner.kjort) {
    krav.push({
      ref: "Sanksjoner",
      status: "na",
      tekst: "Sanksjonssøk er ikke utført.",
    });
  } else if (sanksjoner.treff.length === 0) {
    // «eller rollene» bare når rollene faktisk ble screenet. Sto den
    // setningen der uansett, ville rapporten dekket over at styret aldri
    // ble slått opp — og styret er ofte det som treffer.
    krav.push({
      ref: "Sanksjoner",
      status: sanksjoner.rollerScreenet ? "ok" : "na",
      tekst: sanksjoner.rollerScreenet
        ? "Ingen treff mot EUs sanksjonsliste for selskapet eller rollene"
        : "Ingen treff mot EUs sanksjonsliste for selskapsnavnet. Styret kunne ikke hentes fra Enhetsregisteret og er ikke screenet.",
    });
  } else {
    for (const t of sanksjoner.treff) {
      // «Mulig treff», aldri «sanksjonert». Lista kobler på navn, og navn
      // tar feil. Et selskap som uriktig merkes som sanksjonert er rammet
      // hardt, og teksten her er det eneste som står mellom.
      krav.push({
        ref: "Sanksjoner",
        status: "no",
        tekst:
          `Mulig treff mot EUs sanksjonsliste: «${t.sokt}»` +
          (t.kilde === "rolle" ? ` (${t.rolle})` : "") +
          ` ligner «${t.treff}»` +
          (t.program ? ` i programmet ${t.program}` : "") +
          `. Treffet er navnelikhet og må verifiseres mot lista før avtale inngås.`,
      });
    }
  }

  krav.push({
    ref: "§ 24-2",
    status: enhet.konkurs || enhet.underTvangsavvikling ? "no" : "ok",
    tekst: enhet.konkurs
      ? "Selskapet er registrert konkurs"
      : enhet.underTvangsavvikling
        ? "Selskapet er under tvangsavvikling"
        : "Ingen konkurs eller tvangsavvikling registrert",
  });

  if (enhet.underAvvikling) {
    krav.push({
      ref: "§ 24-2",
      status: "no",
      tekst: "Selskapet er under avvikling",
    });
  }

  // § 5i — skatt og merverdiavgift.
  //
  // Attesten utleveres av Skatteetaten til selskapet selv, ikke til hvem som
  // helst som spør, så den må komme fra leverandøren. Gyldigheten regnes fra
  // datoen på attesten, ikke fra når den ble lastet opp: en attest sendt i
  // dag kan være et halvt år gammel.
  //
  // En utløpt attest er «ikke kontrollert», ikke «brudd». Leverandøren har
  // ikke gjort noe galt — vi har et dokument som er for gammelt til å si noe.
  const GYLDIG_DAGER = 183;
  const attestAlder = attest
    ? Math.floor(
        (Date.now() - new Date(`${attest.utstedt}T00:00:00Z`).getTime()) / 86_400_000,
      )
    : null;
  const attestNorsk = attest
    ? new Date(`${attest.utstedt}T00:00:00Z`).toLocaleDateString("nb-NO")
    : null;

  krav.push(
    attestAlder === null
      ? {
          ref: "§ 5i",
          status: "na",
          tekst:
            "Venter på skatteattest fra leverandøren. Skatteetaten utleverer den bare til selskapet selv, så leverandøren må sende den inn. Inntil den er mottatt er skatt og merverdiavgift ikke kontrollert.",
        }
      : attestAlder > GYLDIG_DAGER
        ? {
            ref: "§ 5i",
            status: "na",
            tekst: `Skatteattesten er utstedt ${attestNorsk} og er ${attestAlder} dager gammel. Attester eldre enn seks måneder kan ikke legges til grunn — be om en ny.`,
          }
        : {
            ref: "§ 5i",
            status: "ok",
            tekst: `Skatteattest mottatt fra leverandøren, utstedt ${attestNorsk}. Ingen restanser på skatt eller merverdiavgift oppgitt.`,
          },
  );

  // Renhold: § 4 i renholdsforskriften. Å kjøpe renhold fra et selskap som
  // ikke er godkjent har vært ulovlig siden 2012, så dette er et brudd og
  // ikke en advarsel.
  if (renhold) {
    krav.push({
      ref: "Renhold",
      status: renhold.godkjent
        ? "ok"
        : tolkStatus(renhold.status) === "under_behandling"
          ? "na"
          : "no",
      tekst: renhold.godkjent
        ? `Godkjent i Arbeidstilsynets renholdsregister (${renhold.status})`
        : tolkStatus(renhold.status) === "under_behandling"
          ? `Søknad til renholdsregisteret er under behandling (${renhold.status})`
          : `Ikke godkjent i Arbeidstilsynets renholdsregister (${renhold.status})`,
    });
  }

  for (const p of HMS_PUNKTER) {
    krav.push({
      ref: p.ref,
      status: svar.hms.includes(p.k) ? "ok" : "na",
      tekst: p.t,
    });
  }

  // Sentral godkjenning har vært frivillig siden 2016. Å ikke stå der er
  // ikke et avvik — det betyr at de ikke har søkt. Derfor «na» og ikke
  // «no», og en tekst som sier hvorfor.
  if (dibk.status === "godkjent") {
    krav.push({
      ref: "DiBK",
      status: "ok",
      tekst:
        `Sentral godkjenning gyldig${dibk.gyldigTil ? ` til ${dibk.gyldigTil}` : ""}` +
        (dibk.omrader.length ? ` for ${dibk.omrader.length} godkjenningsområder` : ""),
    });

    // Den ene linja som gjør § 5h etterprøvbar. Ellers er lærlingekravet
    // bare en avkryssing kunden gjør selv.
    if (svar.hms.includes("lare"))
      krav.push({
        ref: "§ 5h",
        status: dibk.larebedrift ? "ok" : "na",
        tekst: dibk.larebedrift
          ? "Registrert som godkjent lærebedrift hos DiBK"
          : "DiBK har ikke registrert selskapet som lærebedrift. Lærlingekravet er likevel krysset av — sjekk hvilken ordning det gjelder.",
      });
  } else if (dibk.status === "utlopt") {
    krav.push({
      ref: "DiBK",
      status: "na",
      tekst: `Sentral godkjenning er utløpt${dibk.gyldigTil ? ` (${dibk.gyldigTil})` : ""}. Ordningen er frivillig, så dette er ikke et avvik i seg selv.`,
    });
  }
  // «Ikke registrert» er ikke et krav som er ubesvart: DiBK svarte, og ordningen er
  // frivillig. Det står som en info-indikasjon, ikke som «ikke sjekket».

  if (svar.espd === "finnes") {
    krav.push({
      ref: "ESPD",
      status: "ok",
      tekst: "Egenerklæring levert med tilbudet",
    });
  } else if (svar.espd === "be") {
    krav.push({
      ref: "ESPD",
      status: "na",
      tekst: svar.espdFrist
        ? `Egenerklæring etterspurt, frist ${svar.espdFrist}`
        : "Egenerklæring etterspurt",
    });
  }

  // Bare kilder som faktisk er brukt. Står en kilde der med «inget svar» uten
  // at vi har spurt den, ser rapporten ufullstendig ut uten å være det.
  type Kilde = { navn: string; status: "svar" | "vedlegg" | "ikke"; tidspunkt: string | null };
  const na = new Date().toISOString();
  const kilder: Kilde[] = [{ navn: "Enhetsregisteret", status: "svar", tidspunkt: na }];
  if (ekstra.harRegnskap) kilder.push({ navn: "Regnskapsregisteret", status: "svar", tidspunkt: na });
  // Skatteattesten kommer fra leverandøren, ikke fra oss mot Skatteetaten.
  // Kilden er derfor «vedlegg» når den finnes — ikke «svar».
  if (attest) kilder.push({ navn: "Skatteattest fra leverandøren", status: "vedlegg", tidspunkt: `${attest.utstedt}T00:00:00Z` });
  if (renhold) kilder.push({ navn: "Arbeidstilsynets renholdsregister", status: "svar", tidspunkt: na });
  kilder.push({
    navn: "DiBK sentral godkjenning",
    status: dibk.status === "feil" ? "ikke" : "svar",
    tidspunkt: dibk.status === "feil" ? null : na,
  });
  if (sanksjoner.kjort) kilder.push({ navn: "EUs sanksjonsliste", status: "svar", tidspunkt: sanksjoner.listeDato });
  if (ekstra.proff.kredit) kilder.push({ navn: "Proff (kreditt)", status: ekstra.proff.kredit === "ok" ? "svar" : "ikke", tidspunkt: ekstra.proff.kredit === "ok" ? na : null });
  if (ekstra.proff.compliance) kilder.push({ navn: "Proff (sanksjoner og PEP)", status: ekstra.proff.compliance === "feil" ? "ikke" : "svar", tidspunkt: ekstra.proff.compliance === "feil" ? null : na });

  const brudd = krav.some((k) => k.status === "no");
  // Punkter som venter på leverandørens egenerklæring sier ikke noe om
  // leverandøren når de ikke er fylt ut, så de teller ikke i risikoen.
  const EGEN = new Set<string>(HMS_PUNKTER.map((p) => p.ref));
  const uavklart = krav.filter((k) => k.status === "na" && !EGEN.has(k.ref)).length;
  const risiko = brudd ? "hoy" : uavklart >= 3 ? "middels" : "lav";

  return { krav, kilder, risiko };
}

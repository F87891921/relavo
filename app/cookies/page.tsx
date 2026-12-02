import Link from "next/link";
import type { Metadata } from "next";
import { RelavoLogo } from "@/components/RelavoLogo";

const URL = "https://relavo.no/cookies";

export const metadata: Metadata = {
  title: "Informasjonskapsler (cookies) | Relavo",
  description:
    "Hvilke informasjonskapsler Relavo bruker, hva de er til for og hvor lenge de varer. Vi bruker bare nødvendige kapsler og ingen sporing.",
  alternates: { canonical: URL },
  openGraph: {
    url: URL,
    title: "Informasjonskapsler (cookies) | Relavo",
    description: "Hvilke informasjonskapsler Relavo bruker, hva de er til for og hvor lenge de varer.",
    images: ["https://relavo.no/brand/og.png"],
  },
};

/**
 * Kapslene som faktisk settes av koden. Endres det som settes (ny kapsel,
 * ny varighet), må tabellen endres her.
 */
const KAPSLER = [
  {
    navn: "sb-…-auth-token",
    formal: "Holder deg innlogget. Settes av innloggingstjenesten vår (Supabase) når du logger inn.",
    varighet: "Så lenge du er innlogget. Slettes når du logger ut.",
    type: "Nødvendig",
  },
  {
    navn: "sb-…-auth-token-code-verifier",
    formal: "Sikrer innlogging med Microsoft. Finnes bare mens innloggingen pågår.",
    varighet: "Kort, bare under innloggingen.",
    type: "Nødvendig",
  },
  {
    navn: "relavo_sprak",
    formal: "Husker språkvalget ditt.",
    varighet: "1 år",
    type: "Nødvendig",
  },
  {
    navn: "fortnox_state",
    formal: "Beskytter koblingen mot Fortnox mot forfalskede forespørsler. Settes bare hvis du kobler til Fortnox.",
    varighet: "10 minutter",
    type: "Nødvendig",
  },
];

export default function CookiesSide() {
  return (
    <div className="bg-surface min-h-screen">
      <header className="border-b border-border">
        <div className="max-w-[820px] mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" aria-label="Relavo, til forsiden">
            <RelavoLogo className="w-[92px] h-auto text-ink" />
          </Link>
          <Link href="/" className="text-[13px] text-dim hover:text-ink transition">
            ← Til forsiden
          </Link>
        </div>
      </header>

      <div className="max-w-[820px] mx-auto px-6 py-12">
        <h1 className="text-[32px] font-semibold tracking-tight mb-3">Informasjonskapsler (cookies)</h1>
        <p className="text-[14px] text-dim leading-relaxed mb-8">
          En informasjonskapsel er en liten tekstfil som nettleseren lagrer. Vi bruker bare de som er nødvendige for at
          tjenesten skal fungere. Vi bruker ingen kapsler for analyse, markedsføring eller sporing, og har derfor
          ingen samtykkebanner.
        </p>

        <h2 className="text-[20px] font-semibold tracking-tight mb-4 pb-3 border-b border-border">
          Kapslene vi bruker
        </h2>
        <div className="overflow-x-auto mb-10">
          <table className="w-full text-[13.5px] text-left border-collapse">
            <thead>
              <tr className="text-dim border-b border-border">
                <th className="py-2 pr-4 font-medium">Navn</th>
                <th className="py-2 pr-4 font-medium">Hva den er til for</th>
                <th className="py-2 pr-4 font-medium">Varighet</th>
                <th className="py-2 font-medium">Type</th>
              </tr>
            </thead>
            <tbody>
              {KAPSLER.map((k) => (
                <tr key={k.navn} className="border-b border-border align-top">
                  <td className="py-3 pr-4 font-mono text-[12.5px] whitespace-nowrap">{k.navn}</td>
                  <td className="py-3 pr-4 text-dim leading-relaxed">{k.formal}</td>
                  <td className="py-3 pr-4 text-dim leading-relaxed">{k.varighet}</td>
                  <td className="py-3 text-dim">{k.type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="text-[20px] font-semibold tracking-tight mb-4 pb-3 border-b border-border">
          Betaling hos Stripe
        </h2>
        <p className="text-[14px] text-dim leading-relaxed mb-10">
          Når du betaler, sendes du til Stripe sin betalingsside. Den ligger på stripe.com og har Stripe sine egne
          kapsler for sikkerhet og svindelforebygging. Les mer i{" "}
          <a className="text-accent hover:underline" href="https://stripe.com/no/cookies-policy/legal" rel="noopener noreferrer">
            Stripe sin cookie-erklæring
          </a>
          .
        </p>

        <h2 className="text-[20px] font-semibold tracking-tight mb-4 pb-3 border-b border-border">
          Samtykke og regler
        </h2>
        <p className="text-[14px] text-dim leading-relaxed mb-3">
          Bruk av informasjonskapsler reguleres av ekomloven § 2-7 b. Kapsler som er nødvendige for at tjenesten du
          ber om skal fungere, krever ikke samtykke. Skulle vi senere ta i bruk andre kapsler, ber vi om samtykke
          først, og denne siden oppdateres.
        </p>

        <h2 className="text-[20px] font-semibold tracking-tight mt-10 mb-4 pb-3 border-b border-border">
          Slik sletter du kapsler
        </h2>
        <p className="text-[14px] text-dim leading-relaxed mb-3">
          Du kan slette kapsler i innstillingene i nettleseren din når som helst. Da blir du logget ut og språkvalget
          nullstilles, men ingenting annet går tapt.
        </p>

        <p className="text-[14px] text-dim leading-relaxed mt-10">
          Spørsmål? Se{" "}
          <Link className="text-accent hover:underline" href="/juridisk#personvern">personvernerklæringen</Link> eller{" "}
          <Link className="text-accent hover:underline" href="/kontakt">ta kontakt</Link>.
        </p>
      </div>
    </div>
  );
}

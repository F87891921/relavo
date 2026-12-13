import type { Metadata } from "next";
import { ord } from "@/lib/sprak";
import { renholdstall } from "@/lib/renholdstall";
import { RELAVO } from "@/lib/relavo";
import "./landing.css";

import { LandingNav } from "@/components/landing/LandingNav";
import { Hero } from "@/components/landing/Hero";
import { Sources } from "@/components/landing/Sources";
import { Tallet } from "@/components/landing/Tallet";
import { Plattform } from "@/components/landing/Plattform";
import { Regelverk } from "@/components/landing/Regelverk";
import { Priser } from "@/components/landing/Priser";
import { Faq } from "@/components/landing/Faq";
import { Close } from "@/components/landing/Close";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { Avslojning } from "@/components/landing/Avslojning";
import { Rullenav } from "@/components/landing/Rullenav";

export const metadata: Metadata = {
  alternates: { canonical: "https://relavo.no" },
  // openGraph her erstatter hele objektet fra rotoppsettet (ikke flettet),
  // så alt må stå med.
  openGraph: {
    url: "https://relavo.no",
    siteName: "Relavo",
    locale: "nb_NO",
    type: "website",
    title: "Relavo — leverandørkontroll for offentlige anskaffelser",
    description:
      "Kontroller leverandører mot offentlige registre og lagre resultatet som dokumentasjon på kontrollplikten i § 5i. Sanksjon, PEP og leverandørkjede i én rapport.",
    images: [{ url: "https://relavo.no/brand/og.png", width: 1200, height: 630, alt: "Relavo — Kontrollen du må gjøre. Beviset du må ha." }],
  },
};

// Strukturerte data for forsiden: hvem som står bak, og hva siden er.
const STRUKTURERTE_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://relavo.no/#organisasjon",
      name: "Relavo",
      url: "https://relavo.no",
      logo: "https://relavo.no/brand/relavo-logo.png",
      email: "hej@lodtech.se",
      sameAs: [RELAVO.sosiale.linkedin, RELAVO.sosiale.instagram],
      parentOrganization: { "@type": "Organization", name: "Lod Tech AB" },
    },
    {
      "@type": "WebSite",
      "@id": "https://relavo.no/#nettsted",
      url: "https://relavo.no",
      name: "Relavo",
      inLanguage: "nb-NO",
      publisher: { "@id": "https://relavo.no/#organisasjon" },
    },
    {
      "@type": "SoftwareApplication",
      name: "Relavo",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description:
        "Leverandørkontroll for offentlige anskaffelser: kontroll mot offentlige registre, sanksjons- og PEP-treff og leverandørkjeden, lagret som dokumentasjon.",
      url: "https://relavo.no",
      inLanguage: "nb-NO",
    },
  ],
};

/**
 * Forsiden, portet fra relavo-landing.html. Innloggingsmodalen med
 * demokontoer er byttet mot den ekte /logg-inn-ruten, som går mot
 * Supabase Auth — alt annet er samme innhold og samme uttrykk.
 */
export default async function Hjemmeside() {
  const t = ord().landing;

  // Tallet hentes, det skrives ikke inn. Går oppslaget ikke, vises
  // seksjonen ikke i det hele tatt — en forside som gjetter på sin egen
  // nøkkeltall er verre enn en forside uten.
  const tall = await renholdstall();

  return (
    <div className="landing">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUKTURERTE_DATA).replace(/</g, "\\u003c") }}
      />
      {/* Samme spørsmål som vises i Faq-seksjonen under, slik at søk og AI-svar kan sitere dem. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: t.faq.sporsmal.map(({ q, a }) => ({
              "@type": "Question",
              name: q,
              acceptedAnswer: { "@type": "Answer", text: a },
            })),
          }).replace(/</g, "\\u003c"),
        }}
      />
      <Avslojning />
      <Rullenav />
      <LandingNav />
      <main>
        <Hero />
        <Sources />
        {tall && (
          <Tallet
            ikkeGodkjente={tall.ikkeGodkjente}
            totalt={tall.totalt}
            hentet={tall.hentet}
          />
        )}
        <Plattform />
        <Regelverk />
        <Priser />
        <Faq
          eyebrow={t.faq.eyebrow}
          tittel={t.faq.tittel}
          sporsmal={t.faq.sporsmal}
        />
        <Close />
      </main>
      <LandingFooter />
    </div>
  );
}

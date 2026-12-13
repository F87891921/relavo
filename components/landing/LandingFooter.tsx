import { ord, ordbokFor, type Sprak } from "@/lib/sprak";
import Link from "next/link";
import { RelavoLogo } from "@/components/RelavoLogo";
import { RELAVO, relavoOrgNr } from "@/lib/relavo";

/**
 * Bunnraden. De juridiske dokumentene ligger samlet på /juridisk med
 * ankere, slik prototypen hadde dem.
 *
 * Avtaleparten står her, ikke bare i vilkårene. Et NUF er en filial og
 * ikke et eget rettssubjekt — rettssubjektet er det svenske aksjebolaget.
 * En offentlig innkjøper som skal føre oss opp i en protokoll trenger å
 * se hvem de faktisk inngår avtale med uten å måtte åpne vilkårene.
 */
export function LandingFooter({ forsprak }: { forsprak?: Sprak } = {}) {
  const t = (forsprak ? ordbokFor(forsprak) : ord()).landing;

  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-in">
          <span className="logo">
            <RelavoLogo />
          </span>
          <p>
            {t.foot.tekst}
            <span className="foot-part">
              {RELAVO.navn}, org.nr {relavoOrgNr()} — {t.foot.avdeling}{" "}
              {RELAVO.morNavn}, org.nr {RELAVO.morOrgNr}
            </span>
          </p>
          <div className="foot-l">
            <a href="/#plattform">{t.nav.plattform}</a>
            <a href="/#priser">{t.nav.priser}</a>
            <Link href="/guide">Videoguide</Link>
            <Link href="/veiledning">Veiledning</Link>
            <Link href="/juridisk#vilkar">{t.foot.vilkar}</Link>
            <Link href="/juridisk#personvern">{t.foot.personvern}</Link>
            <Link href="/cookies">{t.foot.cookies}</Link>
            <Link href="/kontakt">{t.foot.kontakt}</Link>
            <span className="foot-s">
              <a href={RELAVO.sosiale.linkedin} target="_blank" rel="noopener noreferrer" aria-label="Relavo på LinkedIn">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
                </svg>
              </a>
              <a href={RELAVO.sosiale.instagram} target="_blank" rel="noopener noreferrer" aria-label="Relavo på Instagram">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" />
                  <circle cx="12" cy="12" r="4.2" />
                  <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
                </svg>
              </a>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

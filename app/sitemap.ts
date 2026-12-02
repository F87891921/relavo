import type { MetadataRoute } from "next";
import { OPPDATERT, VEILEDNINGER } from "./veiledning/innhold";

/**
 * lastModified for veiledningssidene er datoen innholdet sist ble endret
 * (OPPDATERT i innhold.ts), ikke tidspunktet sitemapen ble bygget. Et
 * sitemap som sier «endret nå» ved hvert bygg lærer Google å ignorere datoen.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  // Datoen innholdet sist ble endret, ikke byggetidspunktet. Endres forsiden,
  // vilkårene eller kontaktsiden, flyttes datoen her.
  const faste = [
    { sti: "", endret: "2026-11-15" },
    { sti: "/juridisk", endret: "2026-11-15" },
    { sti: "/kontakt", endret: "2026-11-06" },
    { sti: "/cookies", endret: "2026-12-02" },
  ].map(({ sti, endret }) => ({
    url: `https://relavo.no${sti}`,
    lastModified: new Date(endret),
  }));
  const veiledning = [
    { url: "https://relavo.no/guide", lastModified: new Date(OPPDATERT) },
    { url: "https://relavo.no/veiledning", lastModified: new Date(OPPDATERT) },
    ...VEILEDNINGER.map((v) => ({
      url: `https://relavo.no/veiledning/${v.slug}`,
      lastModified: new Date(OPPDATERT),
    })),
  ];
  return [...faste, ...veiledning];
}

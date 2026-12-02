import type { Metadata } from "next";
import { Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { aktivtSprak, ord } from "@/lib/sprak";
import { Sprakgiver } from "@/components/Sprakgiver";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
});

const BESKRIVELSE =
  "Kontroller leverandører mot offentlige registre og lagre resultatet som dokumentasjon på kontrollplikten i § 5i. Sanksjon, PEP og leverandørkjede i én rapport.";
const DELINGSBILDE = "https://relavo.no/brand/og.png";

// Standardverdier som alle sider arver. Sidene som har egne titler og
// beskrivelser (veiledning, guide) overstyrer dem. Canonical settes IKKE her:
// da ville hver side uten egen canonical peke på forsiden.
export const metadata: Metadata = {
  metadataBase: new URL("https://relavo.no"),
  title: "Relavo — leverandørkontroll for offentlige anskaffelser",
  description: BESKRIVELSE,
  openGraph: {
    siteName: "Relavo",
    locale: "nb_NO",
    type: "website",
    title: "Relavo — leverandørkontroll for offentlige anskaffelser",
    description: BESKRIVELSE,
    images: [{ url: DELINGSBILDE, width: 1200, height: 630, alt: "Relavo — Kontrollen du må gjøre. Beviset du må ha." }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Relavo — leverandørkontroll for offentlige anskaffelser",
    description: BESKRIVELSE,
    images: [DELINGSBILDE],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={aktivtSprak()} className={`${inter.variable} ${plexMono.variable}`}>
      <body>
        <Sprakgiver ordbok={ord()}>{children}</Sprakgiver>
      </body>
    </html>
  );
}

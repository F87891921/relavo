import Link from "next/link";

export const metadata = { title: "Fant ikke siden | Relavo", robots: { index: false } };

export default function IkkeFunnet() {
  return (
    <div className="bg-surface min-h-screen flex items-center justify-center px-6">
      <div className="max-w-[420px] text-center">
        <h1 className="text-[28px] font-semibold text-ink mb-3">Fant ikke siden</h1>
        <p className="text-[15px] text-dim mb-6">
          Adressen finnes ikke, eller siden er flyttet. Gå til forsiden, eller ta kontakt hvis du mener noe skulle vært her.
        </p>
        <Link href="/" className="text-[14px] font-medium text-ink underline">Til forsiden</Link>
        <span className="mx-3 text-dim">·</span>
        <Link href="/kontakt" className="text-[14px] font-medium text-ink underline">Kontakt oss</Link>
      </div>
    </div>
  );
}

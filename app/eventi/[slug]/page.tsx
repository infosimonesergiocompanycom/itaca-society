import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { events, membershipFee } from "@/data/itacaData";
import { longDate, timeLabel } from "@/lib/format";

const find = (slug: string) => events.find((e) => e.slug === slug && !e.bozza && e.body);

export function generateStaticParams() {
  return events.filter((e) => !e.bozza && e.body).map((e) => ({ slug: e.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const e = find((await params).slug);
  if (!e) return {};
  return {
    title: e.title,
    description: e.excerpt,
    openGraph: { title: `${e.title} · ${longDate(e.date)}`, description: e.excerpt, images: [e.image] },
  };
}

const btn =
  "inline-block px-6 py-3 text-[0.75rem] font-medium uppercase tracking-[0.12em] transition-colors duration-300";

/** Pagina di un singolo appuntamento: locandina, racconto, cosa comprende l'ingresso e come partecipare. */
export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const e = find((await params).slug);
  if (!e) notFound();
  const rows: [string, string][] = [
    ["Data", longDate(e.date)],
    ["Orario", timeLabel(e.time)],
    ["Luogo", `${e.place}, ${e.room}`],
    ["Ingresso", "riservato ai soci Itaca Society"],
  ];
  return (
    <article className="px-5 pb-24 pt-32 sm:px-16 sm:pb-32 sm:pt-40">
      <div className="grid items-start gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-24">
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-nebbia lg:sticky lg:top-28 lg:max-w-[560px]">
          <Image src={e.image} alt={`Locandina di ${e.title}`} fill priority sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" />
        </div>

        <div className="max-w-xl">
          <p className="eyebrow">
            {e.category}
            {e.partner ? ` · con ${e.partner}` : ""}
          </p>
          <h1 className="mt-6 font-serif text-[2.6rem] font-normal leading-[1.02] sm:text-[3.8rem]">{e.title}</h1>

          <dl className="mt-10 border-t border-carbone">
            {rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[7rem_1fr] gap-4 border-b border-linea py-3 text-[0.9375rem]">
                <dt className="text-tortora">{k}</dt>
                <dd className="first-letter:uppercase">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-10 space-y-5 font-serif text-[1.15rem] leading-[1.5]">
            {e.body?.map((p, i) => (
              <p key={i} className={i === 0 ? "italic" : undefined}>
                {p}
              </p>
            ))}
          </div>

          {e.includes && e.includes.length > 0 && (
            <div className="mt-12">
              <p className="eyebrow">L&apos;ingresso comprende</p>
              <ul className="mt-5 space-y-2 text-[0.9375rem]">
                {e.includes.map((i) => (
                  <li key={i} className="flex gap-3">
                    <span className="text-terracotta" aria-hidden>
                      —
                    </span>
                    {i}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-12 bg-nebbia px-6 py-6">
            <p className="text-[0.9375rem] leading-relaxed">
              L&apos;ingresso è riservato ai soci. La tessera Itaca Society si sottoscrive online, costa {membershipFee} l&apos;anno e dà accesso a
              tutti i nostri appuntamenti: all&apos;ingresso basta mostrare il QR della tessera digitale.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/diventa-socio" className={`${btn} bg-carbone text-calce hover:bg-terracotta`}>
                Chiedi di entrare
              </Link>
              <Link href="/area-soci" className={`${btn} border border-carbone/40 hover:border-carbone`}>
                Sono già socio
              </Link>
            </div>
          </div>

          <p className="mt-10 font-serif text-[1.05rem] italic">Ogni viaggio è un ritorno a sé stessi.</p>
          <p className="mt-6 text-sm">
            <Link href="/eventi" className="underline underline-offset-4 hover:text-terracotta">
              Tutto il calendario
            </Link>
          </p>
        </div>
      </div>
    </article>
  );
}

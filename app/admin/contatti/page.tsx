import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { allInterests, allTags, kindLabel, listContacts, upcomingBirthdays, type ContactFilters } from "@/lib/server/crm";
import { AdminNav } from "@/components/admin/AdminNav";
import { cn, longDate, shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Contatti", robots: { index: false } };

const TIPI: [string, string][] = [
  ["tutti", "Tutti"],
  ["soci", "Tutti i soci"],
  ["active", "Soci attivi"],
  ["awaiting_payment", "Quota da versare"],
  ["pending", "Domande in attesa"],
  ["expired", "Tessere scadute"],
  ["newsletter", "Solo newsletter"],
];

const kindStyle: Record<string, string> = {
  active: "bg-[#3d6b54] text-calce",
  awaiting_payment: "bg-terracotta/15 text-terracotta",
  pending: "bg-nebbia",
  expired: "bg-nebbia text-tortora",
  newsletter: "border border-linea",
};

export default async function ContactsPage({ searchParams }: { searchParams: Promise<ContactFilters> }) {
  await requireAdmin();
  const f = await searchParams;
  const [contacts, everyone, tags, interests, birthdays] = await Promise.all([listContacts(f), listContacts(), allTags(), allInterests(), upcomingBirthdays(14)]);
  const withConsent = everyone.filter((c) => c.newsletter).length;
  const active = Object.entries(f).filter(([, v]) => v && v !== "tutti") as [string, string][];
  // Nell'export «tipo» indica già il tipo di file: il filtro viaggia come «tipo_contatto»
  const exportQs = new URLSearchParams(active.map(([k, v]) => [k === "tipo" ? "tipo_contatto" : k, v])).toString();

  return (
    <div className="px-4 pb-24 pt-28 sm:px-6 sm:pt-32">
      <AdminNav active="contatti" />
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-[1.9rem] font-semibold sm:text-[2.7rem]">Contatti</h1>
          <p className="mt-2 text-[0.9375rem] text-tortora">
            Soci e iscritti alla newsletter in un&apos;unica rubrica: {everyone.length} contatti, {withConsent} con consenso alle comunicazioni.
          </p>
        </div>
        <a href={`/admin/export?tipo=contatti${exportQs ? `&${exportQs}` : ""}`} className="border border-carbone px-5 py-2.5 text-[0.8125rem] font-semibold hover:bg-carbone hover:text-calce">
          Esporta questa vista (CSV)
        </a>
      </div>

      {birthdays.length > 0 && (
        <section className="mt-8 border border-linea" aria-labelledby="compleanni">
          <h2 id="compleanni" className="border-b border-linea bg-nebbia px-5 py-3 text-[0.9375rem] font-semibold">
            Compleanni dei prossimi 14 giorni
          </h2>
          <ul className="divide-y divide-linea">
            {birthdays.map((b) => (
              <li key={b.email} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-3 text-sm">
                <Link href={`/admin/contatti/${encodeURIComponent(b.email)}`} className="font-semibold underline-offset-4 hover:underline">
                  {b.name}
                </Link>
                <span className="text-tortora">
                  {b.inDays === 0 ? <strong className="text-terracotta">Oggi</strong> : b.inDays === 1 ? "Domani" : longDate(b.date)} · {b.age} anni
                  {b.kind !== "active" && ` · ${kindLabel[b.kind].toLowerCase()}, niente email`}
                  {b.kind === "active" && b.noGreetings && " · etichetta «no auguri», niente email"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]" role="search">
        <input name="q" defaultValue={f.q} placeholder="Cerca nome, email, comune, tessera…" className="field mt-0 py-2 text-sm" />
        <select name="tipo" defaultValue={f.tipo ?? "tutti"} className="field mt-0 py-2 text-sm" aria-label="Tipo di contatto">
          {TIPI.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select name="consenso" defaultValue={f.consenso ?? ""} className="field mt-0 py-2 text-sm" aria-label="Consenso newsletter">
          <option value="">Consenso: tutti</option>
          <option value="si">Con consenso</option>
          <option value="no">Senza consenso</option>
        </select>
        <select name="interesse" defaultValue={f.interesse ?? ""} className="field mt-0 py-2 text-sm" aria-label="Interesse">
          <option value="">Ogni interesse</option>
          {interests.map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
        <select name="tag" defaultValue={f.tag ?? ""} className="field mt-0 py-2 text-sm" aria-label="Etichetta">
          <option value="">Ogni etichetta</option>
          {tags.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <button className="bg-carbone px-5 py-2 text-[0.8125rem] font-semibold text-calce hover:bg-carbone/80">Filtra</button>
      </form>

      <p className="mt-6 text-sm text-tortora">
        {contacts.length} {contacts.length === 1 ? "contatto" : "contatti"}
        {exportQs && (
          <>
            {" · "}
            <Link href="/admin/contatti" className="underline underline-offset-4 hover:text-carbone">
              Togli i filtri
            </Link>
          </>
        )}
      </p>

      <div className="mt-3 overflow-x-auto border-t border-carbone">
        <table className="w-full min-w-[900px] text-left text-[0.875rem]">
          <thead className="text-tortora">
            <tr className="border-b border-linea">
              <th className="py-3 pr-4 font-medium">Contatto</th>
              <th className="py-3 pr-4 font-medium">Tipo</th>
              <th className="py-3 pr-4 font-medium">Newsletter</th>
              <th className="py-3 pr-4 font-medium">Comune · interessi</th>
              <th className="py-3 pr-4 font-medium">Presenze</th>
              <th className="py-3 font-medium">Etichette</th>
            </tr>
          </thead>
          <tbody>
            {contacts.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-tortora">
                  Nessun contatto con questi filtri.
                </td>
              </tr>
            )}
            {contacts.map((c) => (
              <tr key={c.email} className="border-b border-linea align-top">
                <td className="py-3 pr-4">
                  <Link href={`/admin/contatti/${encodeURIComponent(c.email)}`} className="font-medium hover:text-terracotta">
                    {c.name || c.email}
                  </Link>
                  {c.name && <p className="text-tortora">{c.email}</p>}
                </td>
                <td className="py-3 pr-4">
                  <span className={cn("inline-block px-2 py-0.5 text-xs", kindStyle[c.kind] ?? "bg-nebbia")}>{kindLabel[c.kind]}</span>
                  {c.cardNumber && <p className="mt-1 text-xs text-tortora">{c.cardNumber}</p>}
                </td>
                <td className="py-3 pr-4">{c.newsletter ? "Sì" : <span className="text-tortora">No</span>}</td>
                <td className="py-3 pr-4">
                  {c.city ?? <span className="text-tortora">—</span>}
                  {c.interests.length > 0 && <p className="text-xs text-tortora">{c.interests.join(", ")}</p>}
                </td>
                <td className="py-3 pr-4">
                  {c.checkins}
                  {c.lastCheckin && <p className="text-xs text-tortora">ultima {shortDate(c.lastCheckin.slice(0, 10))}</p>}
                </td>
                <td className="py-3">
                  <div className="flex flex-wrap gap-1">
                    {c.tags.map((t) => (
                      <Link key={t} href={`/admin/contatti?tag=${encodeURIComponent(t)}`} className="bg-nebbia px-2 py-0.5 text-xs hover:bg-linea">
                        {t}
                      </Link>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

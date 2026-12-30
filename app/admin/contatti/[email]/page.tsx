import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/server/auth";
import { emailHistory, findContact, kindLabel, notesFor } from "@/lib/server/crm";
import { checkinsFor, consentHistory, findMemberByEmail, paymentsFor } from "@/lib/server/members";
import { events } from "@/data/itacaData";
import { AdminNav } from "@/components/admin/AdminNav";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addNoteAction, addTagAction, deleteNoteAction, removeTagAction } from "@/app/admin/crm-actions";
import { formatFee } from "@/lib/server/config";
import { shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Scheda contatto", robots: { index: false } };

const kindName: Record<string, string> = {
  approvazione: "Domanda accolta",
  tessera_attiva: "Tessera attiva",
  reset_password: "Reimpostazione password",
  newsletter: "Newsletter",
  benvenuto_newsletter: "Benvenuto newsletter",
  sollecito_quota: "Promemoria quota",
  rinnovo_30: "Rinnovo a 30 giorni",
  rinnovo_7: "Rinnovo a 7 giorni",
  tessera_scaduta: "Tessera scaduta",
  promemoria_evento: "Promemoria evento",
};

const methodName: Record<string, string> = { stripe: "online", cash: "contanti", transfer: "bonifico", demo: "prova" };

function when(ts: string) {
  return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }).format(
    // Postgres restituisce «2026-12-02 15:04:05.123+00»: lo porto nel formato ISO che JavaScript sa leggere
    new Date(ts.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00")),
  );
}

export default async function ContactPage({ params }: { params: Promise<{ email: string }> }) {
  await requireAdmin();
  const email = decodeURIComponent((await params).email).toLowerCase();
  const c = await findContact(email);
  if (!c) notFound();
  const m = c.memberId ? await findMemberByEmail(email) : null;
  const [notes, mails, payments, checkins, consents] = await Promise.all([
    notesFor(email),
    emailHistory(email),
    m ? paymentsFor(m.id) : [],
    m ? checkinsFor(m.id) : [],
    m ? consentHistory(m.id) : [],
  ]);
  const eventTitle = (slug: string) => events.find((e) => e.slug === slug)?.title ?? (slug === "ingresso-generico" ? "Ingresso generico" : slug);

  const facts: [string, string][] = [
    ["Email", c.email],
    ...(m
      ? ([
          ["Telefono", m.phone ?? "—"],
          ["Nascita", `${shortDate(m.birth_date)}, ${m.birth_place}`],
          ["Residenza", `${m.address}, ${m.city}`],
          ["Codice fiscale", m.fiscal_code],
          ["Tessera", c.cardNumber ? `${c.cardNumber}${m.paid_until ? ` · fino al ${shortDate(m.paid_until)}` : ""}` : "—"],
          ["Interessi", c.interests.join(", ") || "—"],
          ["Consenso sponsor", m.sponsor_consent ? "Sì" : "No"],
        ] as [string, string][])
      : []),
    ["Newsletter", c.newsletter ? "Sì, riceve le lettere" : "No"],
    ["Nella rubrica dal", shortDate(c.since.slice(0, 10))],
  ];

  return (
    <div className="px-4 pb-24 pt-28 sm:px-6 sm:pt-32">
      <AdminNav active="contatti" />
      <Link href="/admin/contatti" className="text-[0.8125rem] font-semibold hover:underline hover:underline-offset-4">
        ← Tutti i contatti
      </Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.9rem] font-semibold sm:text-[2.7rem]">{c.name || c.email}</h1>
          <p className="mt-2 text-[0.9375rem] text-tortora">{kindLabel[c.kind]}</p>
        </div>
        <a href={`mailto:${c.email}`} className="border border-carbone px-5 py-2.5 text-[0.8125rem] font-semibold hover:bg-carbone hover:text-calce">
          Scrivi un&apos;email
        </a>
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-12">
          <section>
            <h2 className="eyebrow">Dati</h2>
            <dl className="mt-4 border-t border-carbone text-[0.9375rem]">
              {facts.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[9rem_1fr] gap-4 border-b border-linea py-2.5">
                  <dt className="text-tortora">{k}</dt>
                  <dd className="break-words">{v}</dd>
                </div>
              ))}
            </dl>
            {m?.motivation && (
              <p className="mt-4 bg-nebbia px-4 py-3 text-sm">
                <span className="text-tortora">Che cosa porta: </span>
                {m.motivation}
              </p>
            )}
          </section>

          <section>
            <h2 className="eyebrow">Etichette</h2>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {c.tags.length === 0 && <p className="text-sm text-tortora">Nessuna etichetta.</p>}
              {c.tags.map((t) => (
                <form key={t} action={removeTagAction} className="flex items-center bg-nebbia text-sm">
                  <input type="hidden" name="email" value={c.email} />
                  <input type="hidden" name="tag" value={t} />
                  <span className="py-1 pl-3">{t}</span>
                  <SubmitButton className="px-2 py-1 text-tortora hover:text-terracotta" title={`Togli «${t}»`} pending="…">
                    ×
                  </SubmitButton>
                </form>
              ))}
            </div>
            <form action={addTagAction} className="mt-3 flex gap-2">
              <input type="hidden" name="email" value={c.email} />
              <input name="tag" required placeholder="Nuova etichetta, es. volontario, stampa, VIP" className="field mt-0 flex-1 py-2 text-sm" />
              <SubmitButton className="border border-carbone px-4 py-2 text-[0.8125rem] font-semibold hover:bg-carbone hover:text-calce" pending="…">
                Aggiungi
              </SubmitButton>
            </form>
          </section>

          <section>
            <h2 className="eyebrow">Note</h2>
            <form action={addNoteAction} className="mt-4">
              <input type="hidden" name="email" value={c.email} />
              <textarea name="body" required rows={3} placeholder="Telefonata, preferenze, richieste…" className="field mt-0 w-full text-sm" />
              <SubmitButton className="mt-2 bg-carbone px-5 py-2 text-[0.8125rem] font-semibold text-calce hover:bg-carbone/80" pending="Salvataggio…">
                Salva la nota
              </SubmitButton>
            </form>
            <ul className="mt-5 space-y-3">
              {notes.map((n) => (
                <li key={n.id} className="border-l-2 border-terracotta/50 pl-4">
                  <p className="whitespace-pre-line text-[0.9375rem]">{n.body}</p>
                  <div className="mt-1 flex items-center gap-3 text-xs text-tortora">
                    <span>
                      {when(n.created_at)}
                      {n.author ? ` · ${n.author}` : ""}
                    </span>
                    <form action={deleteNoteAction}>
                      <input type="hidden" name="id" value={n.id} />
                      <input type="hidden" name="email" value={c.email} />
                      <SubmitButton className="underline underline-offset-2 hover:text-terracotta" pending="…">
                        elimina
                      </SubmitButton>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="space-y-12">
          {m && (
            <section>
              <h2 className="eyebrow">Quote</h2>
              <ul className="mt-4 border-t border-carbone text-[0.9375rem]">
                {payments.length === 0 && <li className="border-b border-linea py-2.5 text-tortora">Nessuna quota versata.</li>}
                {payments.map((p) => (
                  <li key={p.created_at} className="flex justify-between gap-4 border-b border-linea py-2.5">
                    <span>
                      {shortDate(p.period_start)} – {shortDate(p.period_end)}
                    </span>
                    <span className="text-tortora">
                      {formatFee(p.amount_cents)} · {methodName[p.method] ?? p.method}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {m && (
            <section>
              <h2 className="eyebrow">Presenze</h2>
              <ul className="mt-4 border-t border-carbone text-[0.9375rem]">
                {checkins.length === 0 && <li className="border-b border-linea py-2.5 text-tortora">Ancora nessuna presenza.</li>}
                {checkins.map((k) => (
                  <li key={k.event_slug} className="flex justify-between gap-4 border-b border-linea py-2.5">
                    <span>{eventTitle(k.event_slug)}</span>
                    <span className="text-tortora">{when(k.created_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h2 className="eyebrow">Email inviate</h2>
            <ul className="mt-4 border-t border-carbone text-[0.9375rem]">
              {mails.length === 0 && <li className="border-b border-linea py-2.5 text-tortora">Nessuna email registrata finora.</li>}
              {mails.map((e, i) => (
                <li key={i} className="border-b border-linea py-2.5">
                  <div className="flex justify-between gap-4">
                    <span>{e.subject}</span>
                    <span className="shrink-0 text-tortora">{when(e.created_at)}</span>
                  </div>
                  <p className="text-xs text-tortora">
                    {kindName[e.kind] ?? e.kind}
                    {!e.ok && <span className="text-terracotta"> · non consegnata</span>}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          {consents.length > 0 && (
            <section>
              <h2 className="eyebrow">Registro dei consensi</h2>
              <ul className="mt-4 border-t border-carbone text-[0.875rem]">
                {consents.map((k, i) => (
                  <li key={i} className="flex justify-between gap-4 border-b border-linea py-2">
                    <span>
                      {k.kind === "marketing" ? "Comunicazioni" : "Sponsor"} · {k.granted ? "dato" : "revocato"}
                    </span>
                    <span className="text-tortora">
                      {when(k.created_at)} · {k.source}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

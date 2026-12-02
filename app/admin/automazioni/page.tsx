import type { Metadata } from "next";
import { requireAdmin } from "@/lib/server/auth";
import { listAutomations } from "@/lib/server/automations";
import { AdminNav } from "@/components/admin/AdminNav";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { resetAutomationAction, saveAutomationAction, testAutomationAction } from "@/app/admin/crm-actions";
import { shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Email automatiche", robots: { index: false } };

const btn = "px-4 py-2 text-[0.8125rem] font-semibold transition-colors";

export default async function AutomationsPage({
  searchParams,
}: {
  searchParams: Promise<{ salvata?: string; ripristinata?: string; prova?: string; k?: string }>;
}) {
  const admin = await requireAdmin();
  const q = await searchParams;
  const autos = await listAutomations();

  return (
    <div className="px-4 pb-24 pt-28 sm:px-6 sm:pt-32">
      <AdminNav active="automazioni" />
      <h1 className="text-[1.9rem] font-semibold sm:text-[2.7rem]">Email automatiche</h1>
      <p className="mt-2 max-w-3xl text-[0.9375rem] text-tortora">
        Partono da sole, una volta al giorno al mattino, e ogni socio riceve ciascun messaggio una sola volta. Puoi accenderle o spegnerle
        e riscrivere oggetto e testo: i segnaposto tra graffe, come {"{nome}"} o {"{scadenza}"}, vengono sostituiti con i dati del socio.
        Le conferme di iscrizione, approvazione e pagamento restano sempre attive.
      </p>

      <div className="mt-10 space-y-6">
        {autos.map((a) => {
          const flash =
            (q.salvata === a.key && "Modifiche salvate.") ||
            (q.ripristinata === a.key && "Testo originale ripristinato.") ||
            (q.k === a.key && q.prova === "ok" && `Prova inviata a ${admin.email}.`) ||
            (q.k === a.key && q.prova === "errore" && "La prova non è partita: controlla il servizio d'invio.") ||
            null;
          return (
            <section key={a.key} id={a.key} className="scroll-mt-28 border border-linea">
              <form action={saveAutomationAction}>
                <input type="hidden" name="key" value={a.key} />
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-linea bg-nebbia px-5 py-4">
                  <div>
                    <h2 className="text-[1.15rem] font-semibold">{a.title}</h2>
                    <p className="mt-1 text-sm text-tortora">{a.when}</p>
                    <p className="mt-1 text-xs text-tortora">
                      Inviate finora: {a.sentTotal}
                      {a.lastSent ? ` · ultima il ${shortDate(a.lastSent.slice(0, 10))}` : ""}
                    </p>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" name="enabled" defaultChecked={a.enabled} className="h-4 w-4 accent-[#231f20]" />
                    Attiva
                  </label>
                </div>
                <div className="space-y-4 px-5 py-5">
                  {flash && (
                    <p className="bg-nebbia px-3 py-2 text-sm" role="status">
                      {flash}
                    </p>
                  )}
                  <div>
                    <label className="block text-[0.8125rem] font-semibold" htmlFor={`${a.key}-subject`}>
                      Oggetto
                    </label>
                    <input id={`${a.key}-subject`} name="subject" defaultValue={a.customSubject ?? a.subject} className="field mt-2 w-full" />
                  </div>
                  <div>
                    <label className="block text-[0.8125rem] font-semibold" htmlFor={`${a.key}-body`}>
                      Testo <span className="font-normal text-tortora">· segnaposto: {a.placeholders.join(" ")}</span>
                    </label>
                    <textarea id={`${a.key}-body`} name="body" defaultValue={a.customBody ?? a.body} rows={5} className="field mt-2 w-full font-serif leading-relaxed" />
                    <p className="mt-1 text-xs text-tortora">Pulsante in fondo: «{a.button.label}». Una riga vuota separa i paragrafi.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <SubmitButton className={`${btn} bg-carbone text-calce hover:bg-carbone/80`} pending="Salvataggio…">
                      Salva
                    </SubmitButton>
                    <SubmitButton formAction={testAutomationAction} className={`${btn} border border-carbone/40 hover:border-carbone`} pending="Invio prova…">
                      Invia una prova a me
                    </SubmitButton>
                    {(a.customSubject || a.customBody) && (
                      <SubmitButton formAction={resetAutomationAction} className="text-sm text-tortora underline underline-offset-4 hover:text-terracotta" pending="…">
                        Ripristina il testo originale
                      </SubmitButton>
                    )}
                  </div>
                </div>
              </form>
            </section>
          );
        })}
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/server/auth";
import { audienceCount, getCampaign, remainingToday, renderCampaign } from "@/lib/server/campaigns";
import { allInterests, allTags, audienceLabel, type Audience } from "@/lib/server/crm";
import { brandPhotos, events } from "@/data/itacaData";
import { AdminNav } from "@/components/admin/AdminNav";
import { SubmitButton } from "@/components/ui/SubmitButton";
import {
  continueQueueAction,
  deleteCampaignAction,
  duplicateCampaignAction,
  retryCampaignAction,
  saveCampaignAction,
  sendCampaignAction,
  testCampaignAction,
} from "@/app/admin/crm-actions";

export const metadata: Metadata = { title: "Lettera", robots: { index: false } };

const label = "block text-[0.8125rem] font-semibold";
const btn = "px-5 py-2.5 text-[0.8125rem] font-semibold transition-colors";

const imageOptions: [string, string][] = [
  ...events.filter((e) => !e.bozza).map((e) => [e.image, `Evento · ${e.title}`] as [string, string]),
  ...Object.entries(brandPhotos).map(([k, v]) => [v, `Foto · ${k}`] as [string, string]),
];

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ salvata?: string; prova?: string; inviata?: string; vuota?: string }>;
}) {
  const admin = await requireAdmin();
  const c = await getCampaign((await params).id);
  if (!c) notFound();
  const q = await searchParams;
  const draft = c.status === "draft";
  const [count, interests, tags, left] = await Promise.all([audienceCount(c), allInterests(), allTags(), remainingToday()]);
  const preview = renderCampaign(c, "#", "Simone").html;

  const notice =
    (q.salvata && "Bozza salvata.") ||
    (q.prova === "ok" && `Prova inviata a ${admin.email}.`) ||
    (q.prova === "errore" && "La prova non è partita: controlla che il servizio d'invio sia collegato.") ||
    (q.inviata && "Invio avviato. Le lettere partono a lotti: questa pagina mostra l'avanzamento.") ||
    (q.vuota && "Nessun destinatario con questi criteri, oppure mancano oggetto o testo.") ||
    null;

  return (
    <div className="px-4 pb-24 pt-28 sm:px-6 sm:pt-32">
      <AdminNav active="lettere" />
      <Link href="/admin/newsletter" className="text-[0.8125rem] font-semibold hover:underline hover:underline-offset-4">
        ← Tutte le lettere
      </Link>
      <h1 className="mt-4 text-[1.9rem] font-semibold sm:text-[2.4rem]">{c.subject || "Nuova lettera"}</h1>
      {notice && (
        <p className="mt-4 bg-nebbia px-4 py-3 text-[0.9375rem]" role="status">
          {notice}
        </p>
      )}

      {!draft && (
        <div className="mt-6 flex flex-wrap items-center gap-4 border border-linea px-5 py-4 text-[0.9375rem]">
          <p>
            {c.status === "sent" ? "Inviata" : "In invio"}: <strong>{c.sent}</strong> di {c.total}
            {c.failed > 0 && <span className="text-terracotta"> · {c.failed} non consegnate</span>}
            {c.status === "sending" && <span className="text-tortora"> · oggi ancora {left} invii disponibili</span>}
          </p>
          <div className="ml-auto flex flex-wrap gap-2">
            {c.status === "sending" && left > 0 && (
              <form action={continueQueueAction}>
                <input type="hidden" name="id" value={c.id} />
                <SubmitButton className={`${btn} border border-carbone hover:bg-carbone hover:text-calce`} pending="Invio…">
                  Continua l&apos;invio
                </SubmitButton>
              </form>
            )}
            {c.failed > 0 && (
              <form action={retryCampaignAction}>
                <input type="hidden" name="id" value={c.id} />
                <SubmitButton className={`${btn} border border-carbone hover:bg-carbone hover:text-calce`} pending="…">
                  Riprova le non consegnate
                </SubmitButton>
              </form>
            )}
            <form action={duplicateCampaignAction}>
              <input type="hidden" name="id" value={c.id} />
              <SubmitButton className={`${btn} border border-carbone/40 hover:border-carbone`} pending="…">
                Duplica come nuova bozza
              </SubmitButton>
            </form>
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-12 xl:grid-cols-[1fr_620px]">
        <form className="space-y-6">
          <input type="hidden" name="id" value={c.id} />
          <fieldset disabled={!draft} className="space-y-6">
            <div>
              <label className={label} htmlFor="subject">
                Oggetto
              </label>
              <input id="subject" name="subject" defaultValue={c.subject} required maxLength={200} placeholder="Itaca House, domenica 20 dicembre" className="field mt-2 w-full" />
            </div>
            <div>
              <label className={label} htmlFor="preheader">
                Anteprima <span className="font-normal text-tortora">(la riga grigia che si vede accanto all&apos;oggetto nella casella)</span>
              </label>
              <input id="preheader" name="preheader" defaultValue={c.preheader} maxLength={200} className="field mt-2 w-full" />
            </div>
            <div>
              <label className={label} htmlFor="image">
                Immagine in apertura
              </label>
              <select id="image" name="image" defaultValue={c.image ?? ""} className="field mt-2 w-full">
                <option value="">Nessuna immagine</option>
                {imageOptions.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="body">
                Testo
              </label>
              <p className="mt-1 text-xs text-tortora">
                Una riga vuota separa i paragrafi. «## » all&apos;inizio di una riga fa un titoletto, «- » un elenco, **parole** in grassetto,
                [testo](https://…) un link. Il saluto «Ciao Nome,» viene aggiunto da solo.
              </p>
              <textarea id="body" name="body" defaultValue={c.body} rows={16} className="field mt-2 w-full font-serif text-[1rem] leading-relaxed" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="cta_label">
                  Pulsante · testo
                </label>
                <input id="cta_label" name="cta_label" defaultValue={c.cta_label ?? ""} placeholder="Scopri l'evento" className="field mt-2 w-full" />
              </div>
              <div>
                <label className={label} htmlFor="cta_url">
                  Pulsante · link
                </label>
                <input id="cta_url" name="cta_url" defaultValue={c.cta_url ?? ""} placeholder="/eventi/itaca-house" className="field mt-2 w-full" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className={label} htmlFor="audience">
                  Destinatari
                </label>
                <select id="audience" name="audience" defaultValue={c.audience} className="field mt-2 w-full">
                  {Object.entries(audienceLabel).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={label} htmlFor="interest">
                  Solo con interesse
                </label>
                <select id="interest" name="interest" defaultValue={c.interest ?? ""} className="field mt-2 w-full">
                  <option value="">Qualsiasi</option>
                  {interests.map((i) => (
                    <option key={i}>{i}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={label} htmlFor="tag">
                  Solo con etichetta
                </label>
                <select id="tag" name="tag" defaultValue={c.tag ?? ""} className="field mt-2 w-full">
                  <option value="">Qualsiasi</option>
                  {tags.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
              <p className="self-end pb-3 text-sm">
                <strong>{count}</strong> {count === 1 ? "destinatario" : "destinatari"}
                <span className="text-tortora"> (aggiorna salvando)</span>
              </p>
            </div>
          </fieldset>

          {draft && (
            <div className="flex flex-wrap items-center gap-3 border-t border-linea pt-6">
              <SubmitButton formAction={saveCampaignAction} className={`${btn} border border-carbone hover:bg-carbone hover:text-calce`} pending="Salvataggio…">
                Salva bozza
              </SubmitButton>
              <SubmitButton formAction={testCampaignAction} className={`${btn} border border-carbone/40 hover:border-carbone`} pending="Invio prova…">
                Invia una prova a me
              </SubmitButton>
              <details className="relative">
                <summary className={`${btn} cursor-pointer list-none bg-carbone text-calce hover:bg-carbone/80`}>Invia a {count} destinatari</summary>
                <div className="mt-2 max-w-sm border border-carbone bg-calce p-4 text-sm">
                  <p>
                    La lettera parte verso <strong>{count}</strong> contatti con consenso. Dopo l&apos;invio non si può più modificare.
                    {count > left && ` Oggi ne partono ${left}, le altre nei giorni successivi in automatico.`}
                  </p>
                  <SubmitButton formAction={sendCampaignAction} className={`${btn} mt-3 bg-terracotta text-calce hover:bg-terracotta/85`} pending="Avvio dell'invio…">
                    Conferma l&apos;invio
                  </SubmitButton>
                </div>
              </details>
              <SubmitButton formAction={deleteCampaignAction} className="ml-auto text-sm text-tortora underline underline-offset-4 hover:text-terracotta" pending="…">
                Elimina bozza
              </SubmitButton>
            </div>
          )}
        </form>

        <div>
          <p className="eyebrow">Anteprima</p>
          <iframe title="Anteprima della lettera" srcDoc={preview} className="mt-4 h-[900px] w-full border border-linea bg-calce" />
          <p className="mt-2 text-xs text-tortora">L&apos;anteprima si aggiorna salvando la bozza.</p>
        </div>
      </div>
    </div>
  );
}

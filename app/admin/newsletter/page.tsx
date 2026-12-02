import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { listCampaigns, remainingToday } from "@/lib/server/campaigns";
import { audienceLabel, type Audience } from "@/lib/server/crm";
import { mailProvider } from "@/lib/server/mail";
import { AdminNav } from "@/components/admin/AdminNav";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { newCampaignAction } from "@/app/admin/crm-actions";
import { shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Newsletter", robots: { index: false } };

const statusLabel = { draft: "Bozza", sending: "In invio", sent: "Inviata" } as const;

export default async function NewsletterPage() {
  await requireAdmin();
  const [campaigns, left] = await Promise.all([listCampaigns(), remainingToday()]);
  const provider = mailProvider("bulk");

  return (
    <div className="px-4 pb-24 pt-28 sm:px-6 sm:pt-32">
      <AdminNav active="lettere" />
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-[1.9rem] font-semibold sm:text-[2.7rem]">Newsletter</h1>
          <p className="mt-2 max-w-2xl text-[0.9375rem] text-tortora">
            Le Lettere da Itaca partono solo verso chi ha dato il consenso, ciascuna con il proprio link di disiscrizione.
            {provider === "resend"
              ? ` Invio con Resend: oggi puoi ancora spedirne ${left}; le altre partono in automatico nei giorni successivi.`
              : provider === "smtp"
                ? " Invio dalla casella del sito, a piccoli lotti: per liste più ampie conviene collegare Resend."
                : " Il servizio d'invio non è ancora collegato: le lettere restano in coda finché non lo è."}
          </p>
        </div>
        <form action={newCampaignAction}>
          <SubmitButton className="bg-carbone px-5 py-2.5 text-[0.8125rem] font-semibold text-calce hover:bg-carbone/80" pending="Creazione…">
            Nuova lettera
          </SubmitButton>
        </form>
      </div>

      <div className="mt-10 overflow-x-auto border-t border-carbone">
        <table className="w-full min-w-[760px] text-left text-[0.875rem]">
          <thead className="text-tortora">
            <tr className="border-b border-linea">
              <th className="py-3 pr-4 font-medium">Oggetto</th>
              <th className="py-3 pr-4 font-medium">Destinatari</th>
              <th className="py-3 pr-4 font-medium">Stato</th>
              <th className="py-3 pr-4 font-medium">Inviate</th>
              <th className="py-3 font-medium">Data</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-tortora">
                  Nessuna lettera ancora. Inizia con «Nuova lettera».
                </td>
              </tr>
            )}
            {campaigns.map((c) => (
              <tr key={c.id} className="border-b border-linea">
                <td className="py-3 pr-4">
                  <Link href={`/admin/newsletter/${c.id}`} className="font-medium hover:text-terracotta">
                    {c.subject || <span className="italic text-tortora">Senza oggetto</span>}
                  </Link>
                </td>
                <td className="py-3 pr-4 text-tortora">
                  {audienceLabel[c.audience as Audience] ?? c.audience}
                  {c.interest ? ` · ${c.interest}` : ""}
                  {c.tag ? ` · ${c.tag}` : ""}
                </td>
                <td className="py-3 pr-4">{statusLabel[c.status]}</td>
                <td className="py-3 pr-4">
                  {c.status === "draft" ? "—" : `${c.sent} di ${c.total}`}
                  {c.failed > 0 && <span className="text-terracotta"> · {c.failed} non consegnate</span>}
                </td>
                <td className="py-3 text-tortora">{shortDate((c.finished_at ?? c.started_at ?? c.created_at).slice(0, 10))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

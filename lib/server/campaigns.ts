import { randomUUID } from "node:crypto";
import { one, sql } from "./db";
import { siteUrl } from "./config";
import { esc, layout } from "./emails";
import { sendBulk, sendMail, type Mail } from "./mail";
import { resolveAudience, unsubscribeToken } from "./crm";

/**
 * Lettere da Itaca: bozze, anteprima, invio di prova e invio a lotti.
 * Ogni destinatario riceve la propria copia con il link di disiscrizione personale
 * e le intestazioni List-Unsubscribe richieste da Gmail e Yahoo.
 */

export type Campaign = {
  id: string;
  subject: string;
  preheader: string;
  body: string;
  image: string | null;
  cta_label: string | null;
  cta_url: string | null;
  audience: string;
  interest: string | null;
  tag: string | null;
  status: "draft" | "sending" | "sent";
  total: number;
  sent: number;
  failed: number;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
};

const COLS = `id, subject, preheader, body, image, cta_label, cta_url, audience, interest, tag, status, total, sent, failed,
  created_at::text AS created_at, started_at::text AS started_at, finished_at::text AS finished_at`;

export async function listCampaigns() {
  return sql<Campaign>(`SELECT ${COLS} FROM campaigns ORDER BY created_at DESC`);
}

export async function getCampaign(id: string) {
  return one<Campaign>(`SELECT ${COLS} FROM campaigns WHERE id = $1`, [id]);
}

export async function createCampaign(createdBy: string) {
  const id = randomUUID();
  await sql(`INSERT INTO campaigns (id, created_by) VALUES ($1, $2)`, [id, createdBy]);
  return id;
}

export async function updateCampaign(
  id: string,
  v: Pick<Campaign, "subject" | "preheader" | "body" | "image" | "cta_label" | "cta_url" | "audience" | "interest" | "tag">,
) {
  await sql(
    `UPDATE campaigns SET subject=$2, preheader=$3, body=$4, image=$5, cta_label=$6, cta_url=$7, audience=$8, interest=$9, tag=$10, updated_at=now()
     WHERE id = $1 AND status = 'draft'`,
    [id, v.subject, v.preheader, v.body, v.image, v.cta_label, v.cta_url, v.audience, v.interest, v.tag],
  );
}

export async function deleteCampaign(id: string) {
  await sql(`DELETE FROM campaigns WHERE id = $1 AND status = 'draft'`, [id]);
}

export async function duplicateCampaign(id: string, createdBy: string) {
  const c = await getCampaign(id);
  if (!c) return null;
  const nid = randomUUID();
  await sql(
    `INSERT INTO campaigns (id, subject, preheader, body, image, cta_label, cta_url, audience, interest, tag, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [nid, c.subject, c.preheader, c.body, c.image, c.cta_label, c.cta_url, c.audience, c.interest, c.tag, createdBy],
  );
  return nid;
}

/* --------------------------------- Impaginazione -------------------------------- */

/** Testo semplice → HTML: paragrafi, «## titolo», elenchi con «- », **grassetto** e [link](https://…). */
export function renderBody(src: string): string {
  const inline = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (_m, t, u) => {
        const href = u.startsWith("/") ? `${siteUrl()}${u}` : u;
        return `<a href="${href}" style="color:#b5613a">${t}</a>`;
      });
  return src
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      if (block.startsWith("## ")) return `<h2 style="font-weight:400;font-size:22px;line-height:1.2;margin:28px 0 12px">${inline(block.slice(3))}</h2>`;
      const lines = block.split("\n");
      if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
        return `<ul style="font-size:16px;line-height:1.5;margin:0 0 14px;padding-left:20px">${lines
          .map((l) => `<li>${inline(l.replace(/^\s*[-•]\s+/, ""))}</li>`)
          .join("")}</ul>`;
      }
      return `<p style="font-size:16px;line-height:1.5;margin:0 0 14px">${lines.map(inline).join("<br />")}</p>`;
    })
    .join("");
}

function bodyText(src: string) {
  return src.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)").replace(/^## /gm, "");
}

const absolute = (u: string | null) => (u ? (u.startsWith("/") ? `${siteUrl()}${u}` : u) : null);

export function renderCampaign(c: Pick<Campaign, "subject" | "preheader" | "body" | "image" | "cta_label" | "cta_url">, unsubscribeUrl: string, name?: string | null) {
  const greeting = name ? `Ciao ${name.split(" ")[0]},\n\n` : "";
  const body = greeting + c.body;
  const action = c.cta_label && c.cta_url ? { label: c.cta_label, href: absolute(c.cta_url)! } : undefined;
  const footerHtml = `Ricevi questa lettera perché hai dato il consenso alle comunicazioni di Itaca Society. <a href="${esc(unsubscribeUrl)}" style="color:#5d5755">Non voglio più ricevere queste email</a>.`;
  const html = layout(c.subject || "Lettere da Itaca", [], action, undefined, {
    bodyHtml: renderBody(body),
    preheader: c.preheader || undefined,
    image: absolute(c.image) ?? undefined,
    footerHtml,
  });
  const text = [c.subject, "", bodyText(body), ...(action ? ["", `${action.label}: ${action.href}`] : []), "", `Disiscrizione: ${unsubscribeUrl}`].join("\n");
  return { html, text };
}

async function personalMail(c: Campaign, email: string, name: string | null): Promise<Mail & { to: string }> {
  const token = await unsubscribeToken(email);
  const url = `${siteUrl()}/newsletter/disiscrizione?t=${encodeURIComponent(token)}`;
  const oneClick = `${siteUrl()}/api/newsletter/disiscrizione?t=${encodeURIComponent(token)}`;
  return {
    to: email,
    subject: c.subject,
    replyTo: "info@itacasociety.com",
    ...renderCampaign(c, url, name),
    headers: { "List-Unsubscribe": `<${oneClick}>, <mailto:info@itacasociety.com?subject=Disiscrizione>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    log: { kind: "newsletter", ref: c.id },
  };
}

/* ------------------------------------ Invio ------------------------------------ */

export async function audienceCount(c: Pick<Campaign, "audience" | "interest" | "tag">) {
  return (await resolveAudience(c)).length;
}

export async function sendTest(c: Campaign, to: string) {
  const m = await personalMail(c, to, null);
  return sendMail({ ...m, subject: `[Prova] ${c.subject}`, log: undefined, headers: undefined }, "bulk");
}

/** Fissa l'elenco dei destinatari e mette la lettera in coda. */
export async function startCampaign(id: string): Promise<number> {
  const c = await getCampaign(id);
  if (!c || c.status !== "draft" || !c.subject.trim() || !c.body.trim()) return 0;
  const people = await resolveAudience(c);
  for (const p of people) {
    await sql(`INSERT INTO campaign_recipients (campaign_id, email, name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [id, p.email, p.name || null]);
  }
  await sql(`UPDATE campaigns SET status = 'sending', total = $2, started_at = now() WHERE id = $1`, [id, people.length]);
  return people.length;
}

/** Quante lettere si possono ancora inviare oggi (piano gratuito di Resend: 100 al giorno). */
export async function remainingToday() {
  const limit = Math.max(1, Number(process.env.MAIL_DAILY_LIMIT ?? 100));
  const r = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM campaign_recipients WHERE status = 'sent' AND sent_at >= date_trunc('day', now() AT TIME ZONE 'Europe/Rome') AT TIME ZONE 'Europe/Rome'`,
  );
  return Math.max(0, limit - (r?.n ?? 0));
}

/** Invia i destinatari in attesa, entro il limite giornaliero. Restituisce quante email sono partite. */
export async function processQueue(maxBatch = 300): Promise<{ sent: number; failed: number; waiting: number }> {
  let budget = Math.min(maxBatch, await remainingToday());
  let sent = 0;
  let failed = 0;
  const sending = await sql<Campaign>(`SELECT ${COLS} FROM campaigns WHERE status = 'sending' ORDER BY started_at`);
  for (const c of sending) {
    if (budget <= 0) break;
    const pending = await sql<{ email: string; name: string | null }>(
      `SELECT email, name FROM campaign_recipients WHERE campaign_id = $1 AND status = 'pending' ORDER BY email LIMIT $2`,
      [c.id, budget],
    );
    if (pending.length > 0) {
      const mails = [];
      for (const p of pending) mails.push(await personalMail(c, p.email, p.name));
      const results = await sendBulk(mails);
      for (let i = 0; i < pending.length; i++) {
        const r = results[i];
        await sql(`UPDATE campaign_recipients SET status = $3, error = $4, sent_at = now() WHERE campaign_id = $1 AND email = $2`, [
          c.id,
          pending[i].email,
          r.ok ? "sent" : "failed",
          r.error ?? null,
        ]);
        if (r.ok) sent++;
        else failed++;
      }
      budget -= pending.length;
    }
    await sql(
      `UPDATE campaigns SET
         sent = (SELECT count(*)::int FROM campaign_recipients WHERE campaign_id = $1 AND status = 'sent'),
         failed = (SELECT count(*)::int FROM campaign_recipients WHERE campaign_id = $1 AND status = 'failed'),
         status = CASE WHEN EXISTS (SELECT 1 FROM campaign_recipients WHERE campaign_id = $1 AND status = 'pending') THEN 'sending' ELSE 'sent' END,
         finished_at = CASE WHEN EXISTS (SELECT 1 FROM campaign_recipients WHERE campaign_id = $1 AND status = 'pending') THEN NULL ELSE now() END
       WHERE id = $1`,
      [c.id],
    );
  }
  const w = await one<{ n: number }>(`SELECT count(*)::int AS n FROM campaign_recipients WHERE status = 'pending'`);
  return { sent, failed, waiting: w?.n ?? 0 };
}

/** Rimette in coda i destinatari non raggiunti di una lettera (per esempio dopo un errore del servizio). */
export async function retryFailed(id: string) {
  await sql(`UPDATE campaign_recipients SET status = 'pending', error = NULL WHERE campaign_id = $1 AND status = 'failed'`, [id]);
  await sql(`UPDATE campaigns SET status = 'sending', finished_at = NULL WHERE id = $1 AND EXISTS (SELECT 1 FROM campaign_recipients WHERE campaign_id = $1 AND status = 'pending')`, [id]);
}

import { randomUUID } from "node:crypto";
import { adminEmails } from "./config";

/**
 * Invio delle email. Due canali:
 * - «transazionale» (conferme, approvazioni, reset password, automazioni ai singoli soci):
 *   usa la casella SMTP (soci@ su Serverplan) se configurata, altrimenti Resend;
 * - «massivo» (newsletter): usa Resend se c'è RESEND_API_KEY, altrimenti SMTP a piccoli lotti.
 * Senza configurazione le email non partono e il sito funziona come prima.
 */
export type Mail = {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  from?: string;
  headers?: Record<string, string>;
  /** Registra l'invio nella cronologia del contatto (CRM). */
  log?: { kind: string; ref?: string };
};

export type Channel = "transactional" | "bulk";

export function mailFrom(): string {
  return process.env.MAIL_FROM || "Itaca Society <soci@itacasociety.com>";
}

/** Mittente delle Lettere da Itaca: un indirizzo del dominio verificato su Resend. */
export function newsletterFrom(): string {
  return process.env.NEWSLETTER_FROM || "Itaca Society <lettere@itacasociety.com>";
}

/** Chi riceve gli avvisi per la segreteria: NOTIFY_EMAILS, oppure gli indirizzi amministratori. */
export function notifyEmails(): string[] {
  const list = (process.env.NOTIFY_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  return list.length > 0 ? list : adminEmails();
}

/** Indirizzo dell'API di Resend (sovrascrivibile solo per le prove in locale). */
const resendApi = () => process.env.RESEND_API_URL || "https://api.resend.com";

const hasResend = () => Boolean(process.env.RESEND_API_KEY);
const hasSmtp = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);

export function mailProvider(channel: Channel = "transactional"): "resend" | "smtp" | null {
  if (channel === "bulk") return hasResend() ? "resend" : hasSmtp() ? "smtp" : null;
  return hasSmtp() ? "smtp" : hasResend() ? "resend" : null;
}

async function logSent(mail: Mail, to: string[], ok: boolean) {
  if (!mail.log) return;
  try {
    const { sql } = await import("./db");
    for (const email of to) {
      await sql(`INSERT INTO email_log (id, email, kind, subject, ref, ok) VALUES ($1,$2,$3,$4,$5,$6)`, [
        randomUUID(),
        email.toLowerCase(),
        mail.log.kind,
        mail.subject,
        mail.log.ref ?? null,
        ok,
      ]);
    }
  } catch (err) {
    console.error("[cronologia email]", err);
  }
}

let smtpTransport: import("nodemailer").Transporter | null = null;
async function smtp() {
  if (!smtpTransport) {
    const nodemailer = await import("nodemailer");
    const port = Number(process.env.SMTP_PORT ?? 465);
    smtpTransport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    });
  }
  return smtpTransport;
}

function resendPayload(mail: Mail, to: string[], from: string) {
  return { from, to, subject: mail.subject, text: mail.text, html: mail.html, reply_to: mail.replyTo, headers: mail.headers };
}

export async function sendMail(mail: Mail, channel: Channel = "transactional"): Promise<boolean> {
  const to = Array.isArray(mail.to) ? mail.to : [mail.to];
  if (to.length === 0) return false;
  const provider = mailProvider(channel);
  if (!provider) {
    console.info(`[email non inviata: servizio non configurato] ${mail.subject} → ${to.length} destinatari`);
    return false;
  }
  const from = mail.from ?? (channel === "bulk" && provider === "resend" ? newsletterFrom() : mailFrom());
  try {
    if (provider === "resend") {
      const res = await fetch(`${resendApi()}/emails`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(resendPayload(mail, to, from)),
      });
      if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
    } else {
      await (await smtp()).sendMail({ from, to, subject: mail.subject, text: mail.text, html: mail.html, replyTo: mail.replyTo, headers: mail.headers });
    }
    await logSent(mail, to, true);
    return true;
  } catch (err) {
    // Un'email non partita non deve mai bloccare iscrizioni, approvazioni o pagamenti
    console.error("[email non inviata]", mail.subject, err);
    await logSent(mail, to, false);
    return false;
  }
}

/**
 * Invio massivo: ogni email ha un solo destinatario (con il proprio link di disiscrizione).
 * Con Resend parte a blocchi di 100 con una sola richiesta; con SMTP una alla volta.
 * Restituisce l'esito per ciascun destinatario, nello stesso ordine.
 */
export async function sendBulk(mails: (Mail & { to: string })[]): Promise<{ ok: boolean; error?: string }[]> {
  const provider = mailProvider("bulk");
  if (!provider) return mails.map(() => ({ ok: false, error: "Servizio email non configurato" }));
  if (provider === "smtp") {
    const out: { ok: boolean; error?: string }[] = [];
    for (const m of mails) out.push({ ok: await sendMail(m, "bulk") });
    return out;
  }
  const out: { ok: boolean; error?: string }[] = [];
  for (let i = 0; i < mails.length; i += 100) {
    const chunk = mails.slice(i, i + 100);
    try {
      const res = await fetch(`${resendApi()}/emails/batch`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(chunk.map((m) => resendPayload(m, [m.to], m.from ?? newsletterFrom()))),
      });
      if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
      for (const m of chunk) {
        await logSent(m, [m.to], true);
        out.push({ ok: true });
      }
    } catch (err) {
      console.error("[invio massivo non riuscito]", err);
      for (const m of chunk) {
        await logSent(m, [m.to], false);
        out.push({ ok: false, error: String(err).slice(0, 200) });
      }
    }
    // Resend accetta due richieste al secondo
    if (i + 100 < mails.length) await new Promise((r) => setTimeout(r, 600));
  }
  return out;
}

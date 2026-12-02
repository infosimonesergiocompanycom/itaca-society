import { randomBytes, randomUUID } from "node:crypto";
import { one, sql } from "./db";
import { standing, todayIso, type Standing } from "./members";
import { CONSENT_VERSION } from "@/lib/consents";

/**
 * CRM: un'unica rubrica che riunisce i soci (con quote, presenze e consensi)
 * e gli iscritti alle Lettere da Itaca che non sono soci. La chiave è l'email.
 */

export type ContactKind = Standing | "newsletter";

export type Contact = {
  email: string;
  memberId: string | null;
  name: string;
  kind: ContactKind;
  city: string | null;
  phone: string | null;
  interests: string[];
  /** Può ricevere le Lettere da Itaca: consenso del socio o iscrizione attiva dal sito. */
  newsletter: boolean;
  checkins: number;
  lastCheckin: string | null;
  paidUntil: string | null;
  cardNumber: string | null;
  tags: string[];
  since: string;
};

type Row = {
  email: string;
  member_id: string | null;
  first_name: string | null;
  last_name: string | null;
  status: string | null;
  paid_until: string | null;
  card_number: string | null;
  city: string | null;
  phone: string | null;
  interests: string | null;
  marketing_consent: boolean | null;
  sub_active: boolean | null;
  checkins: number;
  last_checkin: string | null;
  tags: string | null;
  since: string;
};

const BASE = `
  SELECT coalesce(m.email, s.email) AS email,
         m.id AS member_id, m.first_name, m.last_name, m.status, m.paid_until::text AS paid_until, m.card_number,
         m.city, m.phone, m.interests, m.marketing_consent,
         (s.email IS NOT NULL AND s.unsubscribed_at IS NULL) AS sub_active,
         (SELECT count(*)::int FROM checkins c WHERE c.member_id = m.id) AS checkins,
         (SELECT max(created_at)::text FROM checkins c WHERE c.member_id = m.id) AS last_checkin,
         (SELECT string_agg(t.tag, ',' ORDER BY t.tag) FROM crm_tags t WHERE t.email = coalesce(m.email, s.email)) AS tags,
         least(m.created_at, s.created_at)::text AS since
  FROM members m
  FULL OUTER JOIN newsletter_subscribers s ON s.email = m.email`;

function toContact(r: Row): Contact {
  const isMember = Boolean(r.member_id);
  return {
    email: r.email,
    memberId: r.member_id,
    name: isMember ? `${r.first_name} ${r.last_name}` : "",
    kind: isMember ? standing({ status: r.status as never, paid_until: r.paid_until }) : "newsletter",
    city: r.city,
    phone: r.phone,
    interests: r.interests ? r.interests.split(",").map((s) => s.trim()).filter(Boolean) : [],
    newsletter: Boolean(r.marketing_consent) || Boolean(r.sub_active),
    checkins: r.checkins ?? 0,
    lastCheckin: r.last_checkin,
    paidUntil: r.paid_until,
    cardNumber: r.card_number,
    tags: r.tags ? r.tags.split(",") : [],
    since: r.since,
  };
}

export type ContactFilters = { q?: string; tipo?: string; consenso?: string; interesse?: string; tag?: string };

export const kindLabel: Record<ContactKind, string> = {
  active: "Socio attivo",
  awaiting_payment: "Quota da versare",
  pending: "Domanda in attesa",
  expired: "Tessera scaduta",
  rejected: "Non accolto",
  suspended: "Sospeso",
  newsletter: "Solo newsletter",
};

export async function listContacts(f: ContactFilters = {}): Promise<Contact[]> {
  const rows = await sql<Row>(`${BASE} ORDER BY since DESC`);
  const q = f.q?.trim().toLowerCase();
  return rows.map(toContact).filter((c) => {
    if (q && !`${c.name} ${c.email} ${c.city ?? ""} ${c.cardNumber ?? ""}`.toLowerCase().includes(q)) return false;
    if (f.tipo === "soci" && !c.memberId) return false;
    if (f.tipo && f.tipo !== "soci" && f.tipo !== "tutti" && c.kind !== f.tipo) return false;
    if (f.consenso === "si" && !c.newsletter) return false;
    if (f.consenso === "no" && c.newsletter) return false;
    if (f.interesse && !c.interests.includes(f.interesse)) return false;
    if (f.tag && !c.tags.includes(f.tag)) return false;
    return true;
  });
}

export async function findContact(email: string): Promise<Contact | null> {
  const r = await one<Row>(`${BASE} WHERE coalesce(m.email, s.email) = $1`, [email.toLowerCase()]);
  return r ? toContact(r) : null;
}

export async function allTags(): Promise<string[]> {
  const rows = await sql<{ tag: string }>(`SELECT DISTINCT tag FROM crm_tags ORDER BY tag`);
  return rows.map((r) => r.tag);
}

export async function allInterests(): Promise<string[]> {
  const rows = await sql<{ interests: string }>(`SELECT interests FROM members WHERE interests IS NOT NULL AND interests <> ''`);
  return [...new Set(rows.flatMap((r) => r.interests.split(",").map((s) => s.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, "it"));
}

/* ---------------------------------- Compleanni --------------------------------- */

export type Birthday = { email: string; name: string; date: string; inDays: number; age: number; kind: Standing; noGreetings: boolean };

/** Soci ammessi che compiono gli anni nei prossimi giorni, dal più vicino. */
export async function upcomingBirthdays(days = 14): Promise<Birthday[]> {
  const rows = await sql<{ email: string; first_name: string; last_name: string; birth_date: string; status: string; paid_until: string | null; no_greet: boolean }>(
    `SELECT m.email, m.first_name, m.last_name, m.birth_date::text AS birth_date, m.status, m.paid_until::text AS paid_until,
            EXISTS (SELECT 1 FROM crm_tags t WHERE t.email = m.email AND lower(t.tag) = 'no auguri') AS no_greet
     FROM members m WHERE m.status = 'approved'`,
  );
  const today = todayIso();
  const t0 = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const out: Birthday[] = [];
  for (const r of rows) {
    const [by, bm, bd] = r.birth_date.split("-").map(Number);
    let y = +today.slice(0, 4);
    const next = (yy: number) => {
      const leap = (yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0;
      return Date.UTC(yy, bm - 1, bm === 2 && bd === 29 && !leap ? 28 : bd);
    };
    let t = next(y);
    if (t < t0) t = next(++y);
    const inDays = Math.round((t - t0) / 86400000);
    if (inDays > days) continue;
    out.push({
      email: r.email,
      name: `${r.first_name} ${r.last_name}`,
      date: new Date(t).toISOString().slice(0, 10),
      inDays,
      age: y - by,
      kind: standing({ status: r.status as never, paid_until: r.paid_until }),
      noGreetings: r.no_greet,
    });
  }
  return out.sort((a, b) => a.inDays - b.inDays || a.name.localeCompare(b.name, "it"));
}

/* ---------------------------------- Tag e note --------------------------------- */

export function normalizeTag(t: string) {
  return t.trim().replace(/\s+/g, " ").slice(0, 40);
}

export async function addTag(email: string, tag: string) {
  const t = normalizeTag(tag);
  if (!t) return;
  await sql(`INSERT INTO crm_tags (email, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [email.toLowerCase(), t]);
}

export async function removeTag(email: string, tag: string) {
  await sql(`DELETE FROM crm_tags WHERE email = $1 AND tag = $2`, [email.toLowerCase(), tag]);
}

export async function addNote(email: string, body: string, author: string) {
  const text = body.trim().slice(0, 4000);
  if (!text) return;
  await sql(`INSERT INTO crm_notes (id, email, body, author) VALUES ($1,$2,$3,$4)`, [randomUUID(), email.toLowerCase(), text, author]);
}

export async function deleteNote(id: string) {
  await sql(`DELETE FROM crm_notes WHERE id = $1`, [id]);
}

export async function notesFor(email: string) {
  return sql<{ id: string; body: string; author: string | null; created_at: string }>(
    `SELECT id, body, author, created_at::text AS created_at FROM crm_notes WHERE email = $1 ORDER BY created_at DESC`,
    [email.toLowerCase()],
  );
}

export async function emailHistory(email: string, limit = 40) {
  return sql<{ kind: string; subject: string; ok: boolean; created_at: string }>(
    `SELECT kind, subject, ok, created_at::text AS created_at FROM email_log WHERE email = $1 ORDER BY created_at DESC LIMIT $2`,
    [email.toLowerCase(), limit],
  );
}

/* ------------------------------ Disiscrizione unica ----------------------------- */

/** Token di disiscrizione per un indirizzo: quello dell'iscrizione dal sito oppure uno dedicato (per i soci). */
export async function unsubscribeToken(email: string): Promise<string> {
  const e = email.toLowerCase();
  const sub = await one<{ token: string }>(`SELECT token FROM newsletter_subscribers WHERE email = $1`, [e]);
  if (sub) return sub.token;
  const row = await one<{ token: string }>(
    `INSERT INTO unsubscribe_tokens (email, token) VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING token`,
    [e, randomBytes(24).toString("base64url")],
  );
  return row!.token;
}

export async function emailForToken(token: string): Promise<{ email: string; unsubscribed: boolean } | null> {
  const sub = await one<{ email: string; unsubscribed_at: string | null }>(
    `SELECT email, unsubscribed_at::text AS unsubscribed_at FROM newsletter_subscribers WHERE token = $1`,
    [token],
  );
  const email = sub?.email ?? (await one<{ email: string }>(`SELECT email FROM unsubscribe_tokens WHERE token = $1`, [token]))?.email;
  if (!email) return null;
  const c = await findContact(email);
  return { email, unsubscribed: !c?.newsletter };
}

/**
 * Disiscrive un indirizzo da tutte le Lettere: chiude l'iscrizione dal sito e,
 * se è un socio, revoca il consenso alle comunicazioni promozionali (con traccia nel registro).
 */
export async function unsubscribeEverywhere(token: string): Promise<boolean> {
  const found = await emailForToken(token);
  if (!found) return false;
  const email = found.email;
  await sql(`UPDATE newsletter_subscribers SET unsubscribed_at = COALESCE(unsubscribed_at, now()) WHERE email = $1`, [email]);
  const m = await one<{ id: string; marketing_consent: boolean }>(`SELECT id, marketing_consent FROM members WHERE email = $1`, [email]);
  if (m?.marketing_consent) {
    await sql(`UPDATE members SET marketing_consent = false, marketing_consent_at = NULL WHERE id = $1`, [m.id]);
    await sql(`INSERT INTO consent_log (id, member_id, kind, granted, version, source) VALUES ($1,$2,'marketing',false,$3,'disiscrizione')`, [
      randomUUID(),
      m.id,
      CONSENT_VERSION,
    ]);
  }
  return true;
}

/* ---------------------------------- Pubblico ---------------------------------- */

export type Audience = "consenso" | "soci" | "soci_attivi" | "solo_newsletter";

export const audienceLabel: Record<Audience, string> = {
  consenso: "Tutti i contatti con consenso",
  soci: "Soci con consenso (esclusi non accolti e sospesi)",
  soci_attivi: "Soci con tessera attiva e consenso",
  solo_newsletter: "Iscritti alla newsletter che non sono soci",
};

/** Destinatari di una lettera: sempre e solo chi ha dato il consenso, senza doppioni. */
export async function resolveAudience(a: { audience: string; interest?: string | null; tag?: string | null }) {
  const all = await listContacts({ consenso: "si", interesse: a.interest || undefined, tag: a.tag || undefined });
  return all.filter((c) => {
    if (a.audience === "soci") return Boolean(c.memberId) && c.kind !== "rejected" && c.kind !== "suspended";
    if (a.audience === "soci_attivi") return c.kind === "active";
    if (a.audience === "solo_newsletter") return !c.memberId;
    return c.kind !== "rejected" && c.kind !== "suspended";
  });
}

export { todayIso };

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { NEWSLETTER_CONSENT_VERSION } from "@/lib/consents";
import { authSecret } from "./config";
import { one, sql } from "./db";
import { subscribe } from "./newsletter";

/**
 * Richieste di iscrizione alle «Lettere da Itaca» in attesa di conferma.
 * Restano separate dagli iscritti: un indirizzo entra in rubrica solo quando
 * il titolare conferma dal link ricevuto. Le richieste si cancellano dopo sette giorni.
 */

const TTL = "7 days";

/** Email di conferma al massimo: per indirizzo al giorno, per connessione all'ora, in totale all'ora. */
const MAX_PER_EMAIL_DAY = 2;
const MAX_PER_IP_HOUR = 5;
const MAX_TOTAL_HOUR = 30;

const TICKET_MIN_MS = 2_000;
const TICKET_MAX_MS = 24 * 60 * 60 * 1000;

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const sign = (purpose: string, value: string) => createHmac("sha256", authSecret()).update(`${purpose}:${value}`).digest("base64url");

/* ------------------------------ Tempo di compilazione ----------------------------- */

/** Ora di apertura del modulo, firmata: un invio immediato o senza codice viene da un programma. */
export function formTicket(now = Date.now()): string {
  return `${now}.${sign("newsletter-ticket", String(now))}`;
}

export function ticketValid(ticket: string, now = Date.now()): boolean {
  const [ts = "", mac = ""] = ticket.split(".");
  const expected = Buffer.from(sign("newsletter-ticket", ts));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  const age = now - Number(ts);
  return age >= TICKET_MIN_MS && age <= TICKET_MAX_MS;
}

/* ------------------------------------ Richiesta ----------------------------------- */

export type RequestResult = { status: "created"; token: string } | { status: "skipped" } | { status: "busy" };

/**
 * Registra una richiesta e restituisce il codice per il link di conferma.
 * «skipped» = nessuna email da inviare (già iscritto, o troppe richieste per lo stesso indirizzo):
 * al visitatore si risponde come sempre, per non rivelare chi è iscritto.
 */
export async function requestSubscription(email: string, ip: string | null): Promise<RequestResult> {
  await sql(`DELETE FROM newsletter_requests WHERE created_at < now() - $1::interval`, [TTL]);
  const active = await one(`SELECT 1 AS x FROM newsletter_subscribers WHERE email = $1 AND unsubscribed_at IS NULL`, [email]);
  if (active) return { status: "skipped" };

  // Prima si registra e poi si conta, così richieste simultanee non superano i limiti
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const ipHash = ip ? sign("newsletter-ip", ip) : null;
  await sql(`INSERT INTO newsletter_requests (id, email, token_hash, ip_hash, consent_version) VALUES ($1,$2,$3,$4,$5)`, [
    id,
    email,
    hashToken(token),
    ipHash,
    NEWSLETTER_CONSENT_VERSION,
  ]);
  const n = await one<{ same_email: number; same_ip: number; total: number }>(
    `SELECT count(*) FILTER (WHERE email = $1)::int AS same_email,
            count(*) FILTER (WHERE ip_hash = $2 AND created_at > now() - interval '1 hour')::int AS same_ip,
            count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS total
     FROM newsletter_requests WHERE created_at > now() - interval '1 day'`,
    [email, ipHash],
  );
  const overEmail = n!.same_email > MAX_PER_EMAIL_DAY;
  const overLoad = n!.same_ip > MAX_PER_IP_HOUR || n!.total > MAX_TOTAL_HOUR;
  if (!overEmail && !overLoad) return { status: "created", token };

  await sql(`DELETE FROM newsletter_requests WHERE id = $1`, [id]);
  console.warn("[newsletter] richiesta fermata", JSON.stringify({ perIndirizzo: n!.same_email, perConnessione: n!.same_ip, totaleOra: n!.total }));
  return { status: overLoad ? "busy" : "skipped" };
}

/* ------------------------------------ Conferma ------------------------------------ */

export async function pendingRequest(token: string): Promise<{ email: string } | null> {
  if (!token) return null;
  return one<{ email: string }>(
    `SELECT email FROM newsletter_requests WHERE token_hash = $1 AND confirmed_at IS NULL AND created_at > now() - $2::interval`,
    [hashToken(token), TTL],
  );
}

/** Conferma l'indirizzo e lo iscrive. Il link si usa una sola volta. */
export async function confirmSubscription(token: string): Promise<string | null> {
  const pending = await pendingRequest(token);
  if (!pending) return null;
  await subscribe(pending.email, "footer");
  await sql(`UPDATE newsletter_requests SET confirmed_at = now() WHERE token_hash = $1`, [hashToken(token)]);
  return pending.email;
}

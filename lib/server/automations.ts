import { one, sql } from "./db";
import { formatFee, siteUrl } from "./config";
import { build } from "./emails";
import { sendMail } from "./mail";
import { todayIso } from "./members";
import { publishedEvents } from "@/data/itacaData";
import { longDate, timeLabel } from "@/lib/format";

/**
 * Email automatiche del CRM. Partono una volta al giorno (cron di Vercel) e non si ripetono:
 * ogni invio è registrato con una chiave (automazione, email, riferimento).
 * Oggetto e testo sono modificabili in Amministrazione; i segnaposto tra graffe
 * ({nome}, {scadenza}, {tessera}, {quota}, {evento}, {data}, {orario}, {luogo}) vengono sostituiti a ogni invio.
 */

export type AutomationKey =
  | "benvenuto_newsletter"
  | "sollecito_quota"
  | "rinnovo_30"
  | "rinnovo_7"
  | "tessera_scaduta"
  | "promemoria_evento"
  | "compleanno";

/** Etichetta del CRM che esclude un socio dagli auguri di compleanno. */
export const NO_BIRTHDAY_TAG = "no auguri";

type Def = {
  key: AutomationKey;
  title: string;
  when: string;
  subject: string;
  body: string;
  button: { label: string; path: string };
  placeholders: string[];
};

export const automationDefs: Def[] = [
  {
    key: "benvenuto_newsletter",
    title: "Benvenuto nelle Lettere da Itaca",
    when: "Subito dopo che l'iscritto ha confermato il proprio indirizzo dal link ricevuto per email.",
    subject: "Benvenuto nelle Lettere da Itaca",
    body: "Grazie per esserti iscritto alle Lettere da Itaca.\n\nRiceverai le date dei prossimi incontri, gli inviti e le notizie dell'associazione: poche lettere, scritte con cura.\n\nSe vuoi partecipare agli appuntamenti riservati, puoi diventare socio online: la tessera è annuale e costa {quota}.",
    button: { label: "Il calendario", path: "/eventi" },
    placeholders: ["{quota}"],
  },
  {
    key: "sollecito_quota",
    title: "Promemoria quota da versare",
    when: "Sette giorni dopo l'approvazione, se la quota non risulta ancora versata.",
    subject: "La tua tessera ti aspetta",
    body: "Ciao {nome}, la tua domanda è stata accolta ma la tessera {tessera} non è ancora attiva.\n\nPer attivarla basta versare la quota associativa di {quota} dalla tua Area Soci: online la tessera si attiva all'istante, con bonifico appena registriamo il versamento.",
    button: { label: "Attiva la tessera", path: "/area-soci" },
    placeholders: ["{nome}", "{tessera}", "{quota}"],
  },
  {
    key: "rinnovo_30",
    title: "Rinnovo: trenta giorni alla scadenza",
    when: "Trenta giorni prima della scadenza della tessera.",
    subject: "La tua tessera scade il {scadenza}",
    body: "Ciao {nome}, la tua tessera Itaca Society scade il {scadenza}.\n\nPuoi rinnovarla già da ora dalla tua Area Soci: i nuovi dodici mesi partono dal giorno dopo la scadenza, quindi non perdi nulla.",
    button: { label: "Rinnova la tessera", path: "/area-soci" },
    placeholders: ["{nome}", "{scadenza}", "{tessera}", "{quota}"],
  },
  {
    key: "rinnovo_7",
    title: "Rinnovo: sette giorni alla scadenza",
    when: "Sette giorni prima della scadenza della tessera.",
    subject: "Ancora una settimana per rinnovare",
    body: "Ciao {nome}, la tua tessera scade il {scadenza}.\n\nRinnovala dalla tua Area Soci per continuare a partecipare agli incontri senza interruzioni.",
    button: { label: "Rinnova la tessera", path: "/area-soci" },
    placeholders: ["{nome}", "{scadenza}", "{tessera}", "{quota}"],
  },
  {
    key: "tessera_scaduta",
    title: "Tessera scaduta",
    when: "Il giorno dopo la scadenza, se il socio non ha rinnovato.",
    subject: "La tua tessera è scaduta",
    body: "Ciao {nome}, la tua tessera Itaca Society è scaduta il {scadenza}.\n\nCi farebbe piacere ritrovarti ai prossimi incontri: il rinnovo richiede un minuto dalla tua Area Soci.",
    button: { label: "Rinnova la tessera", path: "/area-soci" },
    placeholders: ["{nome}", "{scadenza}", "{tessera}", "{quota}"],
  },
  {
    key: "promemoria_evento",
    title: "Promemoria evento",
    when: "Il giorno prima di ogni evento in calendario, ai soci con tessera attiva.",
    subject: "Domani: {evento}",
    body: "Ciao {nome}, ti ricordiamo l'appuntamento di domani: {evento}, {data}, {orario}, {luogo}.\n\nAll'ingresso basta mostrare il QR della tua tessera digitale.",
    button: { label: "Apri la tessera", path: "/area-soci" },
    placeholders: ["{nome}", "{evento}", "{data}", "{orario}", "{luogo}"],
  },
  {
    key: "compleanno",
    title: "Auguri di compleanno",
    when: "Il giorno del compleanno, ai soci con tessera attiva. Per escludere qualcuno, aggiungi l'etichetta «no auguri» alla sua scheda contatto.",
    subject: "Buon compleanno, {nome}",
    body: "Ciao {nome}, oggi è il tuo compleanno e tutta Itaca Society ti manda i suoi auguri.\n\nChe il nuovo anno sia un viaggio pieno di buoni incontri: ti aspettiamo al prossimo appuntamento per brindare insieme.",
    button: { label: "Il calendario", path: "/eventi" },
    placeholders: ["{nome}"],
  },
];

export type Automation = Def & { enabled: boolean; customSubject: string | null; customBody: string | null; sentTotal: number; lastSent: string | null };

export async function listAutomations(): Promise<Automation[]> {
  const rows = await sql<{ key: string; enabled: boolean; subject: string | null; body: string | null }>(`SELECT key, enabled, subject, body FROM automations`);
  const stats = await sql<{ key: string; n: number; last: string | null }>(
    `SELECT key, count(*)::int AS n, max(sent_at)::text AS last FROM automation_sends GROUP BY key`,
  );
  return automationDefs.map((d) => {
    const r = rows.find((x) => x.key === d.key);
    const s = stats.find((x) => x.key === d.key);
    return { ...d, enabled: r ? r.enabled : true, customSubject: r?.subject ?? null, customBody: r?.body ?? null, sentTotal: s?.n ?? 0, lastSent: s?.last ?? null };
  });
}

export async function saveAutomation(key: AutomationKey, v: { enabled: boolean; subject: string | null; body: string | null }) {
  await sql(
    `INSERT INTO automations (key, enabled, subject, body) VALUES ($1,$2,$3,$4)
     ON CONFLICT (key) DO UPDATE SET enabled = EXCLUDED.enabled, subject = EXCLUDED.subject, body = EXCLUDED.body, updated_at = now()`,
    [key, v.enabled, v.subject, v.body],
  );
}

function fill(text: string, vars: Record<string, string>) {
  return text.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
}

async function compose(a: Automation, vars: Record<string, string>, buttonPath?: string) {
  const subject = fill(a.customSubject || a.subject, vars);
  const paragraphs = fill(a.customBody || a.body, vars)
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return { subject, ...build(subject, paragraphs, { label: a.button.label, href: `${siteUrl()}${buttonPath ?? a.button.path}` }) };
}

/** Invia una volta sola per (automazione, email, riferimento). */
async function sendOnce(a: Automation, email: string, ref: string, vars: Record<string, string>, buttonPath?: string) {
  const claimed = await sql(`INSERT INTO automation_sends (key, email, ref) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING key`, [a.key, email, ref]);
  if (claimed.length === 0) return false;
  const mail = await compose(a, vars, buttonPath);
  const ok = await sendMail({ to: email, ...mail, log: { kind: a.key, ref } });
  // Se l'invio fallisce si riprova al giro successivo
  if (!ok) await sql(`DELETE FROM automation_sends WHERE key = $1 AND email = $2 AND ref = $3`, [a.key, email, ref]);
  return ok;
}

export async function sendAutomationTest(key: AutomationKey, to: string) {
  const a = (await listAutomations()).find((x) => x.key === key);
  if (!a) return false;
  const ev = publishedEvents(todayIso())[0];
  const vars = sampleVars(ev);
  const mail = await compose(a, vars);
  return sendMail({ to, ...mail, subject: `[Prova] ${mail.subject}` });
}

function sampleVars(ev?: ReturnType<typeof publishedEvents>[number]) {
  return {
    nome: "Simone",
    tessera: "IS-2026-0001",
    scadenza: longDate(addDays(todayIso(), 30)),
    quota: formatFee(),
    evento: ev?.title ?? "Itaca House",
    data: ev ? longDate(ev.date) : "domenica 20 dicembre 2026",
    orario: ev ? timeLabel(ev.time) : "dalle 17:00 alle 23:00",
    luogo: ev ? `${ev.place}, ${ev.room}` : "Paradis Agricole, campagna di Pietrasanta",
  };
}

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Benvenuto a chi si iscrive alla newsletter dal sito (chiamato solo dopo la conferma dell'indirizzo). */
export async function welcomeSubscriber(email: string) {
  const a = (await listAutomations()).find((x) => x.key === "benvenuto_newsletter");
  if (!a?.enabled) return false;
  return sendOnce(a, email, "iscrizione", { quota: formatFee() });
}

type MemberRow = { email: string; first_name: string; card_number: string | null; paid_until: string | null };

/** Giro quotidiano: controlla scadenze, quote in sospeso ed eventi di domani. */
export async function runAutomations(): Promise<Record<string, number>> {
  const autos = await listAutomations();
  const on = (k: AutomationKey) => autos.find((a) => a.key === k && a.enabled);
  const today = todayIso();
  const out: Record<string, number> = {};
  const count = (k: string, ok: boolean) => {
    if (ok) out[k] = (out[k] ?? 0) + 1;
  };
  const varsFor = (m: MemberRow) => ({
    nome: m.first_name,
    tessera: m.card_number ?? "",
    scadenza: m.paid_until ? longDate(m.paid_until) : "",
    quota: formatFee(),
  });

  // Rinnovi: finestre di qualche giorno, così un giro saltato non fa perdere il promemoria
  const windows: [AutomationKey, number, number][] = [
    ["rinnovo_30", 27, 30],
    ["rinnovo_7", 4, 7],
    ["tessera_scaduta", -7, -1],
  ];
  for (const [key, from, to] of windows) {
    const a = on(key);
    if (!a) continue;
    const rows = await sql<MemberRow>(
      `SELECT email, first_name, card_number, paid_until::text AS paid_until FROM members
       WHERE status = 'approved' AND paid_until BETWEEN $1::date AND $2::date`,
      [addDays(today, from), addDays(today, to)],
    );
    for (const m of rows) count(key, await sendOnce(a, m.email, m.paid_until!, varsFor(m)));
  }

  const sollecito = on("sollecito_quota");
  if (sollecito) {
    const rows = await sql<MemberRow>(
      `SELECT email, first_name, card_number, paid_until::text AS paid_until FROM members
       WHERE status = 'approved' AND paid_until IS NULL
         AND approved_at <= now() - interval '7 days' AND approved_at > now() - interval '30 days'`,
    );
    for (const m of rows) count("sollecito_quota", await sendOnce(sollecito, m.email, "una-volta", varsFor(m)));
  }

  const auguri = on("compleanno");
  if (auguri) {
    // Chi è nato il 29 febbraio riceve gli auguri il 28 negli anni non bisestili
    const md = today.slice(5);
    const year = Number(today.slice(0, 4));
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const days = md === "02-28" && !leap ? ["02-28", "02-29"] : [md];
    const rows = await sql<MemberRow>(
      `SELECT m.email, m.first_name, m.card_number, m.paid_until::text AS paid_until FROM members m
       WHERE m.status = 'approved' AND m.paid_until >= $1::date AND to_char(m.birth_date, 'MM-DD') = ANY($2::text[])
         AND NOT EXISTS (SELECT 1 FROM crm_tags t WHERE t.email = m.email AND lower(t.tag) = $3)`,
      [today, days, NO_BIRTHDAY_TAG],
    );
    for (const m of rows) count("compleanno", await sendOnce(auguri, m.email, `compleanno-${year}`, varsFor(m)));
  }

  const promemoria = on("promemoria_evento");
  if (promemoria) {
    const tomorrow = addDays(today, 1);
    for (const ev of publishedEvents(today).filter((e) => e.date === tomorrow)) {
      const rows = await sql<MemberRow>(
        `SELECT email, first_name, card_number, paid_until::text AS paid_until FROM members WHERE status = 'approved' AND paid_until >= $1::date`,
        [ev.date],
      );
      const vars = { evento: ev.title, data: longDate(ev.date), orario: timeLabel(ev.time), luogo: `${ev.place}, ${ev.room}` };
      for (const m of rows) count("promemoria_evento", await sendOnce(promemoria, m.email, ev.slug, { ...varsFor(m), ...vars }));
    }
  }
  return out;
}

export async function lastAutomationRun() {
  return (await one<{ last: string | null }>(`SELECT max(sent_at)::text AS last FROM automation_sends`))?.last ?? null;
}

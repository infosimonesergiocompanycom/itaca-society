import { NextResponse } from "next/server";
import { runAutomations } from "@/lib/server/automations";
import { processQueue } from "@/lib/server/campaigns";

export const maxDuration = 60;

/**
 * Giro quotidiano del CRM, avviato dal cron di Vercel (vercel.json):
 * email automatiche (rinnovi, solleciti, promemoria eventi) e lettere ancora in coda.
 * Vercel invia l'intestazione Authorization: Bearer CRON_SECRET.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  }
  const automations = await runAutomations();
  const queue = await processQueue();
  console.info("[crm] giro quotidiano", JSON.stringify({ automations, queue }));
  return NextResponse.json({ automations, queue });
}

import { NextResponse } from "next/server";
import { unsubscribeEverywhere } from "@/lib/server/crm";

/**
 * Disiscrizione con un clic dalle app di posta (intestazione List-Unsubscribe-Post, RFC 8058):
 * Gmail e Apple Mail chiamano questo indirizzo in POST quando il destinatario tocca «Annulla iscrizione».
 */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const ok = token ? await unsubscribeEverywhere(token) : false;
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}

/** Chi apre il link nel browser arriva alla pagina con il pulsante di conferma. */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  return NextResponse.redirect(new URL(`/newsletter/disiscrizione?t=${encodeURIComponent(token)}`, req.url));
}

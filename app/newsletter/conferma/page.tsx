import type { Metadata } from "next";
import Link from "next/link";
import { confirmNewsletterAction } from "@/app/actions";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { pendingRequest } from "@/lib/server/newsletterRequests";

export const metadata: Metadata = { title: "Conferma l'iscrizione", robots: { index: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * Pagina raggiunta dal link nell'email di conferma. Serve un clic sul pulsante,
 * così i sistemi che aprono in anticipo i link delle email non confermano al posto del destinatario.
 */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ t?: string; esito?: string }> }) {
  const { t = "", esito } = await searchParams;
  const pending = esito ? null : await pendingRequest(t);

  let body: React.ReactNode;
  if (esito === "ok") {
    body = (
      <>
        <h1 className="text-[1.6rem] sm:text-[2rem]">Iscrizione confermata</h1>
        <p className="mt-5 text-tortora">Grazie. Riceverai la prossima lettera da Itaca.</p>
      </>
    );
  } else if (pending) {
    body = (
      <>
        <h1 className="text-[1.6rem] sm:text-[2rem]">Lettere da Itaca</h1>
        <p className="mt-5 text-tortora">
          Vuoi ricevere la newsletter all&apos;indirizzo <strong className="text-carbone">{pending.email}</strong>?
        </p>
        <form action={confirmNewsletterAction} className="mt-8">
          <input type="hidden" name="t" value={t} />
          <SubmitButton className="pill bg-carbone text-calce hover:bg-terracotta" pending="Attendere…">
            Conferma l&apos;iscrizione
          </SubmitButton>
        </form>
      </>
    );
  } else {
    body = (
      <>
        <h1 className="text-[1.6rem] sm:text-[2rem]">Link non più valido</h1>
        <p className="mt-5 text-tortora">
          Il link è scaduto o è già stato usato. Se non hai completato l&apos;iscrizione, puoi chiederne uno nuovo dal fondo di questa
          pagina.
        </p>
      </>
    );
  }

  return (
    <section className="px-4 pb-24 pt-36 sm:px-6 sm:pt-44">
      <div className="mx-auto max-w-xl text-center">
        {body}
        <p className="mt-12 text-sm">
          <Link href="/" className="link-underline">
            Torna alla home
          </Link>
        </p>
      </div>
    </section>
  );
}

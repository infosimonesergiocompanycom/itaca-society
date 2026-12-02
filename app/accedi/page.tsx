import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/server/auth";
import { LoginForm } from "@/components/members/LoginForm";

export const metadata: Metadata = { title: "Accedi" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : undefined;
  if (await currentMember()) redirect(safeNext ?? "/area-soci");
  return (
    <section className="flex min-h-[80vh] items-center justify-center px-4 pb-20 pt-28">
      <div className="w-full max-w-[420px] border border-linea bg-calce px-8 py-10">
        <h1 className="text-center text-[2.2rem]">Accedi</h1>
        <p className="mb-8 mt-2 text-center text-[0.9375rem] text-tortora">
          {safeNext === "/admin"
            ? "Accedi con l'indirizzo amministratore."
            : "Un solo accesso per soci e amministratori, con l'email e la password scelte al momento della registrazione."}
        </p>
        <LoginForm next={safeNext} />
        <dl className="mt-8 space-y-3 border-t border-linea pt-6 text-[0.8125rem] leading-snug text-tortora">
          <div>
            <dt className="font-semibold text-carbone">Soci</dt>
            <dd>Dopo l&apos;accesso si apre l&apos;Area Soci: tessera digitale con il QR, quota e prossimi incontri.</dd>
          </div>
          <div>
            <dt className="font-semibold text-carbone">Amministratori</dt>
            <dd>Si apre direttamente l&apos;Amministrazione; la propria tessera resta raggiungibile dal pulsante «Area soci» in alto.</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

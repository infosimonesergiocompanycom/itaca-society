import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/server/auth";
import { logoutAction } from "@/app/actions";
import { LoginForm } from "@/components/members/LoginForm";
import { SubmitButton } from "@/components/ui/SubmitButton";

export const metadata: Metadata = { title: "Amministrazione · Accesso", robots: { index: false, follow: false } };

/** Porta d'ingresso dell'amministrazione, distinta da quella dei soci. */
export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ negato?: string }> }) {
  const { negato } = await searchParams;
  const member = await currentMember();
  if (member?.role === "admin") redirect("/admin");

  return (
    <section className="flex min-h-screen items-center justify-center bg-carbone px-4 pb-20 pt-28 text-calce">
      <div className="w-full max-w-[420px]">
        <p className="eyebrow text-center text-calce/70">Itaca Society</p>
        <h1 className="mt-4 text-center text-[2.2rem]">Amministrazione</h1>
        <p className="mb-8 mt-2 text-center text-[0.9375rem] text-calce/70">Accesso riservato al Consiglio Direttivo e allo staff.</p>

        {member ? (
          <div className="bg-calce px-8 py-8 text-carbone" role="alert">
            <p className="text-[0.9375rem]">
              Sei collegato come <strong>{member.email}</strong>, un account socio senza accesso all&apos;amministrazione.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <form action={logoutAction}>
                <input type="hidden" name="next" value="/admin/accedi" />
                <SubmitButton className="bg-carbone px-5 py-2.5 text-[0.75rem] font-medium uppercase tracking-[0.12em] text-calce hover:bg-terracotta" pending="Uscita…">
                  Esci e cambia account
                </SubmitButton>
              </form>
              <Link href="/area-soci" className="text-sm underline underline-offset-4">
                Torna all&apos;Area Soci
              </Link>
            </div>
          </div>
        ) : (
          <div className="bg-calce px-8 py-10 text-carbone">
            {negato && <p className="mb-5 text-sm text-red-800">Accedi con un indirizzo amministratore.</p>}
            <LoginForm variant="admin" />
          </div>
        )}

        <p className="mt-8 text-center text-sm text-calce/70">
          Sei un socio?{" "}
          <Link href="/accedi" className="underline underline-offset-4 hover:text-calce">
            Vai all&apos;Area Soci
          </Link>
        </p>
      </div>
    </section>
  );
}

import Link from "next/link";
import { cn } from "@/lib/format";

export type AdminSection = "soci" | "contatti" | "lettere" | "automazioni" | "ingressi";

const LINKS: { key: AdminSection; label: string; href: string }[] = [
  { key: "soci", label: "Soci e domande", href: "/admin" },
  { key: "contatti", label: "Contatti", href: "/admin/contatti" },
  { key: "lettere", label: "Newsletter", href: "/admin/newsletter" },
  { key: "automazioni", label: "Email automatiche", href: "/admin/automazioni" },
  { key: "ingressi", label: "Controllo ingressi", href: "/admin/ingressi" },
];

/** Schede dell'amministrazione: soci, CRM (contatti, newsletter, automazioni) e ingressi. */
export function AdminNav({ active }: { active: AdminSection }) {
  return (
    <nav aria-label="Sezioni dell'amministrazione" className="no-scrollbar -mx-4 mb-10 flex gap-1 overflow-x-auto border-b border-linea px-4 sm:mx-0 sm:px-0">
      {LINKS.map((l) => (
        <Link
          key={l.key}
          href={l.href}
          aria-current={l.key === active ? "page" : undefined}
          className={cn(
            "-mb-px shrink-0 border-b-2 px-3 py-3 text-[0.8125rem] font-semibold transition-colors",
            l.key === active ? "border-carbone text-carbone" : "border-transparent text-tortora hover:text-carbone",
          )}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

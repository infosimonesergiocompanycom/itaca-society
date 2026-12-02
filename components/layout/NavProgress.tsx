"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Barra sottile in cima alla pagina durante il passaggio da una pagina all'altra:
 * le pagine riservate (Area Soci, Amministrazione) leggono il database e impiegano un istante,
 * e senza un segnale il clic sembra non essere partito.
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  // idle → loading (avanza lentamente) → done (si completa e svanisce) → idle
  const [phase, setPhase] = useState<"idle" | "loading" | "done">("idle");
  const active = phase === "loading";
  const setActive = (on: boolean) => setPhase((p) => (on ? "loading" : p === "loading" ? "done" : p));

  useEffect(() => setActive(false), [pathname, search]);
  useEffect(() => {
    if (phase !== "done") return;
    const t = setTimeout(() => setPhase("idle"), 350);
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest("a");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      setActive(true);
    };
    const onSubmit = () => setActive(true);
    // Fase di cattura: Next.js annulla il comportamento predefinito dei link prima che il clic arrivi al documento
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit);
    };
  }, []);

  // Rete di sicurezza: se la navigazione non avviene (errore di validazione, stessa pagina) la barra sparisce
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setActive(false), 8000);
    return () => clearTimeout(t);
  }, [active]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px]">
      <div
        className={`h-full bg-terracotta ease-out ${
          phase === "loading"
            ? "w-[85%] opacity-100 transition-[width] duration-[2500ms]"
            : phase === "done"
              ? "w-full opacity-0 transition-[width,opacity] duration-300"
              : "w-0 opacity-0"
        }`}
      />
    </div>
  );
}

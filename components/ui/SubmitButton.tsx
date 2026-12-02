"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/**
 * Pulsante d'invio per i moduli con azioni server: mentre la richiesta è in corso si disattiva
 * e mostra un'etichetta di attesa, così è chiaro che il clic è stato ricevuto e non parte due volte.
 */
export function SubmitButton({
  children,
  pending: pendingLabel = "Attendere…",
  className,
  title,
}: {
  children: ReactNode;
  pending?: ReactNode;
  className?: string;
  title?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} title={title} className={`${className ?? ""} disabled:cursor-wait disabled:opacity-60`}>
      {pending ? pendingLabel : children}
    </button>
  );
}

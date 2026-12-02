"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/**
 * Pulsante d'invio per i moduli con azioni server: mentre la richiesta è in corso si disattiva
 * e mostra un'etichetta di attesa, così è chiaro che il clic è stato ricevuto e non parte due volte.
 * Con più pulsanti nello stesso modulo (formAction), l'etichetta d'attesa compare solo su quello premuto.
 */
export function SubmitButton({
  children,
  pending: pendingLabel = "Attendere…",
  className,
  title,
  formAction,
}: {
  children: ReactNode;
  pending?: ReactNode;
  className?: string;
  title?: string;
  formAction?: (fd: FormData) => void | Promise<void>;
}) {
  const status = useFormStatus();
  const mine = status.pending && (!formAction || !status.action || status.action === formAction);
  return (
    <button
      type="submit"
      formAction={formAction}
      disabled={status.pending}
      aria-busy={mine}
      title={title}
      className={`${className ?? ""} disabled:cursor-wait disabled:opacity-60`}
    >
      {mine ? pendingLabel : children}
    </button>
  );
}

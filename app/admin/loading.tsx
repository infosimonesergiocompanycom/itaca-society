/** Mostrato subito al clic, mentre la pagina riservata legge i dati dal database. */
export default function Loading() {
  return (
    <section className="flex min-h-[70vh] items-center justify-center px-4 pt-28" role="status" aria-live="polite">
      <p className="eyebrow animate-pulse">Caricamento</p>
    </section>
  );
}

"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/**
 * Video della copertina: muto, in loop, fermo per chi riduce le animazioni.
 * Il trailer è verticale: sugli schermi larghi il video nitido sfuma in un cerchio al centro e ai lati scorre
 * una copia piccola e già sfocata (pochi KB, nessun filtro da calcolare). Sul telefono il video occupa tutto lo schermo
 * e la copia sfocata non viene nemmeno scaricata.
 */
export function HeroVideo({ mp4, poster, backdrop }: { mp4: string; poster: string; backdrop?: { mp4: string; poster: string } }) {
  const main = useRef<HTMLVideoElement>(null);
  const back = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const wide = window.matchMedia("(min-aspect-ratio: 1/1)");
    const sync = () => {
      const m = main.current;
      const b = back.current;
      if (reduce.matches) {
        m?.pause();
        b?.pause();
        return;
      }
      void m?.play().catch(() => undefined);
      if (b) {
        if (wide.matches) {
          if (b.preload === "none") b.preload = "auto";
          void b.play().catch(() => undefined);
        } else b.pause();
      }
    };
    sync();
    reduce.addEventListener("change", sync);
    wide.addEventListener("change", sync);
    return () => {
      reduce.removeEventListener("change", sync);
      wide.removeEventListener("change", sync);
    };
  }, []);
  return (
    <>
      {backdrop && (
        <video
          ref={back}
          className="absolute inset-0 hidden h-full w-full object-cover [@media(min-aspect-ratio:1/1)]:block"
          poster={backdrop.poster}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden
          tabIndex={-1}
        >
          <source src={backdrop.mp4} type="video/mp4" />
        </video>
      )}
      <div className="absolute inset-y-0 left-1/2 w-full max-w-[max(105svh,448px)] -translate-x-1/2 [@media(min-aspect-ratio:1/1)]:[mask-image:radial-gradient(closest-side,black_62%,transparent)]">
        <video ref={main} className="h-full w-full object-cover object-[50%_35%]" poster={poster} muted loop playsInline preload="auto" aria-hidden tabIndex={-1}>
          <source src={mp4} type="video/mp4" />
        </video>
      </div>
    </>
  );
}

export type Slide = { title: string; text: string; image: string; href: string };

/** Carosello orizzontale con barra di avanzamento, scorrevole con il dito, il trackpad o la tastiera. */
export function Carousel({ slides, label }: { slides: Slide[]; label: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState({ left: 0, width: 0.25 });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const width = Math.min(1, el.clientWidth / el.scrollWidth);
      setProgress({ width, left: max > 0 ? (el.scrollLeft / max) * (1 - width) : 0 });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div>
      <div
        ref={track}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="no-scrollbar flex snap-x snap-mandatory scroll-px-5 gap-5 overflow-x-auto scroll-smooth px-5 sm:scroll-px-16 focus-visible:outline-none sm:gap-6 sm:px-16"
      >
        {slides.map((s) => (
          <Link key={s.title} href={s.href} className="group w-[72vw] shrink-0 snap-start sm:w-[300px]">
            <div className="relative aspect-[3/4] overflow-hidden bg-nebbia">
              <Image
                src={s.image}
                alt=""
                fill
                sizes="(min-width: 640px) 300px, 72vw"
                className="grade object-cover transition-transform duration-[1200ms] ease-editorial group-hover:scale-[1.03]"
              />
            </div>
            <p className="mt-5 text-[0.72rem] font-semibold uppercase tracking-[0.08em]">{s.title}</p>
            <p className="mt-1.5 text-[0.8rem] leading-snug text-tortora">{s.text}</p>
          </Link>
        ))}
        <span className="w-px shrink-0" aria-hidden />
      </div>
      <div className="mx-5 mt-14 h-[3px] bg-linea sm:mx-16" aria-hidden>
        <div
          className="h-full bg-carbone transition-[margin] duration-150"
          style={{ width: `${progress.width * 100}%`, marginLeft: `${progress.left * 100}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Video breve in loop, muto: parte solo quando entra nello schermo e si ferma quando esce.
 * Chi riduce le animazioni vede il fotogramma di copertina.
 */
export function LoopVideo({ src, poster, label, className = "" }: { src: string; poster: string; label: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const sync = () => (visible && !reduce.matches ? void v.play().catch(() => undefined) : v.pause());
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    }, { threshold: 0.25 });
    io.observe(v);
    reduce.addEventListener("change", sync);
    return () => {
      io.disconnect();
      reduce.removeEventListener("change", sync);
    };
  }, []);
  return (
    <video ref={ref} className={className} poster={poster} muted loop playsInline preload="none" aria-label={label}>
      <source src={src} type="video/mp4" />
    </video>
  );
}

"use client";

import { ChevronLeft, ChevronRight, Heart, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

const SPARKS = [
  ["8%", "14%", "1.1rem"],
  ["90%", "20%", "0.8rem"],
  ["14%", "78%", "0.9rem"],
  ["86%", "72%", "1.2rem"],
  ["50%", "4%", "0.7rem"],
] as const;

/**
 * A gift picture up close, as a Polaroid pinned with tape: it "develops" from a
 * faded blur, tilts toward the pointer, and carries the thank-you note beneath it.
 * Arrows, keys, swipes and the dots move between pictures.
 */
export function ThanksViewer({ images, start, author, text, onClose }: { images: string[]; start: number; author: string; text: string; onClose: () => void }) {
  const n = images.length;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(start);
  const [dir, setDir] = useState(0);
  const [closing, setClosing] = useState(false);
  const swipe = useRef<number | null>(null);

  useEffect(() => {
    const d = dialogRef.current;
    d?.showModal();
    return () => d?.close();
  }, []);

  const go = (by: number) => {
    if (n < 2) return;
    setDir(by);
    setI((v) => (v + by + n) % n);
  };
  const close = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(onClose, 200);
  };

  // Tilt toward the mouse; touch gets swipes instead.
  const tilt = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    e.currentTarget.style.setProperty("--ry", `${(x * 10).toFixed(2)}deg`);
    e.currentTarget.style.setProperty("--rx", `${(-y * 8).toFixed(2)}deg`);
  };
  const untilt = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty("--ry", "0deg");
    e.currentTarget.style.setProperty("--rx", "0deg");
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label={`${author}'s gift`}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
      className={`tv-dialog m-0 h-dvh max-h-none w-dvw max-w-none overflow-hidden bg-transparent p-0 text-left text-base leading-normal font-normal tracking-normal whitespace-normal text-ink normal-case ${closing ? "is-closing" : ""}`}
    >
      <div className="relative flex size-full items-center justify-center px-3 py-6 sm:px-16" onClick={(e) => e.target === e.currentTarget && close()}>
        {SPARKS.map(([left, top, size], k) => (
          <span key={k} aria-hidden className="tv-spark fx" style={{ left, top, width: size, height: size, animationDelay: `${k * 380}ms` }} />
        ))}

        <div
          className="tv-stage"
          onPointerMove={tilt}
          onPointerLeave={untilt}
          onPointerDown={(e) => void (swipe.current = e.clientX)}
          onPointerUp={(e) => {
            const from = swipe.current;
            swipe.current = null;
            if (from !== null && e.pointerType !== "mouse" && Math.abs(e.clientX - from) > 50) go(e.clientX < from ? 1 : -1);
          }}
        >
          <figure className="tv-card">
            <span aria-hidden className="tv-tape" />
            <div key={images[i]} className={`tv-photo ${dir > 0 ? "from-right" : dir < 0 ? "from-left" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- our own small, private image */}
              <img src={images[i]} alt={`The gift ${author} got${n > 1 ? `, picture ${i + 1} of ${n}` : ""}`} draggable={false} />
              <span aria-hidden className="tv-shine" />
            </div>
            <figcaption className="tv-caption">
              <p className="font-script text-2xl leading-none text-santa">Dear Santa,</p>
              <p className="mt-1 line-clamp-4 text-sm break-words whitespace-pre-wrap text-ink/90">{text}</p>
              <p className="mt-2 flex items-center justify-end gap-1.5 font-script text-xl text-pine">
                <Heart className="size-4 fill-santa text-santa" aria-hidden /> with love, {author}
              </p>
            </figcaption>
          </figure>

          {n > 1 && (
            <div className="mt-4 flex items-center justify-center gap-3" style={{ "--tz": "0" } as CSSProperties}>
              {images.map((src, k) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => {
                    setDir(k > i ? 1 : -1);
                    setI(k);
                  }}
                  aria-label={`Show picture ${k + 1} of ${n}`}
                  aria-current={k === i}
                  className={`size-12 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 transition duration-200 ease-out-soft ${k === i ? "scale-110 border-gold shadow-lg" : "border-white/60 opacity-70 hover:opacity-100"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own small, private image */}
                  <img src={src} alt="" className="size-full object-cover" draggable={false} />
                </button>
              ))}
            </div>
          )}
        </div>

        {n > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous picture" className="tv-nav left-2 sm:left-6">
              <ChevronLeft className="size-6" aria-hidden />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next picture" className="tv-nav right-2 sm:right-6">
              <ChevronRight className="size-6" aria-hidden />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={close}
          autoFocus
          aria-label="Close"
          className="absolute top-3 right-3 inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-paper text-ink shadow-[var(--shadow-lift)] ring-1 ring-gold/40 transition duration-200 ease-out-soft hover:rotate-90 hover:text-santa focus-visible:ring-4 focus-visible:ring-gold/50 focus-visible:outline-none active:scale-90 sm:top-5 sm:right-5"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
    </dialog>
  );
}

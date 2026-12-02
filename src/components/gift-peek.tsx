"use client";

import { ChevronLeft, ChevronRight, Gift, X, ZoomIn, ZoomOut } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { StringLights } from "@/components/festive/effects";
import { Holly } from "@/components/festive/holly";

// "Peek inside": a wrapped present drops in, wiggles, its lid flies off and the
// wish's pictures rise out of the box one after another. Several pictures fan
// out side by side like a hand of cards. Pure CSS 3D (transform and opacity
// only, see .gift-* in globals.css); reduced motion gets a simple fade.
//
// A click on any card brings it up close: it grows to fill most of the screen
// at its real resolution while everything behind it dims, and the arrows (or
// arrow keys) move to the next picture. That move is a FLIP: the card is laid
// out at its big size, then animated from where it was, so it stays sharp (no
// upscaled blur) and only `transform` moves.

type Pose = { x: number; y: number; r: number };
const CENTRE: Pose = { x: 0, y: 0, r: 0 };

/** Where card `i` of `n` rests: one card sits slightly tilted, several fan out in an arc. */
function fanPose(i: number, n: number): Pose {
  if (n === 1) return { x: 0, y: 0, r: -1.5 };
  const d = i - (n - 1) / 2;
  const spread = Math.round(Math.min(220, window.innerWidth * 0.26));
  return { x: Math.round(d * spread), y: Math.round(Math.abs(d) * 16), r: d * 7 };
}

const poseTransform = (p: Pose, extra: string) => `translate(-50%, -50%) translate(${p.x}px, ${p.y}px) ${extra} rotateZ(${p.r}deg)`;

const SPARKS = [
  [-150, -90],
  [150, -100],
  [-120, 40],
  [130, 30],
  [-60, -160],
  [70, -170],
  [-185, -20],
  [185, -40],
  [0, -190],
  [-30, 90],
] as const;

const CLOSE_MS = 220;

/** A five-pointed star (integer points, so server and browser agree). */
function Star({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path d="M12 2 L14.6 9 L22 9.3 L16.2 13.9 L18.2 21 L12 16.9 L5.8 21 L7.8 13.9 L2 9.3 L9.4 9 Z" fill="#f2c14e" stroke="#85601a" strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Christmas trimmings: fairy lights along the top of every card, and holly and
 * twinkling stars on the outer corners (so a fan of cards is framed, not
 * cluttered). They pop on once the cards have landed.
 */
function FrameDecor({ first, last }: { first: boolean; last: boolean }) {
  const piece = (i: number) => ({ "--i": i }) as React.CSSProperties;
  return (
    <div aria-hidden className="pointer-events-none">
      <span className="gift-decor gift-decor-lights" style={piece(0)}>
        <StringLights count={9} />
      </span>
      {first && (
        <>
          <span className="gift-decor -top-6 -left-7 w-16 -rotate-[24deg]" style={piece(1)}>
            <Holly className="w-full drop-shadow-md" />
          </span>
          <span className="gift-decor -bottom-3 -left-3 w-5" style={piece(4)}>
            <Star className="star-glow fx w-full drop-shadow" />
          </span>
        </>
      )}
      {last && (
        <>
          <span className="gift-decor -right-7 -bottom-5 w-14 rotate-[160deg]" style={piece(2)}>
            <Holly className="w-full drop-shadow-md" />
          </span>
          <span className="gift-decor -top-4 -right-4 w-6" style={piece(3)}>
            <Star className="star-glow fx w-full drop-shadow" />
          </span>
        </>
      )}
    </div>
  );
}

/** The bow on the lid: two loops and two tails. */
function Bow() {
  return (
    <svg viewBox="0 0 80 48" className="size-full" aria-hidden>
      <path d="M40 30 C 24 8, 4 10, 10 26 C 14 36, 30 34, 40 30 Z" fill="#e6c06a" stroke="#85601a" strokeWidth="2" />
      <path d="M40 30 C 56 8, 76 10, 70 26 C 66 36, 50 34, 40 30 Z" fill="#e6c06a" stroke="#85601a" strokeWidth="2" />
      <path d="M38 31 L 30 47 M 42 31 L 50 47" stroke="#d4a94f" strokeWidth="5" strokeLinecap="round" />
      <circle cx="40" cy="30" r="6" fill="#d4a94f" stroke="#85601a" strokeWidth="2" />
    </svg>
  );
}

export function GiftPeek({ images, title, variant = "button" }: { images: string[]; title: string; variant?: "button" | "thumb" }) {
  const n = images.length;
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Counts openings: each one remounts the scene so the animation plays again.
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed");
  // Every card has finished rising out of the box (they can be zoomed from then on).
  const [ready, setReady] = useState(false);
  // Which card is up close, if any.
  const [zoomed, setZoomed] = useState<number | null>(null);
  // The up-close size, worked out from the picture's own shape and the screen.
  const [bigSize, setBigSize] = useState<{ width: number; height: number }>();
  const [poses, setPoses] = useState<Pose[]>([]);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);

  const open = () => {
    setPoses(images.map((_, i) => fanPose(i, n)));
    setRound((r) => r + 1);
    setReady(false);
    setZoomed(null);
    setPhase("open");
    dialogRef.current?.showModal();
  };

  const zoomTo = (next: number | null) => {
    if (!ready || next === zoomed) return;
    const prev = zoomed;
    const cards = cardRefs.current;
    const measure = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: el.offsetWidth };
    };
    for (const el of cards) el?.getAnimations().forEach((a) => a.finish());
    const before = cards.map((el) => (el ? measure(el) : null));

    flushSync(() => {
      const img = next === null ? null : imgRefs.current[next];
      if (img) {
        const ratio = img.naturalWidth / img.naturalHeight || 1;
        // Leave room for the frame, caption and the arrows at the screen's edges;
        // never beyond 1.6x the stored pixels.
        const room = n > 1 ? Math.min(window.innerWidth * 0.78, window.innerWidth - 136) : window.innerWidth * 0.9;
        const maxW = Math.min(room - 24, img.naturalWidth * 1.6, 760);
        const maxH = Math.min(window.innerHeight * 0.78 - 64, img.naturalHeight * 1.6);
        const width = Math.round(Math.min(maxW, maxH * ratio));
        setBigSize({ width, height: Math.round(width / ratio) });
      }
      setZoomed(next);
    });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Only the card going up close and the one going back move.
    for (const i of [prev, next]) {
      if (i === null) continue;
      const el = cards[i];
      const a = before[i];
      if (!el || !a) continue;
      const goingIn = i === next;
      const from = goingIn ? poses[i] : CENTRE;
      const to = goingIn ? CENTRE : poses[i];
      const b = measure(el);
      const dx = a.cx - b.cx;
      const dy = a.cy - b.cy;
      const s = a.w / b.w;
      // Halfway, a small tilt toward the viewer, as if it's being lifted up to look at.
      const keyframes = [
        { transform: `translate(${dx}px, ${dy}px) ${poseTransform({ ...to, r: from.r }, `scale(${s}) rotateX(0deg)`)}` },
        {
          transform: `translate(${dx * 0.35}px, ${dy * 0.35}px) ${poseTransform({ ...to, r: (from.r + to.r) / 2 }, `scale(${s + (1 - s) * 0.7}) rotateX(${goingIn ? 9 : -6}deg)`)}`,
          offset: 0.55,
        },
        { transform: `translate(0px, 0px) ${poseTransform(to, "scale(1) rotateX(0deg)")}` },
      ];
      // Going all the way back, the card stays above the fading dim until it lands.
      if (!goingIn && next === null) el.style.zIndex = "2";
      const anim = el.animate(keyframes, { duration: goingIn ? 620 : 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      anim.onfinish = anim.oncancel = () => void (el.style.zIndex = "");
    }
  };

  const step = (by: number) => {
    if (zoomed !== null && n > 1) zoomTo((zoomed + by + n) % n);
  };

  const close = () => {
    if (phase !== "open") return;
    setPhase("closing");
    setTimeout(() => {
      dialogRef.current?.close();
      setPhase("closed");
    }, CLOSE_MS);
  };

  const label = n > 1 ? `Peek at the ${n} pictures for “${title}”` : `Peek at the picture for “${title}”`;

  return (
    <>
      {variant === "thumb" ? (
        <button
          type="button"
          onClick={open}
          aria-label={label}
          title={n > 1 ? `Peek at the ${n} pictures` : "Peek at the picture"}
          className="group/peek relative size-14 shrink-0 cursor-pointer rounded-xl transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:rotate-[-3deg] focus-visible:ring-4 focus-visible:ring-gold/40 focus-visible:outline-none active:scale-95"
        >
          {/* A second card peeking out from behind when there are more. */}
          {n > 1 && (
            <span aria-hidden className="absolute inset-0 translate-x-1.5 -translate-y-1 rotate-6 rounded-xl border-[3px] border-white bg-cream shadow-[var(--shadow-soft)] ring-1 ring-gold/40" />
          )}
          {/* eslint-disable-next-line @next/next/no-img-element -- our own small, private image */}
          <img src={images[0]} alt="" className="relative size-full rounded-xl border-[3px] border-white object-cover shadow-[var(--shadow-soft)] ring-1 ring-gold/40" />
          <span className="absolute -right-1.5 -bottom-1.5 inline-flex size-6 items-center justify-center rounded-full bg-santa text-xs font-bold text-white shadow ring-2 ring-white">
            {n > 1 ? n : <Gift className="size-3.5" aria-hidden />}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={open}
          aria-label={label}
          className="group/peek mt-2 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-santa/25 bg-santa/5 px-3.5 text-sm font-bold text-santa transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:border-santa/45 hover:bg-santa/10 focus-visible:ring-4 focus-visible:ring-gold/40 focus-visible:outline-none active:scale-95"
        >
          <Gift className="size-4 transition-transform duration-300 ease-spring group-hover/peek:-rotate-12 group-hover/peek:scale-110" aria-hidden />
          Peek inside
          {n > 1 && <span className="rounded-full bg-santa px-1.5 text-xs text-white">{n}</span>}
        </button>
      )}
      {/* Every picture loads straight away (never lazily), so opening one wish's present
          makes no request of its own: request logs can't show who peeked at whose. */}
      {images.slice(variant === "thumb" ? 1 : 0).map((src) => (
        // eslint-disable-next-line @next/next/no-img-element -- preload only
        <img key={src} src={src} alt="" aria-hidden className="hidden" />
      ))}

      <dialog
        ref={dialogRef}
        aria-label={label}
        onCancel={(e) => {
          e.preventDefault();
          // Escape steps back: first out of the close-up, then out of the present.
          if (zoomed !== null) zoomTo(null);
          else close();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
        onClick={(e) => e.target === e.currentTarget && close()}
        className="gift-dialog m-auto overflow-visible bg-transparent p-0 text-left text-base leading-normal font-normal tracking-normal whitespace-normal text-ink normal-case"
      >
        {phase !== "closed" && (
          <div
            key={round}
            className={`gift-scene ${n > 1 ? "is-fan" : ""} ${phase === "closing" ? "is-closing" : ""} ${zoomed !== null ? "is-zoomed" : ""}`}
            onClick={(e) => e.target === e.currentTarget && close()}
          >
            <div className="gift-glow" aria-hidden />
            <div className="gift-sparks" aria-hidden>
              {SPARKS.map(([dx, dy], i) => (
                <span key={i} style={{ "--dx": `${dx}px`, "--dy": `${dy}px`, "--i": i } as React.CSSProperties} />
              ))}
            </div>

            <div className="gift-drop" aria-hidden>
              <div className="gift-sink">
                <div className="gift-shake">
                  <div className="gift-stage">
                    <div className="gift-body">
                      <span className="gift-face gift-front" />
                      <span className="gift-face gift-back" />
                      <span className="gift-face gift-right" />
                      <span className="gift-face gift-left" />
                      <span className="gift-face gift-bottom" />
                    </div>
                    <div className="gift-lid">
                      <span className="gift-lid-top" />
                      <span className="gift-lid-side gift-front" />
                      <span className="gift-lid-side gift-back" />
                      <span className="gift-lid-side gift-right" />
                      <span className="gift-lid-side gift-left" />
                      <span className="gift-bow">
                        <Bow />
                      </span>
                      <span className="gift-bow gift-bow-cross">
                        <Bow />
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Dims the box, glow and other cards while one is up close; a click on it steps back. */}
            <div className="gift-dim gift-cursor-wink" aria-hidden onClick={() => zoomTo(null)} />

            {images.map((src, i) => {
              const pose = poses[i] ?? CENTRE;
              const up = zoomed === i;
              const count = `${i + 1} of ${n}`;
              return (
                <figure
                  key={src}
                  ref={(el) => void (cardRefs.current[i] = el)}
                  className={`gift-photo ${ready ? "is-ready" : ""} ${up ? "is-zoomed" : ""}`}
                  style={{ "--x": `${pose.x}px`, "--y": `${pose.y}px`, "--r": `${pose.r}deg`, "--i": i } as React.CSSProperties}
                  // Cards behind the dim can't be reached while another is up close.
                  inert={zoomed !== null && !up}
                  onAnimationEnd={(e) => e.target === e.currentTarget && i === n - 1 && setReady(true)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own small, private image */}
                  <img
                    ref={(el) => void (imgRefs.current[i] = el)}
                    src={src}
                    alt={n > 1 ? `Picture ${i + 1} of ${n} for “${title}”` : `Picture for “${title}”`}
                    style={up ? bigSize : undefined}
                  />
                  <figcaption className="line-clamp-2 font-script text-2xl leading-tight text-pine">
                    {n === 1 ? title : up ? <>{title} <span className="whitespace-nowrap">· {count}</span></> : count}
                  </figcaption>
                  <FrameDecor first={i === 0} last={i === n - 1} />
                  {ready && (
                    <button
                      type="button"
                      onClick={() => zoomTo(up ? null : i)}
                      aria-label={
                        up ? (n > 1 ? "Back to all the pictures" : "Back to the present") : n > 1 ? `Look closer at picture ${i + 1} of ${n}` : "Look closer at the picture"
                      }
                      aria-pressed={up}
                      className={`gift-zoom absolute inset-0 rounded-[inherit] focus-visible:ring-4 focus-visible:ring-gold/60 focus-visible:outline-none ${up ? "gift-cursor-wink" : "gift-cursor-boop"}`}
                    >
                      <span className="gift-zoom-hint absolute top-2 right-2 inline-flex size-9 items-center justify-center rounded-full bg-pine/85 text-cream shadow-lg ring-2 ring-white/80">
                        {up ? <ZoomOut className="size-4.5" aria-hidden /> : <ZoomIn className="size-4.5" aria-hidden />}
                      </span>
                    </button>
                  )}
                </figure>
              );
            })}

            {zoomed !== null && n > 1 && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label="Previous picture" className="gift-nav gift-nav-prev">
                  <ChevronLeft className="size-6" aria-hidden />
                </button>
                <button type="button" onClick={() => step(1)} aria-label="Next picture" className="gift-nav gift-nav-next">
                  <ChevronRight className="size-6" aria-hidden />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={close}
              autoFocus
              aria-label="Close"
              className="gift-close inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-paper text-ink shadow-[var(--shadow-lift)] ring-1 ring-gold/40 transition duration-200 ease-out-soft hover:rotate-90 hover:text-santa focus-visible:ring-4 focus-visible:ring-gold/50 focus-visible:outline-none active:scale-90"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}

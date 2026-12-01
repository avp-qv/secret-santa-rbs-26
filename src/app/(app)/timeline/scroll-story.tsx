"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
// How far each frame moves towards the scroll position (lower = smoother, laggier).
const SMOOTH = 0.18;

type Progress = { p: number; q: number };

/**
 * Drives the timeline scenes from the scroll position. Each `[data-scene]`
 * gets two custom properties that the CSS turns into transforms:
 *   --p  0 → 1 as the scene rises from the bottom edge to the upper third
 *        (its "story": the book closes, presents land, the box opens);
 *   --q  0 → 1 over the whole time it is on screen (for the wheel's spin).
 * The root gets --line (how much of the rope is lit) and --line-y (px), measured
 * on the `[data-rope]` element if there is one.
 *
 * Only scenes near the viewport are measured. All reads happen before all
 * writes in one rAF, and values ease towards their target so wheel spins and
 * fast flicks stay smooth. Reduced motion skips all of it: the CSS defaults
 * show every scene in its finished state.
 */
export function ScrollStory({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.dataset.live = ""; // shows the travelling star

    const scenes = Array.from(root.querySelectorAll<HTMLElement>("[data-scene]"));
    // The rope can be shorter than the story (it ends at the finale badge).
    const rope = root.querySelector<HTMLElement>("[data-rope]") ?? root;
    const current = new Map<HTMLElement, Progress>();
    const visible = new Set<HTMLElement>();
    let line = 0;
    let frame = 0;

    const target = (r: DOMRect, vh: number): Progress => ({
      p: clamp01((vh - r.top) / (vh * 0.65)),
      q: clamp01((vh - r.top) / (vh + r.height)),
    });
    // The rope fills up to a point just below the middle of the screen. Over
    // the last stretch of the page that point slides down to the rope's end,
    // so the rope is always full once the page is scrolled to the bottom.
    const lineTarget = (r: DOMRect, vh: number) => {
      const base = vh * 0.55;
      const remaining = Math.max(0, document.documentElement.scrollHeight - window.scrollY - vh);
      const blend = clamp01(1 - remaining / (vh * 0.6));
      const endAtBottom = Math.max(base, r.bottom - remaining);
      return clamp01((base + (endAtBottom - base) * blend - r.top) / Math.max(1, r.height));
    };

    const write = (el: HTMLElement, v: Progress) => {
      el.style.setProperty("--p", v.p.toFixed(4));
      el.style.setProperty("--q", v.q.toFixed(4));
    };
    const writeLine = (height: number) => {
      root.style.setProperty("--line", line.toFixed(4));
      root.style.setProperty("--line-y", `${(line * height).toFixed(1)}px`);
    };

    // Snap everything to its real position first, so scenes below the fold
    // start "unplayed" and nothing animates on load.
    const vh0 = window.innerHeight;
    const rects = scenes.map((el) => el.getBoundingClientRect());
    const rootRect0 = rope.getBoundingClientRect();
    scenes.forEach((el, i) => {
      const v = target(rects[i], vh0);
      current.set(el, v);
      write(el, v);
    });
    line = lineTarget(rootRect0, vh0);
    writeLine(rootRect0.height);

    const tick = () => {
      frame = 0;
      const vh = window.innerHeight;
      // Read phase.
      const reads = [...visible].map((el) => [el, el.getBoundingClientRect()] as const);
      const rootRect = rope.getBoundingClientRect();
      // Write phase.
      let moving = false;
      for (const [el, r] of reads) {
        const t = target(r, vh);
        const c = current.get(el)!;
        c.p += (t.p - c.p) * SMOOTH;
        c.q += (t.q - c.q) * SMOOTH;
        if (Math.abs(t.p - c.p) < 0.001 && Math.abs(t.q - c.q) < 0.001) Object.assign(c, t);
        else moving = true;
        write(el, c);
      }
      const lt = lineTarget(rootRect, vh);
      line += (lt - line) * SMOOTH;
      if (Math.abs(lt - line) < 0.001) line = lt;
      else moving = true;
      writeLine(rootRect.height);
      if (moving) frame = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target as HTMLElement;
          if (e.isIntersecting) {
            visible.add(el);
          } else {
            visible.delete(el);
            // Left the screen mid-animation (a fast flick): jump to where it
            // belongs, so scrolling back doesn't replay from a stale state.
            const v = target(e.boundingClientRect, window.innerHeight);
            current.set(el, v);
            write(el, v);
          }
        }
        kick();
      },
      { rootMargin: "15% 0px" },
    );
    scenes.forEach((el) => io.observe(el));
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick, { passive: true });

    return () => {
      io.disconnect();
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className={`tl-story ${className}`}>
      {children}
    </div>
  );
}

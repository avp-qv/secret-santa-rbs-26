"use client";

import "./trailer.css";
import "../(app)/timeline/timeline.css";
import { useLayoutEffect, useRef } from "react";
import { ChevronDown, Lock, Plus, Send, Sparkles, Star } from "lucide-react";
import { ChristmasTree } from "@/components/festive/christmas-tree";
import { Snowfall, StringLights, TreeLogo } from "@/components/festive/effects";
import { SleighTeam } from "@/components/festive/santa-loader";
import { SceneArt } from "../(app)/timeline/scenes";

// ------------------------------------------------------------------ engine
//
// One clock drives everything, so the film plays the same live and when it is
// rendered frame by frame (?record=1 exposes window.__trailer.seek(t)).
//   data-scene="a b"         scene on screen from a to b seconds (cross-fades, sets --s)
//   data-v="--k a b [ease]"  sets a custom property 0 → 1 between a and b (";"-separated)
//   data-type="a b"          types data-text out between a and b
//   data-count="a b n"       counts up to n
//   data-cursor='[...]'      a mouse pointer moving between [data-anchor] targets
// Every CSS animation on the page (snow, lights, reindeer) is also seeked to t.

const W = 1920;
const H = 1080;
const DURATION = 55;
const FADE = 0.8;

const EASE = {
  lin: (x: number) => x,
  smooth: (x: number) => x * x * (3 - 2 * x),
  out: (x: number) => 1 - (1 - x) ** 3,
  bump: (x: number) => Math.sin(Math.PI * x),
};
type Ease = keyof typeof EASE;
type Key = { t: number; at?: string; x?: number; y?: number; dx?: number; dy?: number; click?: boolean };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const progress = (t: number, a: number, b: number) => (b <= a ? (t >= a ? 1 : 0) : clamp01((t - a) / (b - a)));
const nums = (s: string) => s.trim().split(/\s+/).map(Number);

function offsetIn(el: HTMLElement, container: HTMLElement) {
  let x = 0;
  let y = 0;
  for (let n: HTMLElement | null = el; n && n !== container; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return { x, y };
}

function createEngine(stage: HTMLElement) {
  const scenes = [...stage.querySelectorAll<HTMLElement>("[data-scene]")].map((el) => {
    const [a, b] = nums(el.dataset.scene!);
    return { el, a, b };
  });
  const tracks = [...stage.querySelectorAll<HTMLElement>("[data-v]")].map((el) => ({
    el,
    list: el
      .dataset.v!.split(";")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const [name, a, b, e = "smooth"] = s.split(/\s+/);
        return { name, a: Number(a), b: Number(b), ease: EASE[e as Ease] };
      }),
  }));
  const typers = [...stage.querySelectorAll<HTMLElement>("[data-type]")].map((el) => {
    const [a, b] = nums(el.dataset.type!);
    return { el, a, b, text: el.dataset.text ?? "" };
  });
  const counters = [...stage.querySelectorAll<HTMLElement>("[data-count]")].map((el) => {
    const [a, b, n] = nums(el.dataset.count!);
    return { el, a, b, n };
  });
  const cursors = [...stage.querySelectorAll<HTMLElement>("[data-cursor]")].map((el) => ({
    el,
    cam: el.closest<HTMLElement>(".tr-cam")!,
    keys: JSON.parse(el.dataset.cursor!) as Key[],
  }));

  const point = (k: Key, cam: HTMLElement): [number, number] => {
    const target = k.at ? cam.querySelector<HTMLElement>(`[data-anchor="${k.at}"]`) : null;
    if (!target) return [k.x ?? 0, k.y ?? 0];
    const o = offsetIn(target, cam);
    return [o.x + target.offsetWidth / 2 + (k.dx ?? 0), o.y + target.offsetHeight / 2 + (k.dy ?? 0)];
  };

  return function seek(t: number) {
    for (const s of scenes) {
      const vis = Math.min(clamp01((t - s.a) / FADE), clamp01((s.b - t) / FADE));
      s.el.style.opacity = vis.toFixed(3);
      s.el.style.visibility = vis > 0 ? "visible" : "hidden";
      s.el.style.setProperty("--s", progress(t, s.a, s.b).toFixed(4));
    }
    for (const { el, list } of tracks) {
      for (const tr of list) el.style.setProperty(tr.name, tr.ease(progress(t, tr.a, tr.b)).toFixed(4));
    }
    for (const ty of typers) {
      const text = ty.text.slice(0, Math.round(ty.text.length * progress(t, ty.a, ty.b)));
      if (ty.el.textContent !== text) ty.el.textContent = text;
    }
    for (const c of counters) {
      const text = String(Math.round(c.n * EASE.out(progress(t, c.a, c.b))));
      if (c.el.textContent !== text) c.el.textContent = text;
    }
    for (const c of cursors) {
      const { keys } = c;
      const next = keys.findIndex((k) => k.t > t);
      let x: number;
      let y: number;
      if (next === -1) [x, y] = point(keys[keys.length - 1], c.cam);
      else if (next === 0) [x, y] = point(keys[0], c.cam);
      else {
        const a = keys[next - 1];
        const b = keys[next];
        const p = EASE.smooth(progress(t, a.t, b.t));
        const [ax, ay] = point(a, c.cam);
        const [bx, by] = point(b, c.cam);
        x = ax + (bx - ax) * p;
        y = ay + (by - ay) * p;
      }
      let click = 0;
      for (const k of keys) if (k.click) click = Math.max(click, EASE.bump(clamp01((t - k.t) / 0.45)) * (t >= k.t && t <= k.t + 0.45 ? 1 : 0));
      c.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      c.el.style.setProperty("--c", click.toFixed(3));
    }
    for (const an of document.getAnimations()) {
      if (an.playState !== "paused") an.pause();
      an.currentTime = t * 1000;
    }
  };
}

// ------------------------------------------------------------------ building blocks

function Scene({ at, children }: { at: [number, number]; children: React.ReactNode }) {
  return (
    <div data-scene={`${at[0]} ${at[1]}`} className="absolute inset-0" style={{ opacity: 0, visibility: "hidden" }}>
      <div className="tr-cam absolute inset-0">{children}</div>
    </div>
  );
}

function Chapter({ step, title, body, at, className = "" }: { step: string; title: string; body: string; at: number; className?: string }) {
  return (
    <div className={`absolute ${className}`}>
      <p data-v={`--k ${at} ${at + 0.8} out`} className="tr-rise text-[24px] font-bold tracking-[0.35em] text-gold uppercase">
        {step}
      </p>
      <h2 data-v={`--k ${at + 0.2} ${at + 1.1} out`} className="tr-rise mt-3 max-w-[720px] font-script text-[104px] leading-[0.95] text-cream">
        {title}
      </h2>
      <p data-v={`--k ${at + 0.5} ${at + 1.4} out`} className="tr-rise mt-6 max-w-[600px] text-[30px] leading-snug font-medium text-cream/80">
        {body}
      </p>
    </div>
  );
}

const NAV = ["Home", "My mission", "Wishlists", "Messages", "Team Dinner"];

function AppWindow({ path, active, at, className, children }: { path: string; active: string; at: number; className: string; children: React.ReactNode }) {
  return (
    <div
      data-v={`--k ${at} ${at + 1} out`}
      className={`tr-pop absolute overflow-hidden rounded-[30px] bg-cream shadow-[0_50px_120px_-20px_rgba(0,0,0,0.75)] ring-1 ring-white/15 ${className}`}
    >
      <div className="flex h-12 items-center gap-2 bg-[#ece4d4] px-5">
        <span className="size-3.5 rounded-full bg-[#e0434a]" />
        <span className="size-3.5 rounded-full bg-[#f2c14e]" />
        <span className="size-3.5 rounded-full bg-[#4fb286]" />
        <span className="mx-auto flex items-center gap-2 rounded-full bg-white/80 px-6 py-1 text-[15px] font-semibold text-muted">
          <Lock className="size-3.5" aria-hidden /> rbs-secret-santa{path}
        </span>
      </div>
      <div className="relative flex items-center gap-3 bg-gradient-to-b from-pine-deep to-pine px-6 py-3 text-cream">
        <span className="inline-flex size-11 items-center justify-center rounded-xl bg-white/10">
          <TreeLogo className="size-8" />
        </span>
        <span className="leading-none">
          <span className="block font-script text-[30px]">Secret Santa</span>
          <span className="block text-[11px] font-bold tracking-[0.2em] text-gold uppercase">RBS · 2026</span>
        </span>
        <span className="ml-auto flex gap-1">
          {NAV.map((n) => (
            <span key={n} className={`rounded-xl px-3 py-2 text-[15px] font-semibold ${n === active ? "bg-white/10 text-gold" : "text-cream/80"}`}>
              {n}
            </span>
          ))}
        </span>
      </div>
      <StringLights count={30} className="-mt-1" />
      <div className="relative px-8 pt-3 pb-8">{children}</div>
    </div>
  );
}

function Cursor({ keys, show }: { keys: Key[]; show: string }) {
  return (
    <div data-cursor={JSON.stringify(keys)} className="pointer-events-none absolute top-0 left-0 z-30">
      <div data-v={show} className="tr-span relative">
        <span className="tr-ring absolute top-0 left-0 size-16 rounded-full border-4 border-gold/90 bg-gold/20" />
        <svg viewBox="0 0 24 24" className="relative size-11 drop-shadow-[0_6px_10px_rgba(0,0,0,0.45)]">
          <path d="M3 2 L3 20 L8 15.5 L11.5 22 L14.5 20.6 L11 14 L18 14 Z" fill="#fffdf8" stroke="#2b2118" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}

/** Timeline artwork, driven by --p / --q like on the Timeline page. */
function Art({ kind, v, className }: { kind: Parameters<typeof SceneArt>[0]["kind"]; v: string; className: string }) {
  return (
    <div data-v={v} className={`tl-scene absolute ${className}`}>
      <SceneArt kind={kind} />
    </div>
  );
}

// ------------------------------------------------------------------ the film

export function Trailer() {
  const stage = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const st = stage.current!;
    const seek = createEngine(st);
    const isRecord = new URLSearchParams(window.location.search).has("record");
    if (isRecord && controls.current) controls.current.hidden = true;
    // The dev-tools badge must not end up in the film.
    if (isRecord) document.querySelectorAll("nextjs-portal").forEach((n) => n.remove());

    const fit = () => {
      const s = Math.min(window.innerWidth / W, window.innerHeight / H);
      st.style.transform = `translate(-50%, -50%) scale(${s})`;
    };
    fit();
    window.addEventListener("resize", fit);

    if (isRecord) {
      seek(0);
      (window as unknown as { __trailer: unknown }).__trailer = { seek, duration: DURATION };
      return () => window.removeEventListener("resize", fit);
    }

    // Live playback: loops; Space pauses, R restarts, arrows skip 2 s.
    let start = performance.now();
    let pausedAt: number | null = null;
    let raf = 0;
    const now = () => (pausedAt ?? (performance.now() - start) / 1000) % DURATION;
    const loop = () => {
      const t = now();
      seek(t);
      if (bar.current) bar.current.style.transform = `scaleX(${(t / DURATION).toFixed(4)})`;
      raf = requestAnimationFrame(loop);
    };
    const onKey = (e: KeyboardEvent) => {
      const t = now();
      if (e.key === " ") {
        e.preventDefault();
        if (pausedAt === null) pausedAt = t;
        else {
          start = performance.now() - pausedAt * 1000;
          pausedAt = null;
        }
      } else if (e.key === "r" || e.key === "R") {
        start = performance.now();
        if (pausedAt !== null) pausedAt = 0;
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const to = Math.min(DURATION - 0.01, Math.max(0, t + (e.key === "ArrowRight" ? 2 : -2)));
        if (pausedAt !== null) pausedAt = to;
        else start = performance.now() - to * 1000;
      }
    };
    window.addEventListener("keydown", onKey);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="tr-root fixed inset-0 z-[100] overflow-hidden bg-black text-ink select-none">
      <div ref={stage} className="absolute top-1/2 left-1/2 overflow-hidden" style={{ width: W, height: H }}>
        {/* ---------------------------------------------------- persistent sky */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#06110b] via-pine-deep to-[#1d3a2c]" />
        <div className="tr-leak absolute -top-60 -left-40 size-[900px] rounded-full bg-gold/12 blur-[120px]" />
        <div className="tr-leak absolute -right-60 -bottom-80 size-[1000px] rounded-full bg-santa/18 blur-[140px]" style={{ animationDelay: "-9s" }} />
        <Snowfall count={70} />

        {/* ---------------------------------------------------- 0 · cold open */}
        <Scene at={[0, 6]}>
          <Moon />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <p data-v="--k 0.9 2.4 out" className="tr-rise font-script text-[150px] leading-none text-cream">
              This December
            </p>
            <p data-v="--k 2.3 3.6 out" className="tr-rise mt-6 text-[42px] font-semibold tracking-wide text-cream/80">
              the whole RBS team shares one big secret…
            </p>
          </div>
        </Scene>

        {/* ---------------------------------------------------- 1 · title */}
        <Scene at={[5.4, 11.6]}>
          <Moon />
          <div data-v="--k 5.6 9.9 lin; --arc 5.6 9.9 bump" className="tr-sleigh absolute top-[250px] left-0 w-[860px]">
            <div className="absolute top-[58%] right-[86%] h-2 w-[1100px] rounded-full bg-gradient-to-l from-gold/80 via-gold/25 to-transparent blur-[3px]" />
            <svg viewBox="40 36 300 120" className="relative w-full overflow-visible drop-shadow-[0_20px_30px_rgba(0,0,0,0.45)]">
              <SleighTeam />
            </svg>
          </div>
          <div className="absolute inset-x-0 top-[430px] text-center">
            <h1 data-v="--k 7.6 9.2 out" className="tr-title font-script text-[220px] leading-none text-cream">
              RBS Secret Santa
            </h1>
            <p data-v="--k 8.6 9.6 out" className="tr-rise mt-2 text-[44px] font-bold tracking-[0.6em] text-gold">
              2026
            </p>
            <p data-v="--k 9.3 10.3 out" className="tr-rise mt-6 text-[34px] font-medium text-cream/80">
              One team. One secret. A sleigh full of gifts.
            </p>
          </div>
        </Scene>

        {/* ---------------------------------------------------- 2 · wishlist */}
        <Scene at={[11, 19.4]}>
          <Chapter at={11.4} step="Step 1" title="Write your wish" body="Add up to three wishes. Your Secret Santa shops from them — and you'll never know who that is." className="top-[230px] left-[130px]" />
          <Art kind="wishlist" v="--p 12 15.5" className="bottom-[110px] left-[150px] w-[420px] opacity-90" />
          <AppWindow at={11.3} path="/wishlist" active="Wishlists" className="top-[150px] left-[760px] w-[1040px]">
            <div className="rounded-3xl border border-gold/35 bg-paper p-7 shadow-[var(--shadow-soft)]">
              <div className="flex items-baseline justify-between">
                <h3 className="font-script text-[46px] leading-none text-pine">Add your wish</h3>
                <span className="relative text-[17px] font-semibold text-muted">
                  <span data-v="--k 17.5 17.6 lin" className="tr-unfade">
                    3 of 3 left
                  </span>
                  <span data-v="--k 17.5 17.6 lin" className="tr-fade absolute top-0 right-0 whitespace-nowrap">
                    2 of 3 left
                  </span>
                </span>
              </div>
              <div className="mt-5 grid grid-cols-[1fr_280px] items-end gap-4">
                <div>
                  <p className="mb-2 text-[17px] font-semibold">Your wish</p>
                  <div data-anchor="wish-input" className="relative flex h-14 items-center rounded-xl border-2 border-pine/60 bg-white px-4 text-[21px] ring-4 ring-gold/25">
                    <span data-v="--k 12.95 13 lin" className="tr-unfade absolute left-4 text-muted/70">
                      e.g. A good paperback thriller
                    </span>
                    <span data-v="--k 17.2 17.3 lin" className="tr-unfade">
                      <span data-type="13 14.6" data-text="A cosy winter hoodie" />
                    </span>
                    <span data-v="--k 12.7 12.8 lin" className="tr-fade">
                      <span className="tr-caret ml-0.5 inline-block h-7 w-[3px] translate-y-1 bg-pine" />
                    </span>
                  </div>
                </div>
                <div className="relative">
                  <p className="mb-2 text-[17px] font-semibold">How much do you want it?</p>
                  <div data-anchor="select" className="relative flex h-14 items-center justify-between rounded-xl border border-muted/30 bg-white px-4 text-[21px]">
                    <span className="relative">
                      <span data-v="--k 16 16.1 lin" className="tr-unfade">
                        Nice to have
                      </span>
                      <span data-v="--k 16 16.1 lin" className="tr-fade absolute top-0 left-0 whitespace-nowrap font-semibold text-santa">
                        Would love
                      </span>
                    </span>
                    <ChevronDown className="size-5 text-muted" aria-hidden />
                  </div>
                  <div
                    data-v="--open 15 15.25 out; --close 16 16.2 lin"
                    className="tr-select-list absolute top-full right-0 left-0 z-10 mt-2 rounded-2xl border border-gold/40 bg-paper p-2 shadow-[var(--shadow-lift)]"
                  >
                    {[
                      ["Would love", "Top of my list"],
                      ["Nice to have", "I'd be happy to get it"],
                      ["Just an idea", "If my Santa is stuck"],
                    ].map(([label, hint], i) => (
                      <div
                        key={label}
                        data-anchor={i === 0 ? "opt-love" : undefined}
                        data-v={i === 0 ? "--hl 15.45 15.65 lin" : undefined}
                        className={`flex items-center justify-between rounded-xl px-3 py-2 ${i === 0 ? "tr-hl" : ""}`}
                      >
                        <span>
                          <span className={`block text-[18px] ${i === 1 ? "font-bold text-pine" : "font-semibold"}`}>{label}</span>
                          <span className="block text-[14px] text-muted">{hint}</span>
                        </span>
                        {i === 1 && <span className="text-santa">✓</span>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div
                data-anchor="add-btn"
                data-v="--press 16.75 17.15 bump"
                className="tr-press mt-6 inline-flex h-14 items-center gap-2 rounded-xl bg-santa px-7 text-[20px] font-semibold text-white shadow-[var(--shadow-soft)]"
              >
                <Plus className="size-5" aria-hidden /> Add to my wishlist
              </div>
            </div>
            <div data-v="--k 17.3 17.9 out" className="tr-pop mt-5 flex items-center gap-4 rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)]">
              <span className="inline-flex size-11 items-center justify-center rounded-full bg-pine text-[18px] font-bold text-cream">1</span>
              <span className="text-[22px] font-semibold">A cosy winter hoodie</span>
              <span className="rounded-full bg-santa/10 px-3 py-1 text-[15px] font-bold text-santa">Would love</span>
              <Sparkles className="ml-auto size-6 text-gold" aria-hidden />
            </div>
          </AppWindow>
          <Cursor
            show="--k 11.9 12.2 lin"
            keys={[
              { t: 11.9, x: 1500, y: 1100 },
              { t: 12.6, at: "wish-input", dx: -150, dy: 6, click: true },
              { t: 14.6, at: "wish-input", dx: -130, dy: 10 },
              { t: 15.0, at: "select", dx: 40, click: true },
              { t: 15.45, at: "opt-love", dx: 30 },
              { t: 15.85, at: "opt-love", dx: 34, click: true },
              { t: 16.7, at: "add-btn", dx: 30, click: true },
              { t: 18.4, at: "add-btn", dx: 260, dy: 120 },
            ]}
          />
        </Scene>

        {/* ---------------------------------------------------- 3 · the draw */}
        <Scene at={[18.8, 27]}>
          <Art kind="draw" v="--p 19.9 21.6 lin; --q 19.9 25 out" className="top-[150px] left-[150px] w-[780px]" />
          <div
            data-anchor="spin-btn"
            data-v="--press 19.55 19.95 bump"
            className="tr-press absolute top-[790px] left-[390px] inline-flex h-[72px] items-center gap-3 rounded-2xl bg-santa px-10 text-[26px] font-bold text-white shadow-[0_18px_40px_-12px_rgba(164,22,26,0.8)]"
          >
            <Sparkles className="size-7" aria-hidden /> Spin the wheel
          </div>
          <div data-v="--k 25 25.7 out" className="tr-pop absolute top-[270px] left-[270px] w-[540px] rounded-[32px] border border-gold/40 bg-paper p-9 text-center shadow-[0_40px_90px_-20px_rgba(0,0,0,0.7)]">
            <p className="text-[18px] font-bold tracking-[0.3em] text-gold-ink uppercase">Your Child is…</p>
            <p className="mt-4 font-script text-[78px] leading-none text-pine blur-[14px]">A. Teammate</p>
            <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-pine/10 px-4 py-2 text-[18px] font-bold text-pine">
              <Lock className="size-4" aria-hidden /> Only you can see this
            </p>
            <p className="mt-4 text-[20px] text-muted">Your mission: make their Christmas.</p>
          </div>
          {[
            { l: 230, t: 250, d: 25.3 },
            { l: 780, t: 230, d: 25.5 },
            { l: 820, t: 660, d: 25.7 },
            { l: 240, t: 680, d: 25.9 },
          ].map((s, i) => (
            <Star key={i} data-v={`--k ${s.d} ${s.d + 0.5} out`} className="tr-pop absolute size-10 fill-gold text-gold" style={{ left: s.l, top: s.t }} aria-hidden />
          ))}
          <Chapter at={19.2} step="Step 2" title="Spin to meet your Child" body="One spin each. The draw is random, encrypted and secret: nobody can browse who has whom — not even the admins." className="top-[250px] left-[1100px]" />
          <Cursor
            show="--k 18.9 19.2 lin"
            keys={[
              { t: 18.9, x: 1100, y: 1100 },
              { t: 19.55, at: "spin-btn", dx: 60, dy: 6, click: true },
              { t: 21.2, at: "spin-btn", dx: 420, dy: 150 },
            ]}
          />
        </Scene>

        {/* ---------------------------------------------------- 4 · messages */}
        <Scene at={[26.4, 33.6]}>
          <Chapter at={26.8} step="Step 3" title="Send secret notes" body="Chat with your Santa and your Child, completely anonymously. Drop hints, ask questions, keep it mysterious." className="top-[250px] left-[130px]" />
          <AppWindow at={26.7} path="/messages" active="Messages" className="top-[150px] left-[800px] w-[1000px]">
            <div className="flex gap-2 rounded-2xl border border-gold/40 bg-paper p-1.5 text-[17px] font-bold">
              <span className="rounded-xl bg-pine px-5 py-2.5 text-cream">With your Santa</span>
              <span className="px-5 py-2.5 text-muted">With your Child</span>
            </div>
            <div className="mt-5 flex h-[330px] flex-col gap-4 rounded-3xl border border-gold/30 bg-paper p-6">
              <Bubble side="left" v="--k 27.5 28 out" text="Hi! Any hints for your Secret Santa?" />
              <Bubble side="right" v="--k 29.7 30.1 out" text="Mystery novels and dark chocolate, please!" />
              <div className="relative">
                <div data-v="--k 30.4 30.6 lin; --x 31.25 31.35 lin" className="tr-span absolute top-0 left-0 flex gap-2 rounded-3xl rounded-bl-md border border-gold/40 bg-white px-5 py-4">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="tr-dot size-2.5 rounded-full bg-muted" style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </div>
                <Bubble side="left" v="--k 31.3 31.8 out" text="Noted. Your secret is safe with me." />
              </div>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <div data-anchor="composer" className="flex h-16 flex-1 items-center rounded-2xl border border-muted/30 bg-white px-5 text-[20px]">
                <span data-v="--k 29.6 29.7 lin" className="tr-unfade">
                  <span data-type="28.2 29.3" data-text="Mystery novels and dark chocolate, please!" />
                </span>
                <span data-v="--k 28 28.1 lin; --x 29.6 29.7 lin" className="tr-span">
                  <span className="tr-caret ml-0.5 inline-block h-6 w-[3px] translate-y-1 bg-pine" />
                </span>
              </div>
              <div data-anchor="send" data-v="--press 29.45 29.85 bump" className="tr-press inline-flex size-16 items-center justify-center rounded-2xl bg-santa text-white shadow-[var(--shadow-soft)]">
                <Send className="size-7" aria-hidden />
              </div>
            </div>
            <p className="mt-4 flex items-center gap-2 text-[16px] font-semibold text-muted">
              <Lock className="size-4" aria-hidden /> No names attached. Messages are encrypted.
            </p>
          </AppWindow>
          <Cursor
            show="--k 27.4 27.7 lin; --x 30.4 30.7 lin"
            keys={[
              { t: 27.4, x: 1400, y: 1100 },
              { t: 28.0, at: "composer", dx: -200, click: true },
              { t: 29.0, at: "composer", dx: -160, dy: 14 },
              { t: 29.45, at: "send", dx: 6, dy: 4, click: true },
              { t: 30.6, at: "send", dx: 160, dy: 140 },
            ]}
          />
        </Scene>

        {/* ---------------------------------------------------- 5 · dinner */}
        <Scene at={[33, 39.6]}>
          <AppWindow at={33.3} path="/dinner" active="Team Dinner" className="top-[170px] left-[130px] w-[900px]">
            <div className="rounded-3xl border border-gold/35 bg-paper p-7 shadow-[var(--shadow-soft)]">
              <h3 className="font-script text-[46px] leading-none text-pine">Where shall we eat?</h3>
              <ul className="mt-6 space-y-5">
                {[
                  { label: "Biryani House", n: 9, mine: true },
                  { label: "Rooftop Grill", n: 6 },
                  { label: "Pizza Night", n: 4 },
                ].map((o, i) => (
                  <li key={o.label}>
                    <div className="flex items-baseline justify-between text-[21px]">
                      <span className={`font-semibold ${o.mine ? "text-santa" : ""}`}>
                        {o.label}
                        {o.mine && <span className="ml-3 text-[15px] font-bold">your vote</span>}
                      </span>
                      <span className="text-muted tabular-nums">
                        <span data-count={`${34.4 + i * 0.3} ${36.2 + i * 0.3} ${o.n}`}>0</span> votes
                      </span>
                    </div>
                    <div className="mt-2 h-4 overflow-hidden rounded-full bg-gold/20">
                      <div
                        data-v={`--k ${34.4 + i * 0.3} ${36.2 + i * 0.3} out`}
                        className={`tr-bar h-full w-full rounded-full ${i === 0 ? "bg-gradient-to-r from-santa to-gold" : "bg-pine/70"}`}
                        style={{ "--w": (o.n / 9).toFixed(3) } as React.CSSProperties}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-[17px] text-muted">19 votes so far · counts only, nobody sees who voted for what</p>
            </div>
          </AppWindow>
          <Chapter at={33.4} step="Step 4" title="Pick the team dinner" body="Vote for where the whole team celebrates together. One vote each, results live." className="top-[180px] left-[1130px]" />
          <Art kind="dinner" v="--p 34.6 36.8" className="top-[590px] left-[1150px] w-[420px]" />
        </Scene>

        {/* ---------------------------------------------------- 6 · reveal */}
        <Scene at={[39, 46]}>
          <Chapter at={39.4} step="Step 5" title="The Big Reveal" body="Gifts are opened, and at last everyone finds out who their Secret Santa was." className="top-[260px] left-[130px]" />
          <Art kind="reveal" v="--p 40 43.4" className="top-[180px] left-[860px] w-[920px]" />
        </Scene>

        {/* ---------------------------------------------------- 7 · finale */}
        <Scene at={[45.4, 55]}>
          <div className="absolute top-[110px] left-1/2 size-[700px] -translate-x-1/2 rounded-full bg-gold/25 blur-[110px]" />
          <div data-v="--k 45.6 47 out" className="tr-pop absolute top-[120px] left-1/2 w-[360px] -translate-x-1/2">
            <ChristmasTree />
          </div>
          <div className="absolute inset-x-0 top-[600px] flex items-center justify-center gap-8 font-script text-[80px] leading-none text-cream">
            <span data-v="--k 46.6 47.4 out" className="tr-rise">Make a wish.</span>
            <span data-v="--k 47.3 48.1 out" className="tr-rise text-gold">Spin the wheel.</span>
            <span data-v="--k 48 48.8 out" className="tr-rise">Keep the secret.</span>
          </div>
          <div data-v="--k 49.3 50.5 out" className="tr-rise absolute inset-x-0 top-[750px] flex flex-col items-center">
            <div className="flex items-center gap-4">
              <span className="inline-flex size-16 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-gold/40">
                <TreeLogo className="size-11" />
              </span>
              <span className="font-script text-[72px] leading-none text-cream">RBS Secret Santa 2026</span>
            </div>
          </div>
        </Scene>

        {/* ---------------------------------------------------- lens: vignette, letterbox, fades */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.55))]" />
        <div className="absolute inset-x-0 top-[84px]">
          <StringLights count={40} />
        </div>
        <div className="absolute inset-x-0 top-0 h-[84px] bg-black" />
        <div className="absolute inset-x-0 bottom-0 h-[84px] bg-black" />
        <div data-v="--fi 0 1.4 lin; --fo 53.6 55 lin" className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: "calc(1 - var(--fi, 0) + var(--fo, 0))" }} />
      </div>

      <div ref={controls} className="absolute inset-x-0 bottom-0 p-3">
        <div className="h-1 overflow-hidden rounded-full bg-white/15">
          <div ref={bar} className="h-full origin-left rounded-full bg-gold" style={{ transform: "scaleX(0)" }} />
        </div>
        <p className="mt-2 text-center text-xs text-white/50">Space: pause · R: restart · ← →: skip</p>
      </div>
    </div>
  );
}

function Moon() {
  return (
    <div className="absolute top-[150px] right-[220px]">
      <div className="absolute -inset-24 rounded-full bg-[#fff4d6]/20 blur-3xl" />
      <div className="relative size-40 rounded-full bg-[#fff4d6] shadow-[0_0_80px_20px_rgba(255,244,214,0.35)]">
        <span className="absolute top-8 left-9 size-7 rounded-full bg-[#efe2bd]" />
        <span className="absolute right-10 bottom-10 size-5 rounded-full bg-[#efe2bd]" />
      </div>
    </div>
  );
}

function Bubble({ side, v, text }: { side: "left" | "right"; v: string; text: string }) {
  const left = side === "left";
  return (
    <div data-v={v} className={`tr-pop flex ${left ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[75%] rounded-3xl px-5 py-3.5 text-[20px] ${
          left ? "rounded-bl-md border border-gold/40 bg-white text-ink" : "rounded-br-md bg-pine text-cream"
        }`}
      >
        {left && <span className="mb-1 block text-[13px] font-bold tracking-wider text-gold-ink uppercase">Anonymous</span>}
        {text}
      </div>
    </div>
  );
}

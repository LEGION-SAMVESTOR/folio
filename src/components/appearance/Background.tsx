"use client";
// Animated page backgrounds. One fixed layer behind the whole app (z-index -1, no pointer
// events). Animations pause while the tab is hidden and freeze under prefers-reduced-motion.
// The night sky is a port of Ledger's starfield (Desktop/timesheet/app.js).
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Prefs, StarCfg } from "@/lib/appearance";

type Bg = Prefs["background"];

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setReduced(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);
  return reduced;
}

function usePageHidden() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const read = () => setHidden(document.hidden);
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, []);
  return hidden;
}

export function Background({ bg, dark }: { bg: Bg; dark: boolean }) {
  const hidden = usePageHidden();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (bg.kind === "none") return null;
  return (
    <div className="fx-bg no-print" aria-hidden data-kind={bg.kind} data-scheme={dark ? "dark" : "light"} data-paused={hidden ? "" : undefined}>
      {bg.kind === "image" && bg.image && (<><div className="fx-image" /><div className="fx-dim" /></>)}
      {bg.kind === "gradient" && <div className="fx-gradient" />}
      {bg.kind === "aurora" && <div className="fx-aurora"><i /><i /><i /></div>}
      {bg.kind === "grain" && <div className="fx-grain" />}
      {bg.kind === "particles" && mounted && <Particles intensity={bg.intensity} paused={hidden} reduced={reduced} />}
      {bg.kind === "stars" && mounted && <NightSky cfg={bg.stars} paused={hidden} reduced={reduced} />}
    </div>
  );
}

/* ------------------------------------------------------------------ particles */

function Particles({ intensity, paused, reduced }: { intensity: number; paused: boolean; reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const g = cv.getContext("2d");
    if (!g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = 0, h = 0;
    const size = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    const n = Math.round((Math.min(140, (w * h) / 16000) * intensity) / 100);
    const pts = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 0.6 + Math.random() * 1.8,
      vx: (Math.random() - 0.5) * 0.12, vy: -0.05 - Math.random() * 0.18, a: 0.25 + Math.random() * 0.55, p: Math.random() * Math.PI * 2,
    }));
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--accent").trim() || "#d9622b";
    const fg = css.getPropertyValue("--fg").trim() || "#888";
    const draw = (t: number) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i];
        g.globalAlpha = q.a * (0.7 + 0.3 * Math.sin(t / 1400 + q.p));
        g.fillStyle = i % 4 === 0 ? accent : fg;
        g.beginPath(); g.arc(q.x, q.y, q.r, 0, Math.PI * 2); g.fill();
      }
      // faint threads between close neighbours
      g.lineWidth = 0.5; g.strokeStyle = fg;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y, d2 = dx * dx + dy * dy;
        if (d2 < 9000) { g.globalAlpha = 0.08 * (1 - d2 / 9000); g.beginPath(); g.moveTo(pts[i].x, pts[i].y); g.lineTo(pts[j].x, pts[j].y); g.stroke(); }
      }
      g.globalAlpha = 1;
    };
    const step = () => {
      for (const q of pts) {
        q.x += q.vx; q.y += q.vy;
        if (q.y < -5) { q.y = h + 5; q.x = Math.random() * w; }
        if (q.x < -5) q.x = w + 5; else if (q.x > w + 5) q.x = -5;
      }
    };
    let raf = 0;
    const loop = (t: number) => { step(); draw(t); raf = requestAnimationFrame(loop); };
    if (reduced || paused) draw(0); else raf = requestAnimationFrame(loop);
    const onResize = () => { size(); draw(0); };
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); };
  }, [intensity, paused, reduced]);
  return <canvas ref={ref} className="fx-particles" />;
}

/* ------------------------------------------------------------------ night sky */

// days since a known new moon, folded into the 29.53-day synodic month
export function moonPhase(d = new Date()) {
  const synodic = 29.530588853;
  const known = Date.UTC(2000, 0, 6, 18, 14); // new moon, 6 Jan 2000
  const days = (d.getTime() - known) / 86400000;
  let p = (days % synodic) / synodic;
  if (p < 0) p += 1;
  return p; // 0 new · .25 first quarter · .5 full · .75 last
}
export function moonName(p: number) {
  if (p < 0.02 || p > 0.98) return "New moon";
  if (p < 0.23) return "Waxing crescent";
  if (p < 0.27) return "First quarter";
  if (p < 0.48) return "Waxing gibbous";
  if (p < 0.52) return "Full moon";
  if (p < 0.73) return "Waning gibbous";
  if (p < 0.77) return "Last quarter";
  return "Waning crescent";
}

function Moon() {
  const p = moonPhase();
  const lit = (1 - Math.cos(2 * Math.PI * p)) / 2; // illuminated fraction
  const rx = Math.abs(1 - 2 * lit).toFixed(4);
  const bulge = lit > 0.5 ? 1 : 0;
  const waning = p > 0.5; // lit side flips after full
  return (
    <div className="moon" title={`${moonName(p)} · ${Math.round(lit * 100)}% lit`}>
      <svg viewBox="-1.08 -1.08 2.16 2.16" className="moonsvg">
        <defs>
          <radialGradient id="fxMoonGlow" cx="50%" cy="50%" r="50%">
            <stop offset="55%" stopColor="rgba(226,238,255,.30)" />
            <stop offset="100%" stopColor="rgba(226,238,255,0)" />
          </radialGradient>
        </defs>
        <circle r="1.09" fill="url(#fxMoonGlow)" />
        <circle r="1" fill="#2b3242" />
        <g transform={`scale(${waning ? -1 : 1},1)`}>
          <path d={`M0,-1 A1,1 0 0,1 0,1 A${rx},1 0 0,${bulge} 0,-1 Z`} fill="#eef3ff" />
        </g>
        <g className="craters">
          <circle cx="-.34" cy="-.28" r=".17" /><circle cx=".22" cy=".34" r=".22" />
          <circle cx=".38" cy="-.42" r=".11" /><circle cx="-.12" cy=".52" r=".09" />
        </g>
      </svg>
    </div>
  );
}

// a few small patterns, drawn as joined dots and breathed in and out
const CONSTELLATIONS = [
  { pts: [[8, 52], [26, 30], [46, 38], [62, 16], [80, 26], [70, 54], [44, 64]], top: "12%", left: "7%", size: 230, dur: 34 },
  { pts: [[10, 20], [32, 10], [54, 26], [74, 12], [88, 34], [60, 46], [34, 44]], top: "58%", left: "64%", size: 190, dur: 44 },
  { pts: [[12, 14], [30, 44], [52, 54], [74, 34], [86, 62]], top: "70%", left: "12%", size: 150, dur: 39 },
  { pts: [[14, 60], [36, 46], [58, 58], [78, 40], [92, 60], [58, 58]], top: "18%", left: "72%", size: 170, dur: 50 },
];

/* planets: a few slow worlds, one of them ringed */
const PLANET_LOOKS = [
  { size: 96, a: "#c08457", b: "#5e3a22", ring: false, top: "18%", left: "6%", dur: 190 },
  { size: 150, a: "#7fb3d5", b: "#1d3f5e", ring: true, top: "58%", left: "72%", dur: 260 },
  { size: 64, a: "#d9a7c7", b: "#5b2a4a", ring: false, top: "74%", left: "18%", dur: 150 },
  { size: 112, a: "#e8c37e", b: "#7a5312", ring: true, top: "8%", left: "58%", dur: 320 },
];

const LAYERS = [
  { cls: "s1", k: 1, tile: 300, r: [1.3, 1.9], a: [0.72, 1.0], drift: 240, tw: 4.5 },
  { cls: "s2", k: 0.8, tile: 210, r: [0.9, 1.3], a: [0.45, 0.78], drift: 340, tw: 6.5 },
  { cls: "s3", k: 1.2, tile: 150, r: [0.6, 1.0], a: [0.28, 0.5], drift: 470, tw: 9.0 },
] as const;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// Each layer is drawn once into a small canvas tile and slid around as one texture.
function starTile(L: (typeof LAYERS)[number], c: StarCfg): string {
  const cv = document.createElement("canvas");
  cv.width = cv.height = L.tile;
  const g = cv.getContext("2d");
  if (!g) return "";
  const n = Math.round(c.density * L.k);
  const bright = (c.bright || 100) / 100;
  const fixedR = (L.r[0] + L.r[1]) / 2;
  for (let i = 0; i < n; i++) {
    const r = c.sizes === false ? fixedR : rnd(L.r[0], L.r[1]);
    const x = rnd(0, L.tile), y = rnd(0, L.tile);
    const a = Math.min(1, rnd(L.a[0], L.a[1]) * bright);
    const tint = Math.random() < 0.18 ? "255,240,214" : Math.random() < 0.3 ? "214,238,255" : "255,255,255";
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${tint},${a.toFixed(3)})`);
    grd.addColorStop(1, `rgba(${tint},0)`);
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return cv.toDataURL("image/png");
}

/** A streak launched from a point — used by clicks and by meteor showers. */
function launchShootingStar(host: HTMLElement, x?: number, y?: number, o: { dur?: number; delay?: number; top?: string; left?: string; width?: number } = {}) {
  const el = document.createElement("i");
  el.className = "shoot";
  el.style.top = o.top ?? (y != null ? `${y}px` : `${5 + Math.random() * 55}%`);
  el.style.left = o.left ?? (x != null ? `${x}px` : "-10%");
  el.style.width = `${o.width ?? Math.round(120 + Math.random() * 140)}px`;
  el.style.animationDuration = `${(o.dur || 0.9 + Math.random() * 0.5).toFixed(2)}s`;
  if (o.delay) el.style.animationDelay = `${o.delay.toFixed(2)}s`;
  el.addEventListener("animationend", () => el.remove());
  host.appendChild(el);
}

function NightSky({ cfg: c, paused, reduced }: { cfg: StarCfg; paused: boolean; reduced: boolean }) {
  const [tiles, setTiles] = useState<string[]>([]);
  const [shoots, setShoots] = useState<{ top: string; width: number }[]>([]);
  const once = useRef<HTMLDivElement>(null);
  const live = useRef({ paused, reduced, c });
  live.current = { paused, reduced, c };

  // Rebuild tiles only when the look of the stars changes (not on drift / twinkle speed).
  useEffect(() => {
    setTiles(LAYERS.map((L) => starTile(L, c)));
  }, [c.density, c.bright, c.sizes]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const n = Math.max(0, Math.min(8, c.shoot | 0));
    setShoots(Array.from({ length: n }, () => ({ top: `${(6 + Math.random() * 58).toFixed(1)}%`, width: Math.round(rnd(120, 220)) })));
  }, [c.shoot]);

  // Clicking anywhere sends one from that spot. Listens on window so the layer never blocks clicks.
  useEffect(() => {
    if (!c.click) return;
    const h = (e: MouseEvent) => {
      const { paused, reduced } = live.current;
      if (paused || reduced || !once.current) return;
      if (e.target instanceof Element && e.target.closest("input,textarea,select,button,label,a,[contenteditable],[role=dialog],[role=menu],.menu,.bn-container")) return;
      launchShootingStar(once.current, e.clientX, e.clientY);
    };
    window.addEventListener("click", h);
    return () => window.removeEventListener("click", h);
  }, [c.click]);

  // Occasional meteor shower: a burst of streaks together (roughly one every few minutes).
  useEffect(() => {
    if (!c.cluster) return;
    const id = setInterval(() => {
      const { paused, reduced } = live.current;
      if (paused || reduced || document.hidden || !once.current) return;
      if (Math.random() > 0.22) return;
      const n = 3 + Math.floor(Math.random() * 4);
      const topPct = 4 + Math.random() * 40;
      for (let i = 0; i < n; i++) {
        launchShootingStar(once.current, undefined, undefined, {
          top: `${(topPct + i * 3.5 + Math.random() * 2).toFixed(1)}%`,
          left: `${-14 - Math.random() * 10}%`,
          width: Math.round(130 + Math.random() * 120),
          dur: 1.0 + Math.random() * 0.4,
          delay: i * 0.16,
        });
      }
    }, 30000);
    return () => clearInterval(id);
  }, [c.cluster]);

  const drift = c.drift || 100;
  const vars: Record<string, string> = {};
  LAYERS.forEach((L, i) => {
    vars[`--sd${i + 1}`] = `${((L.drift * 100) / drift).toFixed(0)}s`;
    vars[`--tw${i + 1}`] = `${((L.tw * 100) / (c.twinkle || 100)).toFixed(2)}s`;
  });

  return (
    <>
      <div className="fx-sky" />
      <div className="fx-stars" style={vars as CSSProperties}>
        {tiles.map((url, i) => (
          <i key={i} className={`layer ${LAYERS[i].cls}`} style={{ backgroundImage: `url(${url})`, backgroundSize: `${LAYERS[i].tile}px ${LAYERS[i].tile}px` }} />
        ))}
        {c.planets && PLANET_LOOKS.map((p, i) => (
          <i key={`p${i}`} className={`planet${p.ring ? " ringed" : ""}`} style={{
            width: p.size, height: p.size, top: p.top, left: p.left,
            background: `radial-gradient(circle at 34% 30%, ${p.a}, ${p.b} 72%, #05070b 100%)`,
            animationDuration: `${((p.dur * 100) / drift).toFixed(0)}s`, animationDelay: `-${i * 17}s`,
          }} />
        ))}
        {/* shooting stars: one element per streak, staggered so they never fire together */}
        {shoots.map((s, i) => (
          <i key={`s${i}`} className="shoot" style={{
            top: s.top, width: s.width,
            ["--shootdur" as string]: `${(c.shootFreq * shoots.length).toFixed(1)}s`,
            animationDelay: `${(i * c.shootFreq).toFixed(1)}s`,
          } as CSSProperties} />
        ))}
      </div>
      <div className="fx-skyextras">
        {c.moon && <Moon />}
        {c.constellations && CONSTELLATIONS.map((cn, i) => {
          const line = cn.pts.map((p, j) => `${j ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
          return (
            <div key={i} className="constel" style={{ top: cn.top, left: cn.left, animationDuration: `${((cn.dur * 100) / drift).toFixed(0)}s`, animationDelay: `-${i * 9}s` }}>
              <svg viewBox="0 0 100 72" className="constsvg" style={{ width: cn.size }}>
                <path d={line} className="cline" />
                <g className="cdots">{cn.pts.map((p, j) => <circle key={j} cx={p[0]} cy={p[1]} r="1.7" />)}</g>
              </svg>
            </div>
          );
        })}
      </div>
      <div className="fx-once" ref={once} />
    </>
  );
}

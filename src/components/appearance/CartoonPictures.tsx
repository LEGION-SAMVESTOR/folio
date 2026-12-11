"use client";
// The person's own pictures drifting over or under the app in the Cartoon style (idea from Ledger).
// One canvas, never clickable. Holds still with motion off, rests while the tab is hidden.
import { useEffect, useRef } from "react";
import type { Motion, PictureMode } from "@/lib/appearance";
import { useReducedMotion } from "./Background";

type Sprite = { img: HTMLImageElement; w: number; h: number; x: number; y: number; vx: number; vy: number; rot: number; vr: number };
const between = (a: number, b: number) => a + Math.random() * (b - a);

export function CartoonPictures({ urls, mode, motion }: { urls: string[]; mode: PictureMode; motion: Motion }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion() || motion === "off";
  const key = urls.join("\n");
  const pace = motion === "playful" ? 1.5 : 1;

  useEffect(() => {
    const cv = ref.current, g = cv?.getContext("2d");
    if (!cv || !g || !key) return;
    let dead = false, raf = 0, w = 0, h = 0;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const sprites: Sprite[] = [];
    const mouse = { x: -9999, y: -9999 };

    const draw = () => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      for (const s of sprites) {
        g.save(); g.translate(s.x, s.y); g.rotate(s.rot);
        g.drawImage(s.img, -s.w / 2, -s.h / 2, s.w, s.h);
        g.restore();
      }
    };
    const size = () => { w = innerWidth; h = innerHeight; cv.width = w * dpr; cv.height = h * dpr; draw(); };
    const tick = () => {
      for (const s of sprites) {
        const dx = s.x - mouse.x, dy = s.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < 180 && d > 0) { const f = (1 - d / 180) * 1.1; s.vx += (dx / d) * f; s.vy += (dy / d) * f; }
        const v = Math.hypot(s.vx, s.vy), calm = 0.4 * pace;
        if (v > 6) { s.vx *= 6 / v; s.vy *= 6 / v; } else if (v > calm) { s.vx *= 0.985; s.vy *= 0.985; }
        s.x += s.vx; s.y += s.vy; s.rot += s.vr;
        const m = Math.hypot(s.w, s.h) / 2;
        if (s.x < -m) s.x = w + m; else if (s.x > w + m) s.x = -m;
        if (s.y < -m) s.y = h + m; else if (s.y > h + m) s.y = -m;
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    const play = () => { cancelAnimationFrame(raf); if (!dead && !still && !document.hidden && sprites.length) raf = requestAnimationFrame(tick); };
    const move = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; };

    size();
    void Promise.all(key.split("\n").map((src) => new Promise<HTMLImageElement | null>((done) => {
      const img = new Image();
      img.onload = () => done(img); img.onerror = () => done(null);
      img.src = src;
    }))).then((loaded) => {
      const imgs = loaded.filter((i): i is HTMLImageElement => !!i && i.naturalWidth > 0);
      if (dead || !imgs.length) return;
      const count = w < 768 ? 6 : 12;
      for (let i = 0; i < count; i++) {
        const img = imgs[i % imgs.length], side = between(60, w < 768 ? 100 : 150), k = side / Math.max(img.naturalWidth, img.naturalHeight), a = Math.random() * Math.PI * 2;
        sprites.push({ img, w: img.naturalWidth * k, h: img.naturalHeight * k, x: Math.random() * w, y: Math.random() * h, vx: Math.cos(a) * 0.35 * pace, vy: Math.sin(a) * 0.35 * pace, rot: between(-0.3, 0.3), vr: between(-0.003, 0.003) * pace });
      }
      draw(); play();
    });
    addEventListener("resize", size);
    addEventListener("pointermove", move, { passive: true });
    document.addEventListener("visibilitychange", play);
    return () => {
      dead = true; cancelAnimationFrame(raf);
      removeEventListener("resize", size); removeEventListener("pointermove", move); document.removeEventListener("visibilitychange", play);
    };
  }, [key, still, pace]);

  return <canvas ref={ref} className="toon-pics no-print" data-mode={mode} aria-hidden />;
}

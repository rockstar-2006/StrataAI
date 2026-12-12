"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

const PX = 4;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.5);

type RGB = [number, number, number];
type Species = { body: RGB; belly: RGB; fin: RGB; stripe?: RGB; len: number; tall: number; school: number; speed: number };
const SPECIES: Species[] = [
  { body: [255, 128, 34], belly: [255, 170, 80], fin: [214, 82, 16], stripe: [255, 255, 255], len: 13, tall: 0.5, school: 4, speed: 1 },
  { body: [36, 92, 220], belly: [70, 140, 240], fin: [255, 214, 40], len: 14, tall: 0.55, school: 5, speed: 1.05 },
  { body: [255, 214, 32], belly: [255, 236, 110], fin: [240, 180, 0], len: 10, tall: 0.62, school: 5, speed: 1.1 },
  { body: [170, 206, 228], belly: [222, 240, 250], fin: [120, 160, 190], len: 7, tall: 0.38, school: 12, speed: 1.35 },
];

type Fish = { x: number; y: number; vx: number; vy: number; s: number; size: number; phase: number; dart: number; gone: number };
type Bubble = { x: number; y: number; r: number; v: number; wob: number };
type Ripple = { x: number; y: number; t0: number };

function spawnFish(n: number, W: number, H: number): Fish[] {
  const out: Fish[] = [];
  let s = 0;
  while (out.length < n) {
    const sp = SPECIES[s % SPECIES.length];
    const cx = 60 + Math.random() * Math.max(100, W - 120);
    const cy = 60 + Math.random() * Math.max(100, H - 140);
    const dir = Math.random() < 0.5 ? -1 : 1;
    for (let k = 0; k < sp.school && out.length < n; k++) {
      out.push({
        x: cx + (Math.random() - 0.5) * 80,
        y: cy + (Math.random() - 0.5) * 50,
        vx: dir * (0.6 + Math.random() * 0.5),
        vy: (Math.random() - 0.5) * 0.3,
        s: s % SPECIES.length,
        size: 0.9 + Math.random() * 0.35,
        phase: Math.random() * 6.28,
        dart: 0,
        gone: 0,
      });
    }
    s++;
  }
  return out;
}

function paintFish(buf: Uint8ClampedArray, w: number, h: number, f: Fish) {
  const sp = SPECIES[f.s];
  const L = sp.len * f.size;
  const T = L * sp.tall;
  const cx = f.x / PX;
  const cy = f.y / PX;
  const facing = f.vx >= 0 ? 1 : -1;
  const tilt = clamp(Math.atan2(f.vy, Math.abs(f.vx) + 0.001), -0.6, 0.6) * facing;
  const ca = Math.cos(-tilt);
  const sa = Math.sin(-tilt);
  const wag = Math.sin(f.phase) * 0.35;
  const R = Math.ceil(L * 0.75);
  const alpha = 1 - f.gone;
  if (alpha <= 0.02) return;
  for (let py = Math.floor(cy - R); py <= cy + R; py++) {
    if (py < 0 || py >= h) continue;
    for (let px = Math.floor(cx - R); px <= cx + R; px++) {
      if (px < 0 || px >= w) continue;
      const dx = (px + 0.5 - cx) * facing;
      const dy = py + 0.5 - cy;
      const u = dx * ca - dy * sa * facing;
      const v = dx * sa * facing + dy * ca;
      let col: RGB | null = null;
      const bu = u / (L * 0.5);
      const bv = v / (T * 0.5);
      if (bu * bu + bv * bv <= 1) {
        col = v > T * 0.12 ? sp.belly : v < -T * 0.22 ? sp.fin : sp.body;
        if (sp.stripe && (Math.abs(u - L * 0.12) < 0.9 || Math.abs(u + L * 0.18) < 0.8)) col = sp.stripe;
        if (Math.abs(u - L * 0.3) < 0.75 && Math.abs(v + T * 0.08) < 0.75) col = [18, 22, 30];
      } else {
        const tu = -u - L * 0.42;
        const tv = v - wag * tu;
        if (tu > 0 && tu < L * 0.32 && Math.abs(tv) < tu * 0.95 + 0.4) col = sp.fin;
        else if (u > -L * 0.15 && u < L * 0.15 && v < -T * 0.45 && v > -T * 0.45 - (L * 0.15 - Math.abs(u)) * 0.9) col = sp.fin;
      }
      if (!col) continue;
      const i = (py * w + px) * 4;
      buf[i] = buf[i] + (col[0] - buf[i]) * alpha;
      buf[i + 1] = buf[i + 1] + (col[1] - buf[i + 1]) * alpha;
      buf[i + 2] = buf[i + 2] + (col[2] - buf[i + 2]) * alpha;
    }
  }
}

export function AquariumCanvas({ fishCount = 34 }: { fishCount?: number }) {
  const reduced = !!useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const low = document.createElement("canvas");
    const lctx = low.getContext("2d", { willReadFrequently: true })!;
    let img: ImageData | null = null;

    const w = {
      fish: [] as Fish[],
      bubbles: [] as Bubble[],
      ripples: [] as Ripple[],
      ptr: { x: -999, y: -999, on: false },
      gulp: { x: 0, y: 0, t: -99 },
      W: window.innerWidth,
      H: window.innerHeight,
    };

    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w.W = window.innerWidth;
      w.H = window.innerHeight;
      cv.width = Math.round(w.W * dpr);
      cv.height = Math.round(w.H * dpr);
      low.width = Math.ceil(w.W / PX);
      low.height = Math.ceil(w.H / PX);
      img = lctx.createImageData(low.width, low.height);
      if (!w.fish.length) {
        w.fish = spawnFish(fishCount, w.W, w.H);
      } else {
        for (const f of w.fish) {
          f.x = clamp(f.x, 24, Math.max(40, w.W - 24));
          f.y = clamp(f.y, 24, Math.max(40, w.H - 40));
        }
      }
    };
    size();
    window.addEventListener("resize", size);

    const onMove = (e: PointerEvent) => {
      w.ptr = { x: e.clientX, y: e.clientY, on: true };
    };
    const onDown = (e: PointerEvent) => {
      w.ripples.push({ x: e.clientX, y: e.clientY, t0: performance.now() });
    };
    const onGulp = () => {
      w.gulp = { x: w.W / 2, y: w.H / 2, t: performance.now() };
    };
    const onBubble = () => {
      w.bubbles.push({
        x: w.W / 2 + (Math.random() - 0.5) * 260,
        y: w.H * 0.65,
        r: 1 + Math.round(Math.random()),
        v: 0.6 + Math.random() * 0.4,
        wob: Math.random() * 6,
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("aquarium:gulp", onGulp);
    window.addEventListener("aquarium:bubble", onBubble);

    let raf = 0;
    let last = performance.now();
    const t0 = last;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!document.hidden && img) {
        const { fish, ptr, gulp, W, H } = w;
        const gulping = now - gulp.t < 1200;
        const k = dt * 60;

        for (let i = 0; i < fish.length; i++) {
          const f = fish[i];
          const sp = SPECIES[f.s];
          let ax = 0;
          let ay = 0;
          let cx = 0;
          let cy = 0;
          let avx = 0;
          let avy = 0;
          let n = 0;

          for (let j = 0; j < fish.length; j++) {
            if (i === j) continue;
            const o = fish[j];
            const dx = o.x - f.x;
            const dy = o.y - f.y;
            const d2 = dx * dx + dy * dy;
            const minD = (sp.len + SPECIES[o.s].len) * PX * 0.56;
            if (d2 < minD * minD && d2 > 0.01) {
              const d = Math.sqrt(d2);
              ax -= (dx / d) * (minD - d) * 0.012;
              ay -= (dy / d) * (minD - d) * 0.012;
            }
            if (o.s === f.s && d2 < 85 * 85) {
              cx += o.x;
              cy += o.y;
              avx += o.vx;
              avy += o.vy;
              n++;
            }
          }
          if (n) {
            ax += (cx / n - f.x) * 0.0005 + (avx / n - f.vx) * 0.022;
            ay += (cy / n - f.y) * 0.0005 + (avy / n - f.vy) * 0.022;
          }

          const ts = now / 1000;
          const hx = W * (0.5 + 0.38 * Math.sin(ts * 0.07 + f.s * 1.9));
          const hy = H * (0.46 + 0.3 * Math.cos(ts * 0.09 + f.s * 2.7));
          ax += (hx - f.x) * 0.0003;
          ay += (hy - f.y) * 0.0003;
          f.phase += (0.18 + Math.hypot(f.vx, f.vy) * 0.12) * k;
          ax += Math.sin(now * 0.0007 + i * 1.7) * 0.012;
          ay += Math.cos(now * 0.0009 + i * 2.3) * 0.008;

          const m = 42;
          if (f.x < m) ax += (m - f.x) * 0.006;
          if (f.x > W - m) ax -= (f.x - (W - m)) * 0.006;
          if (f.y < m) ay += (m - f.y) * 0.006;
          if (f.y > H - m - 36) ay -= (f.y - (H - m - 36)) * 0.008;

          if (ptr.on && !gulping) {
            const dx = f.x - ptr.x;
            const dy = f.y - ptr.y;
            const d = Math.hypot(dx, dy);
            if (d < 120 && d > 0.1) {
              const p = (120 - d) / 120;
              ax += (dx / d) * p * 0.55;
              ay += (dy / d) * p * 0.55;
              f.dart = Math.max(f.dart, p);
            }
          }

          if (gulping) {
            const dx = gulp.x - f.x;
            const dy = gulp.y - f.y;
            const d = Math.hypot(dx, dy) || 1;
            ax += (dx / d) * 0.25;
            ay += (dy / d) * 0.25;
          }

          f.dart = Math.max(0, f.dart - 0.02 * k);
          const maxV = (reduced ? 0.6 : 1.3) * sp.speed * (1 + f.dart * 2.0);
          f.vx += ax * k;
          f.vy += ay * k;
          const v = Math.hypot(f.vx, f.vy);
          const minV = 0.35 * sp.speed;
          if (v > maxV) {
            f.vx *= maxV / v;
            f.vy *= maxV / v;
          } else if (v < minV) {
            f.vx *= minV / Math.max(v, 0.01);
            f.vy *= minV / Math.max(v, 0.01);
          }
          f.vy *= 0.985;
          f.x += f.vx * k;
          f.y += f.vy * k;
        }

        if (Math.random() < 0.05 * k) {
          w.bubbles.push({
            x: W * (0.05 + Math.random() * 0.9),
            y: H - 20,
            r: 1 + Math.round(Math.random()),
            v: 0.4 + Math.random() * 0.4,
            wob: Math.random() * 6,
          });
        }
        w.bubbles = w.bubbles.filter((b) => {
          b.y -= b.v * k;
          b.wob += 0.08 * k;
          return b.y > -10;
        });
        w.ripples = w.ripples.filter((r) => now - r.t0 < 1200);

        const lw = low.width;
        const lh = low.height;
        const d = img.data;
        const t = (now - t0) / 1000;
        const isDark =
          document.documentElement.classList.contains("dark") ||
          document.documentElement.style.colorScheme === "dark";
        for (let y = 0; y < lh; y++) {
          const gy = y / lh;
          for (let x = 0; x < lw; x++) {
            const i = (y * lw + x) * 4;
            const c1 = Math.sin(x * 0.21 + t * 0.9 + Math.sin(y * 0.17 + t * 0.6) * 1.6) + Math.sin(y * 0.19 - t * 0.7 + Math.sin(x * 0.13 - t * 0.5) * 1.4);
            const caustic = c1 > 1.25 ? (reduced ? 0.6 : 1) * (1 - gy * 0.7) : 0;
            const rays = Math.max(0, Math.sin((x - y * 0.55) * 0.09 + t * 0.15)) ** 6 * (1 - gy) * 0.5;
            const dither = BAYER[(y & 3) * 4 + (x & 3)] * 0.09;
            const g = clamp(gy + dither);
            const level = Math.round(g * 6) / 6;
            let r = isDark ? 10 - 6 * level : 168 - 120 * level;
            let gg = isDark ? 28 - 18 * level : 236 - 62 * level;
            let b = isDark ? 52 - 30 * level : 242 - 46 * level;
            const glow = caustic * (isDark ? 0.14 : 0.22) + rays * (isDark ? 0.22 : 0.35);
            r += ((isDark ? 42 : 255) - r) * glow;
            gg += ((isDark ? 128 : 255) - gg) * glow;
            b += ((isDark ? 185 : 255) - b) * glow;
            d[i] = r;
            d[i + 1] = gg;
            d[i + 2] = b;
            d[i + 3] = 255;
          }
        }

        const sandTop = lh - 6;
        for (let y = sandTop; y < lh; y++) {
          for (let x = 0; x < lw; x++) {
            const i = (y * lw + x) * 4;
            const bump = Math.sin(x * 0.3) * 0.8 + Math.sin(x * 0.11) * 1.4;
            if (y < sandTop + 2 + bump) continue;
            const shade = ((x * 7 + y * 13) % 5 === 0 ? 18 : 0) + (y - sandTop) * 3;
            d[i] = (isDark ? 52 : 236) - shade;
            d[i + 1] = (isDark ? 64 : 214) - shade;
            d[i + 2] = (isDark ? 78 : 170) - shade;
          }
        }
        for (let s = 0; s < lw; s += 11) {
          const base = s + ((s * 7) % 5);
          const tall = 8 + ((s * 13) % 9);
          for (let kk = 0; kk < tall; kk++) {
            const x = Math.round(base + Math.sin(t * 1.3 + s + kk * 0.35) * (kk * 0.12));
            const y = sandTop - kk + 2;
            if (x < 0 || x >= lw || y < 0) continue;
            const i = (y * lw + x) * 4;
            const dark = kk % 3 === 0;
            d[i] = isDark ? (dark ? 14 : 20) : (dark ? 34 : 52);
            d[i + 1] = isDark ? (dark ? 66 : 90) : (dark ? 130 : 160);
            d[i + 2] = isDark ? (dark ? 64 : 84) : (dark ? 96 : 110);
          }
        }
        for (const b of w.bubbles) {
          const bx = Math.round((b.x + Math.sin(b.wob) * 3) / PX);
          const by = Math.round(b.y / PX);
          for (let yy = -b.r; yy <= b.r; yy++) {
            for (let xx = -b.r; xx <= b.r; xx++) {
              const x = bx + xx;
              const y = by + yy;
              if (x < 0 || y < 0 || x >= lw || y >= lh) continue;
              const r2 = xx * xx + yy * yy;
              if (r2 > b.r * b.r + 0.5) continue;
              const i = (y * lw + x) * 4;
              const rim = r2 >= b.r * b.r - 0.5 || b.r === 1;
              const kk = rim ? 0.75 : 0.25;
              d[i] += (255 - d[i]) * kk;
              d[i + 1] += (255 - d[i + 1]) * kk;
              d[i + 2] += (255 - d[i + 2]) * kk;
            }
          }
        }
        for (const r of w.ripples) {
          const age = (now - r.t0) / 1000;
          const rad = (age * 140) / PX;
          const a = 0.6 * (1 - age / 1.2);
          const cx = r.x / PX;
          const cy = r.y / PX;
          const steps = Math.max(12, Math.round(rad * 6));
          for (let s = 0; s < steps; s++) {
            const ang = (s / steps) * Math.PI * 2;
            const x = Math.round(cx + Math.cos(ang) * rad);
            const y = Math.round(cy + Math.sin(ang) * rad * 0.8);
            if (x < 0 || y < 0 || x >= lw || y >= lh) continue;
            const i = (y * lw + x) * 4;
            d[i] += (255 - d[i]) * a;
            d[i + 1] += (255 - d[i + 1]) * a;
            d[i + 2] += (255 - d[i + 2]) * a;
          }
        }
        for (const f of w.fish) paintFish(d, lw, lh, f);
        lctx.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.drawImage(low, 0, 0, lw * PX * (cv.width / w.W), lh * PX * (cv.height / w.H));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("aquarium:gulp", onGulp);
      window.removeEventListener("aquarium:bubble", onBubble);
    };
  }, [fishCount, reduced]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed top-0 left-0 h-screen w-screen pointer-events-none [image-rendering:pixelated] z-0"
    />
  );
}

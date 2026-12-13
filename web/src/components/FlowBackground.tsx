"use client";

import { useEffect, useRef } from "react";

// The "Gateway Flow" background from the landing page, live: dotted curves
// from both edges converge on one point, particles travel along them, the
// field leans toward the pointer, and a click (or a "totient:pulse" event)
// sends a shockwave through it. Reduced motion draws one still frame.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type P = { left: boolean; y: number; t: number; s: number };
type Boom = { x: number; y: number; r: number; l: number };

export default function FlowBackground({ seed = 7 }: { height?: number; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const root = cv?.parentElement;
    const ctx = cv?.getContext("2d");
    if (!cv || !root || !ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const r = rng(seed);
    const N = 72;
    let W = 0;
    let H = 0;
    let raf = 0;
    let on = true;
    let booms: Boom[] = [];
    const paths: P[] = [];
    const ptr = { x: -1e4, y: -1e4, k: 0 };

    const size = () => {
      const b = root.getBoundingClientRect();
      const d = Math.min(devicePixelRatio || 1, 2);
      W = b.width;
      H = Math.min(b.height, 1600);
      cv.width = W * d;
      cv.height = H * d;
      cv.style.height = H + "px";
      ctx.setTransform(d, 0, 0, d, 0, 0);
      paths.length = 0;
      for (let i = 0; i < N; i++) paths.push({ left: i % 2 === 0, y: (i / N) * H * 1.4 - H * 0.2, t: r(), s: 0.0012 + r() * 0.0018 });
      if (reduce) draw();
    };

    const bz = (t: number, a: number[], b: number[], c: number[], e: number[]) => {
      const u = 1 - t;
      return [
        u ** 3 * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t ** 3 * e[0],
        u ** 3 * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t ** 3 * e[1],
      ];
    };

    function draw() {
      if (!ctx) return;
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2;
      const cy = Math.min(H / 2, 520);
      // The convergence point leans a little toward the pointer.
      const lx = cx + (ptr.x > -1e3 ? (ptr.x - cx) * 0.06 * ptr.k : 0);
      const ly = cy + (ptr.y > -1e3 ? (ptr.y - cy) * 0.06 * ptr.k : 0);
      for (const b of booms) {
        b.r += 14;
        b.l -= 0.014;
      }
      booms = booms.filter((b) => b.l > 0);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([1, 4]);
      ctx.lineDashOffset = reduce ? 0 : -((performance.now() / 120) % 5);
      ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.beginPath();
      for (const p of paths) {
        const a = [p.left ? 0 : W, p.y];
        const b = [p.left ? cx * 0.5 : W - cx * 0.5, p.y];
        const c = [p.left ? lx * 0.8 : W - (W - lx) * 0.8, ly];
        ctx.moveTo(a[0], a[1]);
        ctx.bezierCurveTo(b[0], b[1], c[0], c[1], lx, ly);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      for (const p of paths) {
        const a = [p.left ? 0 : W, p.y];
        const b = [p.left ? cx * 0.5 : W - cx * 0.5, p.y];
        const c = [p.left ? lx * 0.8 : W - (W - lx) * 0.8, ly];
        if (!reduce) {
          p.t += p.s;
          if (p.t > 1) p.t = 0;
        }
        const [x, y] = bz(p.t, a, b, c, [lx, ly]);
        let dx = 0;
        let dy = 0;
        for (const k of booms) {
          const X = x - k.x;
          const Y = y - k.y;
          const D = Math.hypot(X, Y) || 1;
          if (D < k.r + 120 && D > k.r - 120) {
            const f = (1 - Math.abs(D - k.r) / 120) * k.l;
            dx += (X / D) * f * 80;
            dy += (Y / D) * f * 80;
          }
        }
        // Particles near the pointer glow brighter.
        const near = Math.max(0, 1 - Math.hypot(x - ptr.x, y - ptr.y) / 220) * ptr.k;
        ctx.fillStyle = `rgba(255,255,255,${0.55 + 0.45 * near})`;
        const s = 3 + near * 2;
        ctx.fillRect(x + dx - s / 2, y + dy - s / 2, s, s);
      }
      // The point where every path meets breathes.
      const g = 0.5 + 0.5 * Math.sin(performance.now() / 700);
      const grad = ctx.createRadialGradient(lx, ly, 0, lx, ly, 60 + 20 * g);
      grad.addColorStop(0, `rgba(255,255,255,${reduce ? 0.18 : 0.12 + 0.1 * g})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(lx - 100, ly - 100, 200, 200);
    }

    const loop = () => {
      raf = 0;
      if (ptr.k < 1 && ptr.x > -1e3) ptr.k = Math.min(1, ptr.k + 0.05);
      draw();
      if (on && !document.hidden && !reduce) raf = requestAnimationFrame(loop);
    };
    const go = () => {
      if (!raf && on && !reduce) raf = requestAnimationFrame(loop);
    };
    const boom = (x: number, y: number) => {
      booms.push({ x, y, r: 0, l: 1 });
      go();
    };
    const local = (e: PointerEvent | MouseEvent) => {
      const b = root.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    const move = (e: PointerEvent) => {
      [ptr.x, ptr.y] = local(e);
    };
    const click = (e: MouseEvent) => {
      if ((e.target as Element).closest("a,button,input,textarea,select,label,summary,.card")) return;
      const [x, y] = local(e);
      boom(x, y);
    };
    const pulse = () => boom(W / 2, Math.min(H / 2, 520));

    size();
    const ro = new ResizeObserver(size);
    ro.observe(root);
    const io = new IntersectionObserver((es) => {
      on = es[0].isIntersecting;
      go();
    });
    io.observe(cv);
    root.addEventListener("pointermove", move);
    root.addEventListener("click", click);
    window.addEventListener("totient:pulse", pulse);
    document.addEventListener("visibilitychange", go);
    go();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      root.removeEventListener("pointermove", move);
      root.removeEventListener("click", click);
      window.removeEventListener("totient:pulse", pulse);
      document.removeEventListener("visibilitychange", go);
    };
  }, [seed]);

  return (
    <>
      <canvas
        ref={ref}
        aria-hidden="true"
        style={{ position: "absolute", top: 0, left: 0, width: "100%", zIndex: -1, pointerEvents: "none" }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: -1,
          pointerEvents: "none",
          opacity: 0.15,
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 2 2' xmlns='http://www.w3.org/2000/svg'%3E%3Crect width='1' height='1' fill='%23fff'/%3E%3Crect x='1' y='1' width='1' height='1' fill='%23fff'/%3E%3C/svg%3E\")",
          backgroundSize: "2px 2px",
        }}
      />
    </>
  );
}

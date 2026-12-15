"use client";

import { useEffect, useRef } from "react";

type StarfieldProps = {
  height?: number;
  seed?: number;
  stars?: number;
  speed?: number;
  spread?: number;
  focal?: number;
  twinkle?: number;
  size?: number;
  fadeInRange?: number;
  reverseFly?: boolean;
  followCursor?: boolean;
  background?: string;
  starColor?: string;
};

type Star = { x: number; y: number; z: number; tw: number };

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Interactive 3D starfield (ported from Framer Stars-Galaxy / StarsArea)
 *  covering the app interface behind translucent cards. */
export default function FlowBackground({
  seed = 7,
  stars = 850,
  speed = 1.6,
  spread = 5,
  focal = 2,
  twinkle = 0.35,
  size = 1.7,
  fadeInRange = 5,
  reverseFly = false,
  followCursor = true,
  background = "#000000",
  starColor = "#ffffff",
}: StarfieldProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rand = rng(seed);
    const makeStar = (initial = false): Star => ({
      x: (rand() - 0.5) * spread,
      y: (rand() - 0.5) * spread,
      z: initial ? rand() : reverseFly ? 0.001 : 1,
      tw: rand() * Math.PI * 2,
    });

    const field: Star[] = Array.from({ length: stars }, () => makeStar(true));
    const ptr = { targetX: 0.5, targetY: 0.5, x: 0.5, y: 0.5 };
    let W = 0;
    let H = 0;
    let raf = 0;
    let on = true;

    const sizeCanvas = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.max(1, Math.floor(W * d));
      cv.height = Math.max(1, Math.floor(H * d));
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      if (reduce) draw();
    };

    function draw() {
      if (!ctx || W === 0 || H === 0) return;
      ctx.globalAlpha = 1;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = starColor;

      // Gently damp cursor steering around the viewport center so UI cards stay calm.
      ptr.x += (ptr.targetX - ptr.x) * 0.06;
      ptr.y += (ptr.targetY - ptr.y) * 0.06;
      const cx = followCursor ? W * (0.5 + (ptr.x - 0.5) * 0.35) : W / 2;
      const cy = followCursor ? H * (0.5 + (ptr.y - 0.5) * 0.35) : H / 2;

      const focalC = clamp(focal, 0.01, 10);
      const speedDelta = clamp(speed, 0, 10) * 0.0018;
      const twAmt = clamp(twinkle, 0, 1);
      const fadeRange = clamp(fadeInRange, 0.1, 10);
      const baseSize = clamp(size, 0.1, 5);

      for (const s of field) {
        if (!reduce) {
          s.z += reverseFly ? speedDelta : -speedDelta;
          if (s.z <= 0 || s.z > 1) Object.assign(s, makeStar(false));
          s.tw += twAmt * 0.05;
        }
        const depth = s.z * focalC + 0.001;
        const px = cx + (s.x / depth) * W;
        const py = cy + (s.y / depth) * H;
        if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue;

        const alpha = clamp(1 - s.z / fadeRange, 0, 1);
        const radius = Math.max(0.25, baseSize * (1 - s.z) * (1 + Math.sin(s.tw) * twAmt));
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    const loop = () => {
      raf = 0;
      draw();
      if (on && !document.hidden && !reduce) raf = requestAnimationFrame(loop);
    };
    const go = () => {
      if (!raf && on && !document.hidden && !reduce) raf = requestAnimationFrame(loop);
    };
    const onMove = (e: PointerEvent) => {
      if (!followCursor || W === 0 || H === 0) return;
      ptr.targetX = clamp(e.clientX / W, 0, 1);
      ptr.targetY = clamp(e.clientY / H, 0, 1);
    };

    sizeCanvas();
    const io = new IntersectionObserver((es) => {
      on = es[0].isIntersecting;
      go();
    });
    io.observe(cv);
    window.addEventListener("resize", sizeCanvas);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", go);
    go();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", sizeCanvas);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", go);
    };
  }, [seed, stars, speed, spread, focal, twinkle, size, fadeInRange, reverseFly, followCursor, background, starColor]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        zIndex: -1,
        pointerEvents: "none",
        display: "block",
        background,
      }}
    />
  );
}

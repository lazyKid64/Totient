"use client";

import { useEffect, useRef, useState } from "react";

// The revolving ring of the five login checks, from the first landing page.
// It turns by itself, stops while you point at it or focus it, and can be
// dragged or sent to a check with the dots.
const CHECKS = [
  {
    where: "r/nym-totient000/totient/keys",
    name: "Key registry",
    lines: ["Google's key is active", "attester quorum signed", "public delay, no veto"],
    say: "Google's key is active in the registry",
  },
  {
    where: "crypto/modexp",
    name: "RSA signature",
    lines: ["RS256, 2048-bit modulus", "e = 65537, s < n", "PKCS#1 encoded, compared byte for byte"],
    say: "RSA-2048 signature, padding compared byte for byte",
  },
  {
    where: "strict parser",
    name: "Token claims",
    lines: ["iss = accounts.google.com", "aud = pinned client id", "exp > block time, no duplicate keys"],
    say: "Issuer, audience and expiry match exactly",
  },
  {
    where: "replay guard",
    name: "Nonce binding",
    lines: ["h(session key, expiry,", "chain id, realm)", "session ends before token exp"],
    say: "Nonce binds your session key to this chain and realm",
  },
  {
    where: "state write",
    name: "One use only",
    lines: ["nonce marked used", "id = h(iss, aud, sub)", "one identity per Google account"],
    say: "Each login token works once",
  },
];
const N = CHECKS.length;
const STEP = 360 / N;

export default function CheckRing() {
  const ring = useRef<HTMLDivElement>(null);
  const turn = useRef<(i: number) => void>(() => undefined);
  const [front, setFront] = useState(0);

  useEffect(() => {
    const el = ring.current;
    const stage = el?.parentElement;
    if (!el || !stage) return;
    const cards = [...el.children] as HTMLElement[];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rot = 0;
    let target: number | null = null;
    let drag: { x: number; from: number } | null = null;
    let over = false;
    let seen = false;
    let raf = 0;
    let last = 0;
    let shown = 0;

    const draw = () => {
      const w = el.offsetWidth;
      const r = w / 2 / Math.tan(Math.PI / N) + w * 0.33;
      cards.forEach((c, i) => {
        const a = i * STEP + rot;
        const f = (Math.cos((a * Math.PI) / 180) + 1) / 2;
        c.style.transform = `rotateY(${a}deg) translateZ(${r}px)`;
        c.style.filter = `brightness(${0.4 + 0.6 * f})`;
        c.style.opacity = String(0.35 + 0.65 * f);
      });
      const now = ((Math.round(-rot / STEP) % N) + N) % N;
      if (now !== shown) setFront((shown = now));
    };
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!drag) {
        if (target !== null) rot += (target - rot) * (1 - Math.exp(-6 * dt));
        else if (!over) rot -= 14 * dt;
      }
      draw();
      raf = seen && !document.hidden ? requestAnimationFrame(frame) : 0;
    };
    const go = () => {
      if (raf || still || !seen || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    turn.current = (i) => {
      const to = -i * STEP;
      target = to + Math.round((rot - to) / 360) * 360;
      if (still) {
        rot = target;
        draw();
      }
    };
    const enter = () => {
      over = true;
    };
    const leave = () => {
      over = false;
      if (!drag) target = null;
    };
    const down = (e: PointerEvent) => {
      if (e.button) return;
      drag = { x: e.clientX, from: rot };
      stage.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      rot = drag.from + (e.clientX - drag.x) * 0.3;
      if (still) draw();
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      drag = null;
      target = Math.round(rot / STEP) * STEP;
      if (still) {
        rot = target;
        draw();
      }
      // A finger never "leaves", so let the ring go on after a moment.
      if (e.pointerType !== "mouse") setTimeout(leave, 2500);
    };
    const io = new IntersectionObserver((es) => {
      seen = es[0].isIntersecting;
      go();
    });
    const ro = new ResizeObserver(draw);
    const on: [string, EventListener][] = [
      ["pointerenter", enter],
      ["pointerleave", leave],
      ["pointerdown", down as EventListener],
      ["pointermove", move as EventListener],
      ["pointerup", up as EventListener],
      ["pointercancel", up as EventListener],
    ];
    const box = stage.parentElement!;
    on.forEach(([k, f]) => (k === "pointerenter" || k === "pointerleave" ? box : stage).addEventListener(k, f));
    box.addEventListener("focusin", enter);
    box.addEventListener("focusout", leave);
    document.addEventListener("visibilitychange", go);
    io.observe(stage);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      on.forEach(([k, f]) => (k === "pointerenter" || k === "pointerleave" ? box : stage).removeEventListener(k, f));
      box.removeEventListener("focusin", enter);
      box.removeEventListener("focusout", leave);
      document.removeEventListener("visibilitychange", go);
    };
  }, []);

  return (
    <div className="checkring">
      <div className="ring__stage" aria-hidden="true">
        <div className="ring__car" ref={ring}>
          {CHECKS.map((c, i) => (
            <div key={c.name} className={`ring__card${i === 0 || i === 3 ? " is-dark" : ""}`}>
              <small>{c.where}</small>
              <b>{c.name}</b>
              {c.lines.map((l) => (
                <span key={l}>{l}</span>
              ))}
              <em>✓ pass</em>
            </div>
          ))}
        </div>
      </div>
      <p className="ring__say">{CHECKS[front].say}</p>
      <div className="ring__dots" role="group" aria-label="Show a check">
        {CHECKS.map((c, i) => (
          <button
            key={c.name}
            type="button"
            aria-label={`${i + 1}. ${c.say}`}
            aria-current={i === front || undefined}
            onClick={() => turn.current(i)}
          />
        ))}
      </div>
    </div>
  );
}

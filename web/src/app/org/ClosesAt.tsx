"use client";

import { useEffect, useId, useRef, useState } from "react";
import s from "./org.module.css";

const DAY = 86_400_000;
const MAX = 30 * DAY;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const two = (n: number) => String(n).padStart(2, "0");
const WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const inDays = (days: number) => Math.floor((Date.now() + days * DAY) / 60_000) * 60_000;

export const showDate = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** A calendar and a time for when a vote closes, in the organiser's own time zone. */
export default function ClosesAt({ value, onChange }: { value: number; onChange: (ms: number) => void }) {
  const [now] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date(new Date(value).getFullYear(), new Date(value).getMonth(), 1));
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const at = new Date(value);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const pick = (d: Date) => {
    onChange(new Date(d.getFullYear(), d.getMonth(), d.getDate(), at.getHours(), at.getMinutes()).getTime());
  };
  const quick = (days: number) => {
    const t = inDays(days);
    onChange(t);
    setMonth(new Date(new Date(t).getFullYear(), new Date(t).getMonth(), 1));
  };
  const first = midnight(new Date(now));
  const last = midnight(new Date(now + MAX));
  const lead = (month.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));

  return (
    <div ref={box} className={s.row}>
      <span id={`${id}l`}>Closes on</span>
      <button
        ref={button}
        id={`${id}b`}
        type="button"
        className={s.field}
        aria-labelledby={`${id}l ${id}b`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {showDate(value)}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      </button>
      {open && (
        <div className={s.cal} role="group" aria-label="Choose the closing date and time">
          <div className={s.calTop}>
            <button type="button" aria-label="Previous month" disabled={month.getTime() <= first} onClick={() => move(-1)}>
              ‹
            </button>
            <strong aria-live="polite">{month.toLocaleString(undefined, { month: "long", year: "numeric" })}</strong>
            <button
              type="button"
              aria-label="Next month"
              disabled={new Date(month.getFullYear(), month.getMonth() + 1, 1).getTime() > last}
              onClick={() => move(1)}
            >
              ›
            </button>
          </div>
          <div className={s.grid}>
            {WEEK.map((d) => (
              <span key={d} className={s.week} aria-hidden="true">
                {d}
              </span>
            ))}
            {Array.from({ length: days }, (_, i) => {
              const d = new Date(month.getFullYear(), month.getMonth(), i + 1);
              const t = d.getTime();
              return (
                <button
                  key={i}
                  type="button"
                  className={s.day}
                  style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}
                  disabled={t < first || t > last}
                  aria-pressed={t === midnight(at)}
                  aria-label={d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
                  onClick={() => pick(d)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <label className={s.time}>
            Time
            <input
              type="time"
              value={`${two(at.getHours())}:${two(at.getMinutes())}`}
              onChange={(e) => {
                const [h, m] = e.target.value.split(":").map(Number);
                if (Number.isInteger(h) && Number.isInteger(m))
                  onChange(new Date(at.getFullYear(), at.getMonth(), at.getDate(), h, m).getTime());
              }}
            />
          </label>
          <div className={s.quick}>
            {[1, 7, 30].map((d) => (
              <button key={d} type="button" onClick={() => quick(d)}>
                {d === 1 ? "1 day" : `${d} days`}
              </button>
            ))}
            <button type="button" className={s.done} onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
      <span className="muted" style={{ fontSize: 14 }}>
        In your time zone, {Intl.DateTimeFormat().resolvedOptions().timeZone}. At most 30 days from now.
      </span>
    </div>
  );
}

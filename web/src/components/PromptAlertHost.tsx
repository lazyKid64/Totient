"use client";

import { useEffect, useRef, useState } from "react";
import { ALERT_EVENT, type PromptAlertPayload } from "@/lib/alert";
import Button from "@/components/ui/button";

/** Global frosted-glass prompt alert dialog for reverts, missing wallet, and errors. */
export default function PromptAlertHost() {
  const [alert, setAlert] = useState<PromptAlertPayload | null>(null);
  const okRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onAlert = (e: Event) => {
      const detail = (e as CustomEvent<PromptAlertPayload>).detail;
      if (detail?.message) setAlert(detail);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAlert(null);
    };
    window.addEventListener(ALERT_EVENT, onAlert);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(ALERT_EVENT, onAlert);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (alert) okRef.current?.focus();
  }, [alert]);

  if (!alert) return null;

  return (
    <div
      className="gt-alert-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setAlert(null);
      }}
    >
      <div className="gt-alert" role="alertdialog" aria-modal="true" aria-labelledby="gt-alert-title" aria-describedby="gt-alert-msg">
        <div className="gt-alert__head">
          <span className="gt-alert__badge">{alert.badge ?? "ALERT"}</span>
          <button type="button" className="gt-alert__close" aria-label="Dismiss alert" onClick={() => setAlert(null)}>
            ×
          </button>
        </div>
        <h2 id="gt-alert-title" className="hd gt-alert__title">
          {alert.title}
        </h2>
        <p id="gt-alert-msg" className="gt-alert__msg">
          {alert.message}
        </p>
        <div className="gt-alert__actions">
          {alert.action &&
            (alert.action.external ? (
              <Button variant="dark" href={alert.action.href} target="_blank" rel="noreferrer" onClick={() => setAlert(null)}>
                {alert.action.label} ↗
              </Button>
            ) : (
              <Button variant="dark" href={alert.action.href} onClick={() => setAlert(null)}>
                {alert.action.label}
              </Button>
            ))}
          <Button ref={okRef} onClick={() => setAlert(null)}>
            OK
          </Button>
        </div>
      </div>
    </div>
  );
}

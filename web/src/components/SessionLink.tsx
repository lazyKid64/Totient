"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadActive, SESSION_EVENT } from "@/lib/session";

/** The footer's link to /app, named for what the visitor finds there. */
export default function SessionLink() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const sync = () => setSignedIn(loadActive() !== null);
    const t = setTimeout(sync, 0);
    window.addEventListener(SESSION_EVENT, sync);
    return () => {
      clearTimeout(t);
      window.removeEventListener(SESSION_EVENT, sync);
    };
  }, []);
  return <Link href="/app">{signedIn ? "My session" : "Sign in"}</Link>;
}

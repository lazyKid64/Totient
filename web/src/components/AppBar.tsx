"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ACCOUNT_ENABLED, CHAIN_ID, ORG_ENABLED, REALMS, realmUrl, REPO_ENABLED, VERSION } from "@/lib/config";
import Button from "@/components/ui/button";
import { FEATURE_COUNT } from "@/lib/features";
import { signInHref } from "@/lib/returnto";
import { type Active, loadActive, logoutOnChain, SESSION_EVENT, signOut } from "@/lib/session";

type DrawerKey = "features" | "protocol" | null;

type DrawerItem = {
  title: string;
  desc: string;
  href: string;
  external?: boolean;
  /** Load as a full page, so the page's own Content-Security-Policy applies. */
  hard?: boolean;
  icon: React.ReactNode;
};

const FEATURES_ITEMS: DrawerItem[] = [
  {
    title: "Guestbook Realm",
    desc: "60-line importer: session key & linked wallet",
    href: "/guestbook",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5v-13Z" />
        <path d="M8 8h8M8 12h6" />
      </svg>
    ),
  },
  ...(ORG_ENABLED
    ? [
        {
          title: "Company votes",
          desc: "Private votes by invite link, one per person",
          href: "/org",
          icon: (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="M4 21V5l8-2v18M12 9h8v12M3 21h18M8 8v.01M8 12v.01M8 16v.01M16 13v.01M16 17v.01" />
            </svg>
          ),
        },
      ]
    : []),
  ...(REPO_ENABLED
    ? [
        {
          title: "GitHub repo identity",
          desc: "Releases proven by GitHub's signature, no private key",
          href: "/repo",
          icon: (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
              <circle cx="6" cy="5" r="2" />
              <circle cx="6" cy="19" r="2" />
              <circle cx="18" cy="8" r="2" />
              <path d="M6 7v10M18 10c0 4-6 3-11 7" />
            </svg>
          ),
        },
      ]
    : []),
  {
    title: `All ${FEATURE_COUNT} Features`,
    desc: "Every capability linked to live chain state",
    href: "/features",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </svg>
    ),
  },
];

const PROTOCOL_ITEMS: DrawerItem[] = [
  {
    title: "Check a login yourself",
    desc: "Re-verify any sign-in in your own browser",
    href: "/check",
    hard: true,
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" />
        <path d="m8.5 12 2.5 2.5 4.5-5" />
      </svg>
    ),
  },
  {
    title: "Public proof",
    desc: "What the chain holds for any identity or wallet",
    href: "/verify",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="11" cy="11" r="6" />
        <path d="m20 20-4.5-4.5" />
      </svg>
    ),
  },
  {
    title: "Gas & Limits",
    desc: "5.11M gas RS256 benchmark & honest trade-offs",
    href: "/gas",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8Z" />
      </svg>
    ),
  },
  {
    title: "Build with Totient",
    desc: "Pick a preset, copy the Gno code",
    href: "/build",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z" />
      </svg>
    ),
  },
  {
    title: "Integrate Guide",
    desc: "Add totient.Authorize to a Gno realm in 10 lines",
    href: "https://github.com/lazyKid64/Totient/blob/main/docs/INTEGRATE.md",
    external: true,
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="m8 9-4 3 4 3M16 9l4 3-4 3M13.5 6l-3 12" />
      </svg>
    ),
  },
  {
    title: "Inspect on gnoweb",
    desc: `Live ${REALMS.login.replace(/^gno\.land\//, "")} source & state`,
    href: realmUrl(REALMS.login),
    external: true,
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </svg>
    ),
  },
];

/** The site header. `overlay` floats it, clear, over the dark home hero. */
export default function AppBar({ overlay = false }: { overlay?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState<DrawerKey>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [session, setSession] = useState<Active | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [atTop, setAtTop] = useState(true);
  const headerRef = useRef<HTMLElement | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverStamp = useRef<{ key: DrawerKey; time: number }>({ key: null, time: 0 });
  // A drawer opened by a click stays open until another click, Escape or a
  // click outside; a drawer opened by hover closes when the pointer leaves.
  const pinned = useRef(false);

  const close = () => {
    pinned.current = false;
    setOpen(null);
  };

  const closeFromHover = () => {
    if (!pinned.current) setOpen(null);
  };

  const openFromHover = (key: DrawerKey, timeStamp: number) => {
    clearTimer();
    if (pinned.current) return;
    if (open !== key) {
      hoverStamp.current = { key, time: timeStamp };
    }
    setOpen(key);
  };

  const toggleFromClick = (key: DrawerKey, detail: number, timeStamp: number) => {
    clearTimer();
    const justHovered = detail > 0 && hoverStamp.current.key === key && timeStamp - hoverStamp.current.time < 450;
    if (justHovered) {
      hoverStamp.current = { key: null, time: 0 };
      pinned.current = true;
      setOpen(key);
      return;
    }
    if (open === key && pinned.current) return close();
    pinned.current = true;
    setOpen(key);
  };

  const clearTimer = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const scheduleClose = () => {
    clearTimer();
    if (pinned.current) return;
    closeTimer.current = setTimeout(() => setOpen(null), 130);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        pinned.current = false;
        setOpen(null);
        setMobileOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        pinned.current = false;
        setOpen(null);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, []);

  useEffect(() => {
    const sync = () => setSession(loadActive());
    const t = setTimeout(sync, 0);
    window.addEventListener(SESSION_EVENT, sync);
    window.addEventListener("focus", sync);
    return () => {
      clearTimeout(t);
      window.removeEventListener(SESSION_EVENT, sync);
      window.removeEventListener("focus", sync);
    };
  }, [pathname]);

  useEffect(() => {
    if (!overlay) return;
    const onScroll = () => setAtTop(window.scrollY < window.innerHeight * 0.5);
    const t = setTimeout(onScroll, 0);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", onScroll);
    };
  }, [overlay]);
  const clear = overlay && atTop && !open && !mobileOpen;

  const handleAuth = async () => {
    close();
    setMobileOpen(false);
    if (session) {
      setAuthBusy(true);
      try {
        if (VERSION === "v2") {
          await logoutOnChain(session).catch(() => undefined);
        }
        signOut();
        setSession(null);
      } finally {
        setAuthBusy(false);
      }
      // After signing out, go back to the landing page.
      router.push("/");
      return;
    }
    // The sign-in page explains what happens, then brings the person back here.
    // Only a poll link needs its hash: a gift link keeps its secret there.
    if (pathname === "/app") window.scrollTo({ top: 0, behavior: "smooth" });
    else window.location.assign(signInHref(pathname === "/poll" ? pathname + window.location.hash : pathname));
  };

  const drawerItems = open === "features" ? FEATURES_ITEMS : open === "protocol" ? PROTOCOL_ITEMS : null;
  const isFeaturesActive = pathname === "/guestbook" || pathname === "/features";
  const isProtocolActive = pathname === "/gas";

  return (
    <header
      ref={headerRef}
      className={`gt-bar${overlay ? " gt-bar--overlay" : ""}${clear ? " gt-bar--clear" : ""}`}
      onMouseLeave={scheduleClose}
      onMouseEnter={clearTimer}
    >
      <div className="wrap gt-bar__inner">
        {/* Left Brand */}
        <Link href="/" className="brand hd gt-brand" aria-label="Totient home" onClick={close}>
          <svg width="22" height="22" viewBox="64 64 384 384" fill="none" aria-hidden="true">
            <path d="M 106 92 H 346 V 132 H 276 V 300 H 236 V 132 H 106 Z" fill="currentColor" />
            <rect x="366" y="92" width="40" height="40" fill="var(--mark)" />
            <path
              d="M 216 202 H 195 A 69 69 0 0 0 195 340 H 317 A 69 69 0 0 0 317 202 H 296"
              stroke="currentColor"
              strokeWidth="40"
              strokeLinecap="butt"
            />
            <rect x="236" y="380" width="40" height="40" fill="currentColor" />
          </svg>
          <span>Totient</span>
        </Link>

        {/* Desktop Monospace Navigation with Hairline Dividers */}
        <nav className="gt-nav" aria-label="Main">
          <button
            type="button"
            className={`gt-nav__item ${open === "features" || isFeaturesActive ? "is-active" : ""}`}
            aria-expanded={open === "features"}
            onMouseEnter={(e) => openFromHover("features", e.timeStamp)}
            onClick={(e) => toggleFromClick("features", e.detail, e.timeStamp)}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
            </svg>
            <span>Features</span>
            <svg
              className={`gt-chev ${open === "features" ? "is-open" : ""}`}
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          <span className="gt-sep" aria-hidden="true" />

          <Link href="/lab" className={`gt-nav__item ${pathname === "/lab" ? "is-active" : ""}`} onMouseEnter={closeFromHover}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
              <path d="M12 8v4M12 16h.01" />
            </svg>
            <span>Attack Lab</span>
          </Link>

          <span className="gt-sep" aria-hidden="true" />

          <Link href="/trust" className={`gt-nav__item ${pathname === "/trust" ? "is-active" : ""}`} onMouseEnter={closeFromHover}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="8" cy="15" r="4" />
              <path d="m10.85 12.15 8.15-8.15M16 7l3 3M18 5l2 2" />
            </svg>
            <span>Trust</span>
          </Link>

          <span className="gt-sep" aria-hidden="true" />

          <button
            type="button"
            className={`gt-nav__item ${open === "protocol" || isProtocolActive ? "is-active" : ""}`}
            aria-expanded={open === "protocol"}
            onMouseEnter={(e) => openFromHover("protocol", e.timeStamp)}
            onClick={(e) => toggleFromClick("protocol", e.detail, e.timeStamp)}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2V4Z" />
              <path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7V4Z" />
            </svg>
            <span>Resources</span>
            <svg
              className={`gt-chev ${open === "protocol" ? "is-open" : ""}`}
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          <span className="gt-sep" aria-hidden="true" />

          <Link href="/poll" className={`gt-nav__item ${pathname === "/poll" ? "is-active" : ""}`} onMouseEnter={closeFromHover}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M4 19h16M7 15V9M12 15V5M17 15v-3" />
            </svg>
            <span>Live Poll</span>
          </Link>

          {ACCOUNT_ENABLED && (
            <Link href="/account" className={`gt-nav__item ${pathname === "/account" ? "is-active" : ""}`} onMouseEnter={closeFromHover}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21a8 8 0 0 1 16 0" />
              </svg>
              <span>Account</span>
            </Link>
          )}

          {session && (
            <Link href="/app" className={`gt-nav__item ${pathname === "/app" ? "is-active" : ""}`} onMouseEnter={closeFromHover}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              <span>My Session</span>
            </Link>
          )}
        </nav>

        {/* Right Rectangular Greptile-Style Action Pair */}
        <div className="gt-actions">
          <Button size="sm" variant={session ? "dark" : "light"} icon={null} disabled={authBusy} onClick={() => void handleAuth()}>
            {authBusy ? "Signing out…" : session ? "Sign Out" : "Sign In"}
          </Button>
          <button
            type="button"
            className="gt-burger"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              {mobileOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {/* Greptile-Inspired 3-Column Dashed Architectural Sub-Drawer */}
      {drawerItems && (
        <div className="gt-drawer" role="region" aria-label={`${open} menu`}>
          <div className="wrap gt-drawer__grid">
            {drawerItems.map((item) =>
              item.external ? (
                <a key={item.title} href={item.href} target="_blank" rel="noreferrer" className="gt-drawer__cell" onClick={close}>
                  <span className="gt-drawer__icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="gt-drawer__body">
                    <span className="gt-drawer__title">{item.title} ↗</span>
                    <span className="gt-drawer__desc">{item.desc}</span>
                  </span>
                </a>
              ) : item.hard ? (
                <a key={item.title} href={item.href} className="gt-drawer__cell" onClick={close}>
                  <span className="gt-drawer__icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="gt-drawer__body">
                    <span className="gt-drawer__title">{item.title}</span>
                    <span className="gt-drawer__desc">{item.desc}</span>
                  </span>
                </a>
              ) : (
                <Link key={item.title} href={item.href} className="gt-drawer__cell" onClick={close}>
                  <span className="gt-drawer__icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="gt-drawer__body">
                    <span className="gt-drawer__title">{item.title}</span>
                    <span className="gt-drawer__desc">{item.desc}</span>
                  </span>
                </Link>
              ),
            )}
          </div>
        </div>
      )}

      {/* Mobile Collapsible Grid */}
      {mobileOpen && (
        <div className="gt-mobile">
          <div className="wrap gt-mobile__list">
            <button type="button" disabled={authBusy} onClick={() => void handleAuth()}>
              {authBusy ? "Signing out…" : session ? "Sign Out" : "Sign In"}
            </button>
            {session && (
              <Link href="/app" onClick={() => setMobileOpen(false)}>
                My Session
              </Link>
            )}
            {ACCOUNT_ENABLED && (
              <Link href="/account" onClick={() => setMobileOpen(false)}>
                Account
              </Link>
            )}
            <Link href="/poll" onClick={() => setMobileOpen(false)}>
              Demo Poll
            </Link>
            <Link href="/guestbook" onClick={() => setMobileOpen(false)}>
              Guestbook
            </Link>
            <Link href="/lab" onClick={() => setMobileOpen(false)}>
              Attack Lab
            </Link>
            <Link href="/trust" onClick={() => setMobileOpen(false)}>
              Trust ({CHAIN_ID})
            </Link>
            <Link href="/gas" onClick={() => setMobileOpen(false)}>
              Gas &amp; Limits
            </Link>
            <Link href="/features" onClick={() => setMobileOpen(false)}>
              All Features
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

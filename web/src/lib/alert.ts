export type PromptAlertAction = {
  label: string;
  href: string;
  external?: boolean;
};

export type PromptAlertPayload = {
  badge?: string;
  title: string;
  message: string;
  action?: PromptAlertAction;
};

export const ALERT_EVENT = "totient:alert";

/** Show a top-layer prompt alert dialog anywhere in the client app. */
export function showPromptAlert(payload: PromptAlertPayload) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<PromptAlertPayload>(ALERT_EVENT, { detail: payload }));
}

/** Classify a revert, wallet failure, or relayer error into a prompt alert. */
export function promptAlertFromError(errOrMessage: unknown, fallbackTitle = "Transaction reverted"): PromptAlertPayload {
  const raw = errOrMessage instanceof Error ? errOrMessage.message : String(errOrMessage ?? "Something went wrong.");
  const msg = raw.trim() || "Something went wrong.";
  const low = msg.toLowerCase();

  if (low.includes("adena") && low.includes("not found")) {
    const payload: PromptAlertPayload = {
      badge: "WALLET NOT FOUND",
      title: "Adena wallet not found",
      message: msg,
      action: { label: "Install Adena", href: "https://adena.app", external: true },
    };
    showPromptAlert(payload);
    return payload;
  }

  if (
    low.includes("adena") ||
    low.includes("switch accounts") ||
    low.includes("wallet did not send") ||
    low.includes("did not return an address")
  ) {
    const payload: PromptAlertPayload = {
      badge: "WALLET ERROR",
      title: "Wallet request failed",
      message: msg,
    };
    showPromptAlert(payload);
    return payload;
  }

  if (
    low.includes("session is not on chain") ||
    low.includes("no longer on chain") ||
    low.includes("key is gone") ||
    low.includes("sign in with google first")
  ) {
    const payload: PromptAlertPayload = {
      badge: "SESSION EXPIRED",
      title: "Session unavailable",
      message: msg,
      action: { label: "Go to Sign In", href: "/app" },
    };
    showPromptAlert(payload);
    return payload;
  }

  if (low.includes("write 1 to 140 bytes")) {
    const payload: PromptAlertPayload = {
      badge: "INVALID INPUT",
      title: "Invalid message",
      message: msg,
    };
    showPromptAlert(payload);
    return payload;
  }

  if (low.includes("relayer") || low.includes("rate limit") || low.includes("budget") || low.includes("timed out")) {
    const payload: PromptAlertPayload = {
      badge: "RELAYER ERROR",
      title: "Relayer unavailable",
      message: msg,
    };
    showPromptAlert(payload);
    return payload;
  }

  const payload: PromptAlertPayload = {
    badge: "CHAIN REVERT",
    title: fallbackTitle,
    message: msg,
  };
  showPromptAlert(payload);
  return payload;
}

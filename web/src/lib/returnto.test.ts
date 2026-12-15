import { describe, expect, it } from "vitest";
import { safeReturn, signInHref } from "./returnto";

describe("safeReturn", () => {
  it("accepts the site's own pages", () => {
    expect(safeReturn("/poll")).toBe("/poll");
    expect(safeReturn("/poll#poll-3")).toBe("/poll#poll-3");
    expect(safeReturn("/check?tx=abc123")).toBe("/check?tx=abc123");
    expect(safeReturn("/guestbook")).toBe("/guestbook");
  });
  it("refuses anything that could leave the site or loop", () => {
    for (const p of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/poll//evil",
      "/app",
      "/",
      "poll",
      "/pollx",
      "/poll#<script>",
      "javascript:alert(1)",
      "",
      null,
      undefined,
      "/poll#" + "a".repeat(300),
    ])
      expect(safeReturn(p)).toBeNull();
  });
});

describe("signInHref", () => {
  it("carries a safe path and drops an unsafe one", () => {
    expect(signInHref("/poll#poll-2")).toBe("/app?next=%2Fpoll%23poll-2");
    expect(signInHref("//evil.example")).toBe("/app");
  });
});

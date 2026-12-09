import { describe, expect, it } from "vitest";
import { googleAuthUrl, parseReturn, peek } from "./oauth";

describe("Google OIDC helpers", () => {
  it("asks for openid only, with nonce and state", () => {
    const u = new URL(googleAuthUrl("http://localhost:3000/app", "N0NCE", "ST"));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("scope")).toBe("openid");
    expect(u.searchParams.get("response_type")).toBe("id_token");
    expect(u.searchParams.get("nonce")).toBe("N0NCE");
    expect(u.searchParams.get("state")).toBe("ST");
    expect(u.searchParams.get("redirect_uri")).toBe("http://localhost:3000/app");
  });
  it("parses the fragment", () => {
    expect(parseReturn("#state=s&id_token=a.b.c&authuser=0")).toEqual({ idToken: "a.b.c", state: "s" });
    expect(parseReturn("#error=access_denied&state=s")).toEqual({ error: "access_denied" });
    expect(parseReturn("")).toBeNull();
    expect(parseReturn("#state=s")).toBeNull();
  });
  it("peeks at claims", () => {
    const t = btoa('{"alg":"RS256"}').replace(/=+$/, "") + "." + btoa('{"sub":"1"}').replace(/=+$/, "") + ".x";
    expect(peek(t)?.payload.sub).toBe("1");
    expect(peek("nope")).toBeNull();
  });
});

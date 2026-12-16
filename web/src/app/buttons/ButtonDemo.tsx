"use client";

import Button from "@/components/ui/button";

export default function ButtonDemo() {
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <section className="card">
        <h2 className="hd" style={{ margin: "0 0 24px", fontSize: 24 }}>
          Press to see the take-off
        </h2>
        <div className="row" style={{ gap: 20 }}>
          <Button size="lg" sentLabel="Sent" onClick={() => true}>
            Send GNOT
          </Button>
          <Button sentLabel="Link ready" onClick={() => true}>
            Make a gift link
          </Button>
          <Button variant="dark" size="sm" sentLabel="Voted" onClick={() => true}>
            Vote
          </Button>
        </div>
      </section>
      <section className="card">
        <h2 className="hd" style={{ margin: "0 0 24px", fontSize: 24 }}>
          Main, second and disabled
        </h2>
        <div className="row" style={{ gap: 20 }}>
          <Button size="lg">Sign in with Google</Button>
          <Button size="lg" variant="dark">
            Build a realm
          </Button>
          <Button size="lg" disabled>
            Working…
          </Button>
        </div>
      </section>
    </div>
  );
}

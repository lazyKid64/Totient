// The "Gateway Flow" background from the landing page: dotted curves from
// both edges converging on one point, with particles along them.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default function FlowBackground({ height = 900, seed = 7 }: { height?: number; seed?: number }) {
  const r = rng(seed);
  const W = 1280;
  const cx = W / 2;
  const cy = Math.min(height / 2, 520);
  const paths: string[] = [];
  const dots: [number, number][] = [];
  for (let i = 0; i < 60; i++) {
    const left = i % 2 === 0;
    const y = (i / 60) * height * 1.4 - height * 0.2;
    const a = [left ? 0 : W, y];
    const b = [left ? cx * 0.5 : W - cx * 0.5, y];
    const c = [left ? cx * 0.8 : W - cx * 0.8, cy];
    const e = [cx, cy];
    paths.push(
      `M${a[0].toFixed(0)} ${a[1].toFixed(0)}C${b[0].toFixed(0)} ${b[1].toFixed(0)} ${c[0].toFixed(0)} ${c[1].toFixed(0)} ${e[0]} ${e[1]}`,
    );
    const t = r();
    const u = 1 - t;
    const x = u ** 3 * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t ** 3 * e[0];
    const yy = u ** 3 * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t ** 3 * e[1];
    dots.push([x, yy]);
  }
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="xMidYMin slice"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: -1, pointerEvents: "none" }}
      >
        <path d={paths.join(" ")} fill="none" stroke="rgba(255,255,255,.3)" strokeWidth={1.2} strokeDasharray="1 4" />
        {dots.map(([x, y], i) => (
          <rect key={i} x={(x - 1.5).toFixed(1)} y={(y - 1.5).toFixed(1)} width={3} height={3} fill="rgba(255,255,255,.7)" />
        ))}
      </svg>
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: -1,
          pointerEvents: "none",
          opacity: 0.15,
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 2 2' xmlns='http://www.w3.org/2000/svg'%3E%3Crect width='1' height='1' fill='%23fff'/%3E%3Crect x='1' y='1' width='1' height='1' fill='%23fff'/%3E%3C/svg%3E\")",
          backgroundSize: "2px 2px",
        }}
      />
    </>
  );
}

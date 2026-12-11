import { useMemo, useRef, useState } from "react";
import { naira, nairaShort } from "../lib/format";

type Point = { t: number; v: number };

/** Naira balance over time as a step line (balances change at transactions, not in between). */
export default function BalanceChart({ points, hidden }: { points: Point[]; hidden?: boolean }) {
  const W = 640, H = 180, PAD = { l: 8, r: 8, t: 12, b: 22 };
  const box = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const g = useMemo(() => {
    if (points.length < 2) return null;
    const t0 = points[0].t, t1 = Math.max(points[points.length - 1].t, Date.now());
    const max = Math.max(...points.map((p) => p.v)) * 1.08 || 1;
    const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
    let d = `M${x(points[0].t)},${y(points[0].v)}`;
    for (let i = 1; i < points.length; i++) d += `H${x(points[i].t)}V${y(points[i].v)}`;
    d += `H${x(t1)}`;
    const area = `${d}V${H - PAD.b}H${x(points[0].t)}Z`;
    const ticks = [0, 0.5, 1].map((f) => t0 + f * (t1 - t0));
    return { x, y, d, area, ticks, t1 };
  }, [points]);

  if (!g) return <div className="chart-empty muted">Your balance history will appear after a few transactions.</div>;

  const onMove = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 0; i < points.length; i++) if (g.x(points[i].t) <= px) best = i;
    setHover(best);
  };
  const h = hover != null ? points[hover] : null;

  return (
    <div className="chart">
      <svg ref={box} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Naira balance over the last two weeks"
        onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="bal-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="axis" />
        <path d={g.area} fill="url(#bal-fill)" />
        <path d={g.d} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
        {g.ticks.map((t, i) => (
          <text key={i} x={g.x(t)} y={H - 6} className="tick" textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}>
            {new Date(t).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}
          </text>
        ))}
        {h && (
          <g>
            <line x1={g.x(h.t)} x2={g.x(h.t)} y1={PAD.t} y2={H - PAD.b} className="crosshair" />
            <circle cx={g.x(h.t)} cy={g.y(h.v)} r="5" fill="var(--accent)" stroke="var(--card)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: `${(g.x(h.t) / W) * 100}%` }}>
          <b>{hidden ? "••••" : naira(h.v)}</b>
          <span>{new Date(h.t).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
        </div>
      )}
      <span className="chart-max muted">{hidden ? "" : `max ${nairaShort(Math.max(...points.map((p) => p.v)))}`}</span>
    </div>
  );
}

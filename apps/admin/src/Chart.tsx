import { useMemo, useState } from 'react';

/**
 * Single-series line chart (one per metric, laid out as small multiples so every chart has
 * one y-axis). Crosshair + tooltip on hover, and a table view toggle for accessibility.
 */
export function LineChart({ title, data, format = (v) => v.toLocaleString() }: {
  title: string;
  data: { x: string; y: number }[];
  format?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 320, H = 150, L = 40, R = 10, T = 10, B = 22;
  const max = useMemo(() => Math.max(1, ...data.map((d) => d.y)), [data]);
  const nice = niceMax(max);
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, data.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / nice);
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.y).toFixed(1)}`).join('');
  const total = data.reduce((a, d) => a + d.y, 0);

  return (
    <div className="card" style={{ position: 'relative' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>{title}</h2>
        <button className="btn" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setTable(!table)}>{table ? 'Chart' : 'Table'}</button>
      </div>
      <div className="muted" style={{ fontSize: 12, margin: '4px 0 8px' }}>Total {format(total)}</div>
      {table ? (
        <div style={{ maxHeight: 160, overflow: 'auto' }}>
          <table><tbody>{data.map((d) => <tr key={d.x}><td>{d.x}</td><td>{format(d.y)}</td></tr>)}</tbody></table>
        </div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${title} over time`}
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const i = Math.round(((px - L) / (W - L - R)) * (data.length - 1));
            setHover(Math.max(0, Math.min(data.length - 1, i)));
          }}>
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={L} x2={W - R} y1={y(nice * f)} y2={y(nice * f)} stroke="var(--border)" strokeWidth={1} />
              <text x={L - 6} y={y(nice * f) + 4} fontSize={10} fill="var(--text-secondary)" textAnchor="end">{compact(nice * f)}</text>
            </g>
          ))}
          {data.length > 0 && [0, data.length - 1].map((i) => (
            <text key={i} x={x(i)} y={H - 6} fontSize={10} fill="var(--text-secondary)" textAnchor={i ? 'end' : 'start'}>{data[i].x.slice(5)}</text>
          ))}
          <path d={path} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {hover != null && data[hover] && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--text-secondary)" strokeWidth={1} strokeDasharray="3 3" />
              <circle cx={x(hover)} cy={y(data[hover].y)} r={4.5} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {!table && hover != null && data[hover] && (
        <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%`, top: 56, transform: 'translateX(-50%)' }}>
          <div className="muted">{data[hover].x}</div>
          <b>{format(data[hover].y)}</b>
        </div>
      )}
    </div>
  );
}

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v) ?? v;
}

export const compact = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : Number.isInteger(n) ? `${n}` : n.toFixed(1);

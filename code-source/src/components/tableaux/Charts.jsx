// Graphiques SVG sans bibliothèque : anneau de répartition et barres journalières.
import { useEffect, useRef, useState } from 'react';
import { fmt, fmtSigned, formatNumber } from '../../utils/format.js';

export function Donut({ parts }) {
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((a, p) => a + p.value, 0);
  const R = 80, C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 220 220" role="img" aria-label="Répartition des actifs">
        {total > 0 ? shown.map((p) => {
          const len = (p.value / total) * C;
          const el = <circle key={p.label} cx="110" cy="110" r={R} fill="none" stroke={p.color} strokeWidth="34" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 110 110)" />;
          off += len;
          return el;
        }) : <circle cx="110" cy="110" r={R} fill="none" stroke="#2a3449" strokeWidth="34" />}
        <text x="110" y="104" textAnchor="middle" fill="#94a3b8" fontSize="12">Actifs</text>
        <text x="110" y="124" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="800">{formatNumber(total)}</text>
      </svg>
      <div className="leg">
        {shown.length ? shown.map((p) => (
          <div key={p.label}><i style={{ background: p.color }} />{p.label}<b className="num">{fmt(p.value)}</b><small>{Math.round((p.value / total) * 100)}%</small></div>
        )) : <div className="sub">Aucun montant saisi le soir.</div>}
      </div>
    </div>
  );
}

/** Barres : une par jour du mois. bars = [{ day, value, alert }] */
export function DailyBars({ bars, days }) {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { w: W, h: H } = size;
  const byDay = Object.fromEntries(bars.map((b) => [b.day, b]));
  const vals = bars.map((b) => b.value);
  const max = Math.max(1, ...vals), min = Math.min(0, ...vals);
  const sm = W < 520, pl = sm ? 6 : 66, pr = 6, pt = 12, pb = 22;
  const iw = Math.max(1, W - pl - pr), ih = Math.max(1, H - pt - pb), bw = iw / days;
  const Y = (v) => pt + (ih * (max - v)) / (max - min || 1);
  const step = Math.ceil(days / (sm ? 6 : 16));
  const ticks = [...new Set([min, 0, max / 2, max])];
  return (
    <div className="fig" ref={ref}>
      {W > 0 && bars.length > 0 && (
        <svg role="img" aria-label="Bénéfice par jour">
          {ticks.map((t) => (
            <g key={t}>
              <line className="gl" x1={pl} x2={W - pr} y1={Y(t)} y2={Y(t)} />
              {!sm && <text x={pl - 8} y={Y(t) + 4} textAnchor="end">{formatNumber(t)}</text>}
            </g>
          ))}
          {Array.from({ length: days }, (_, i) => {
            const b = byDay[i + 1], x = pl + i * bw;
            return (
              <g key={i}>
                {b && (
                  <rect x={x + bw * 0.15} y={Math.min(Y(b.value), Y(0))} width={Math.max(1, bw * 0.7)} height={Math.max(1, Math.abs(Y(b.value) - Y(0)))} rx="3" fill={b.alert ? '#f87171' : '#34d399'}>
                    <title>{`${i + 1} : ${fmtSigned(b.value)}`}</title>
                  </rect>
                )}
                {i % step === 0 && <text x={x + bw / 2} y={H - 5} textAnchor="middle">{i + 1}</text>}
              </g>
            );
          })}
        </svg>
      )}
      {!bars.length && <div className="nodata">Aucune journée saisie pour ce mois.</div>}
    </div>
  );
}

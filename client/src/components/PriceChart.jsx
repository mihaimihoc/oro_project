import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { num, ron, shortDate } from '../api.js';

const S1 = 'var(--series-1)';
const S2 = 'var(--series-2)';

const RANGES = [
  { key: '1M', days: 31 },
  { key: '3M', days: 92 },
  { key: '6M', days: 183 },
  { key: '1Y', days: 366 },
  { key: 'ALL', days: Infinity, label: 'All' },
];

const dayMs = 86400000;
const toTime = (iso) => new Date(`${iso}T00:00:00`).getTime();

function ChartTooltip({ active, payload, show }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="chart-tip">
      <div className="chart-tip-date">{shortDate(d.date)}</div>
      {show.regular && <div><i style={{ background: S1 }} /> Regular <b>{ron(d.price)}</b></div>}
      {show.paid && <div><i style={{ background: S2 }} /> With promo <b>{ron(d.paid)}</b></div>}
      {d.promoLabel && <div className="chart-tip-promo">Promo {d.promoLabel}</div>}
    </div>
  );
}

// first index within `days` of the newest point
function startForRange(data, days) {
  if (!Number.isFinite(days) || data.length === 0) return 0;
  const from = toTime(data[data.length - 1].date) - days * dayMs;
  const i = data.findIndex((d) => toTime(d.date) >= from);
  return Math.max(0, Math.min(i, data.length - 2));
}

export default function PriceChart({ history }) {
  const data = useMemo(() => history.map((h) => ({ ...h, paid: h.promoPrice ?? h.price })), [history]);
  const last = data.length - 1;
  const [table, setTable] = useState(false);
  const [range, setRange] = useState('ALL');
  const [win, setWin] = useState({ start: 0, end: last });
  const [show, setShow] = useState({ regular: true, paid: true });
  const boxRef = useRef(null);

  useEffect(() => setWin({ start: 0, end: last }), [last]);

  const visible = data.slice(win.start, win.end + 1);
  const values = visible.flatMap((d) => [show.regular ? d.price : null, show.paid ? d.paid : null]).filter((v) => v != null);
  const lo = values.length ? Math.min(...values) : 0;
  const hi = values.length ? Math.max(...values) : 1;
  const pad = Math.max((hi - lo) * 0.15, hi * 0.04);

  const current = data[last];
  const first = visible[0];
  const lastVisible = visible[visible.length - 1];
  const change = lastVisible && first ? lastVisible.paid - first.paid : 0;
  const changePct = first?.paid ? (change / first.paid) * 100 : 0;

  const pickRange = (key) => {
    const r = RANGES.find((x) => x.key === key);
    setRange(key);
    setWin({ start: startForRange(data, r.days), end: last });
  };

  // zoom keeps the newest point on the right edge
  const zoom = (factor) => {
    setRange('custom');
    setWin(({ start, end }) => {
      const size = end - start + 1;
      const next = Math.round(size * factor);
      const clamped = Math.max(2, Math.min(data.length, next));
      return { start: Math.max(0, end - clamped + 1), end };
    });
  };

  // wheel zoom; non-passive so the page doesn't scroll at the same time
  useEffect(() => {
    const el = boxRef.current;
    if (!el || data.length < 3) return undefined;
    const onWheel = (e) => {
      if (Math.abs(e.deltaY) < 2) return;
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.25 : 0.8);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.length, table]);

  const toggle = (k) => setShow((s) => {
    const next = { ...s, [k]: !s[k] };
    return next.regular || next.paid ? next : s;
  });

  const canZoomIn = win.end - win.start + 1 > 2;
  const canZoomOut = win.start > 0;

  return (
    <div className="chart-card">
      <div className="chart-head">
        <div>
          <h2>Price history</h2>
          <div className="chart-now">
            <b>{ron(current.paid)}</b>
            {visible.length > 1 && (
              <span className={`chart-change ${change < 0 ? 'down' : change > 0 ? 'up' : ''}`}>
                {change > 0 ? '▲' : change < 0 ? '▼' : '■'} {change > 0 ? '+' : ''}{num(change)} RON
                ({changePct > 0 ? '+' : ''}{changePct.toFixed(1).replace('.', ',')}%)
                <small> since {shortDate(first.date)}</small>
              </span>
            )}
          </div>
        </div>
        <button className="link-btn" onClick={() => setTable((t) => !t)}>{table ? 'Show chart' : 'Show table'}</button>
      </div>

      {data.length > 1 && (
        <div className="chart-toolbar">
          <div className="seg" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button key={r.key} className={range === r.key ? 'active' : ''} onClick={() => pickRange(r.key)}>
                {r.label || r.key}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Zoom">
            <button onClick={() => zoom(0.66)} disabled={!canZoomIn} aria-label="Zoom in" title="Zoom in">+</button>
            <button onClick={() => zoom(1.5)} disabled={!canZoomOut} aria-label="Zoom out" title="Zoom out">−</button>
          </div>
          <div className="legend-toggles">
            <button className={`legend-chip ${show.regular ? '' : 'off'}`} onClick={() => toggle('regular')} aria-pressed={show.regular}>
              <i style={{ background: S1 }} /> Regular
            </button>
            <button className={`legend-chip ${show.paid ? '' : 'off'}`} onClick={() => toggle('paid')} aria-pressed={show.paid}>
              <i style={{ background: S2 }} /> With promo
            </button>
          </div>
        </div>
      )}

      {data.length < 2 && !table && <p className="hint">Price tracked since {shortDate(data[0]?.date)}.</p>}

      {table ? (
        <table className="table">
          <thead>
            <tr><th>Date</th><th>Regular</th><th>With promo</th><th>Promo</th></tr>
          </thead>
          <tbody>
            {[...visible].reverse().map((d) => (
              <tr key={d.date}>
                <td>{shortDate(d.date)}</td>
                <td>{num(d.price)}</td>
                <td>{num(d.paid)}</td>
                <td>{d.promoLabel || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="chart-box" ref={boxRef}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={(d) => shortDate(d).slice(0, 5)} tick={{ fill: 'var(--text-2)', fontSize: 12 }}
                axisLine={{ stroke: 'var(--grid)' }} tickLine={false} minTickGap={28} />
              <YAxis domain={[Math.max(0, lo - pad), hi + pad]} tickFormatter={(v) => num(v)} width={56}
                tick={{ fill: 'var(--text-2)', fontSize: 12 }} axisLine={false} tickLine={false} allowDataOverflow />
              <Tooltip content={<ChartTooltip show={show} />} cursor={{ stroke: 'var(--text-2)', strokeDasharray: '3 3' }} />
              <ReferenceLine y={current.paid} stroke="var(--text-2)" strokeDasharray="4 4"
                label={{ value: `Now ${num(current.paid)}`, position: 'insideTopRight', fill: 'var(--text-1)', fontSize: 12 }} />
              {show.regular && (
                <Line type="stepAfter" dataKey="price" name="Regular" stroke={S1} strokeWidth={2}
                  dot={visible.length <= 40 ? { r: 4, fill: S1, stroke: 'var(--surface)', strokeWidth: 2 } : false}
                  activeDot={{ r: 6 }} isAnimationActive={false} />
              )}
              {show.paid && (
                <Line type="stepAfter" dataKey="paid" name="With promo" stroke={S2} strokeWidth={2}
                  dot={visible.length <= 40 ? { r: 4, fill: S2, stroke: 'var(--surface)', strokeWidth: 2 } : false}
                  activeDot={{ r: 6 }} isAnimationActive={false} />
              )}
              {data.length > 2 && (
                <Brush dataKey="date" height={36} travellerWidth={10} startIndex={win.start} endIndex={win.end}
                  stroke="var(--text-2)" fill="var(--surface-2)" tickFormatter={(d) => shortDate(d).slice(0, 5)}
                  onChange={({ startIndex, endIndex }) => {
                    if (startIndex === win.start && endIndex === win.end) return;
                    setRange('custom');
                    setWin({ start: startIndex, end: endIndex });
                  }}>
                  <LineChart data={data}>
                    <YAxis hide domain={['dataMin', 'dataMax']} />
                    <Line type="stepAfter" dataKey="paid" stroke={S2} strokeWidth={1} dot={false} isAnimationActive={false} />
                  </LineChart>
                </Brush>
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {data.length > 2 && !table && (
        <p className="hint chart-help">Drag the handles of the bar below the chart, scroll on the chart, or use + / − to zoom.</p>
      )}
    </div>
  );
}

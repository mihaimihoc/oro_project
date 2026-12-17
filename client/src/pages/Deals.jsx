import { useState } from 'react';
import { ron, shortDate, useApi } from '../api.js';
import ProductCard from '../components/ProductCard.jsx';

const TABS = [
  { key: 'promos', label: 'Promotions' },
  { key: 'drops', label: 'Price drops' },
  { key: 'rises', label: 'Price increases' },
];
const PAGE = 60;

export default function Deals() {
  const [tab, setTab] = useState('promos');
  const [shown, setShown] = useState(PAGE);
  const { data, error, loading } = useApi('/deals', { limit: 5000 });
  const all = data?.[tab] ?? [];
  const items = all.slice(0, shown);

  return (
    <div className="page">
      <h1>Deals & price changes</h1>
      {data && (
        <p className="lead">
          {data.previous
            ? `Changes between ${shortDate(data.previous)} and ${shortDate(data.latest)}.`
            : `Prices from ${shortDate(data.latest)}.`}
        </p>
      )}
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''}
            onClick={() => { setTab(t.key); setShown(PAGE); }}>
            {t.label}
            {data && <small>{data[t.key].length}</small>}
          </button>
        ))}
      </div>
      {error && <div className="error">{error.message}</div>}
      {loading && <p className="empty">Loading…</p>}
      {data && items.length === 0 && <p className="empty">Nothing here yet.</p>}
      <div className="grid">
        {items.map((p) => (
          <ProductCard
            key={p.id}
            p={p}
            extra={
              p.change != null && (
                <div className={`change ${p.change < 0 ? 'change-down' : 'change-up'}`}>
                  {p.change < 0 ? '▼' : '▲'} {ron(Math.abs(p.change))} ({p.changePct > 0 ? '+' : ''}{p.changePct}%) · was {ron(p.oldPrice)}
                </div>
              )
            }
          />
        ))}
      </div>
      {all.length > shown && (
        <div className="more-row">
          <button className="btn" onClick={() => setShown((n) => n + PAGE)}>
            Show more ({all.length - shown} left)
          </button>
        </div>
      )}
    </div>
  );
}

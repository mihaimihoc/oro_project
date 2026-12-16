import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { num, packLabel, ron, useApi } from '../api.js';
import ProductImage from '../components/ProductImage.jsx';
import SearchBox from '../components/SearchBox.jsx';

const SUGGEST = ['lapte', 'oua', 'unt', 'ulei', 'zahar', 'faina', 'cafea', 'detergent'];

function Group({ g, open }) {
  const [showAll, setShowAll] = useState(false);
  const items = showAll ? g.items : g.items.slice(0, 8);
  const max = g.maxUnit;
  return (
    <details className="card compare-group" open={open}>
      <summary>
        <div>
          <h2>{g.title}</h2>
          <small>{g.count} products · {num(g.minUnit)} – {num(g.maxUnit)} {g.unitLabel}</small>
        </div>
      </summary>
      <ol className="bars">
        {items.map((p, i) => (
          <li key={p.id}>
            <Link to={`/product/${p.id}`} className="bar-row" title={`${p.name}: ${num(p.unitPrice)} ${p.unitLabel}`}>
              <ProductImage src={p.image} size={96} className="thumb-sm" />
              <div className="bar-main">
                <div className="bar-label">
                  <span className="bar-name">{i === 0 && <span className="badge badge-good">Cheapest</span>} {p.name}</span>
                  <span className="bar-value">{num(p.unitPrice)} <small>{p.unitLabel}</small></span>
                </div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: `${Math.max(4, (p.unitPrice / max) * 100)}%` }} />
                </div>
                <div className="bar-sub">
                  {ron(p.effectivePrice)} · {packLabel(p.pack)}
                  {p.promoPrice && <span className="badge badge-promo">-{p.discountPct}%</span>}
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ol>
      {g.items.length > 8 && (
        <button className="link-btn" onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Show less' : `Show all ${g.items.length}`}
        </button>
      )}
    </details>
  );
}

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const { data, error, loading } = useApi(q ? '/compare' : null, { q });

  return (
    <div className="page">
      <h1>Compare by price per unit</h1>
      <p className="lead">Type a product type and see every matching Kaufland product ranked by RON per litre, kg or piece, grouped by type.</p>
      <SearchBox initial={q} placeholder="e.g. lapte, oua, unt…" onSubmit={(v) => v && setParams({ q: v })} />
      {!q && (
        <div className="chips">
          {SUGGEST.map((s) => <button key={s} className="chip" onClick={() => setParams({ q: s })}>{s}</button>)}
        </div>
      )}
      {error && <div className="error">{error.message}</div>}
      {loading && q && <p className="empty">Comparing…</p>}
      {data && data.groups.length === 0 && <p className="empty">Nothing found for “{q}”.</p>}
      {data && data.groups.length > 0 && (
        <p className="result-count">
          {data.groups.reduce((a, g) => a + g.count, 0)} products in {data.groups.length} groups
          {data.skipped > 0 && ` · ${data.skipped} without a pack size not shown`}
        </p>
      )}
      <div className="compare-list">
        {data?.groups.map((g, i) => <Group key={g.key} g={g} open={i < 2} />)}
      </div>
    </div>
  );
}

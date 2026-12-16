import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import SearchBox from '../components/SearchBox.jsx';
import ProductCard from '../components/ProductCard.jsx';

const PAGE = 48;

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'relevance';
  const promo = params.get('promo') === '1';

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const set = (key, value) => {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    setParams(next, { replace: key !== 'q' });
  };

  const load = (offset) => {
    setLoading(true);
    setError(null);
    api('/search', { q, category, sort, promo: promo ? 1 : '', limit: PAGE, offset })
      .then((d) => {
        setItems((prev) => (offset ? [...prev, ...d.items] : d.items));
        setTotal(d.total);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!q && !category && !promo) {
      setItems([]);
      setTotal(0);
      return;
    }
    load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, category, sort, promo]);

  return (
    <div className="page">
      <SearchBox initial={q} autoFocus={!q && !category} onSubmit={(v) => set('q', v)} />

      <div className="filters">
        <select value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sort by">
          <option value="relevance">Best match</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
          <option value="unit_asc">Price per L / kg</option>
          <option value="discount">Biggest discount</option>
        </select>
        <label className="toggle">
          <input type="checkbox" checked={promo} onChange={(e) => set('promo', e.target.checked ? '1' : '')} />
          Promo only
        </label>
        {category && (
          <button className="chip chip-active" onClick={() => set('category', '')} title="Remove category filter">
            {category} ✕
          </button>
        )}
        {q && <Link className="chip" to={`/compare?q=${encodeURIComponent(q)}`}>Compare "{q}" by unit price →</Link>}
      </div>

      {error && <div className="error">{error.message}</div>}
      {!q && !category && !promo && <p className="empty">Type a product name, a brand, or scan a barcode number (EAN).</p>}
      {(q || category || promo) && !loading && total === 0 && !error && <p className="empty">No products found.</p>}
      {total > 0 && <p className="result-count">{total.toLocaleString('ro-RO')} products</p>}

      <div className="grid">
        {items.map((p) => <ProductCard key={p.id} p={p} />)}
      </div>

      {items.length < total && (
        <button className="btn btn-wide" disabled={loading} onClick={() => load(items.length)}>
          {loading ? 'Loading…' : `Show more (${total - items.length} left)`}
        </button>
      )}
      {loading && items.length === 0 && <p className="empty">Loading…</p>}
    </div>
  );
}

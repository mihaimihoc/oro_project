import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { shortDate, useApi, useDebounced } from '../api.js';
import SearchBox from '../components/SearchBox.jsx';
import ProductCard from '../components/ProductCard.jsx';

const CHIPS = ['lapte', 'oua', 'paine', 'unt', 'cafea', 'banane', 'piept de pui', 'apa plata', 'bere', 'hartie igienica'];

export default function Home() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('q') || '');
  const debounced = useDebounced(text.trim(), 250);
  const query = debounced.length >= 2 ? debounced : '';
  const results = useApi(query ? '/search' : null, { q: query, limit: 12 });
  const stats = useApi('/stats');
  const deals = useApi('/deals', { limit: 8 });
  const cats = useApi('/categories');
  const s = stats.data;

  // keep ?q= in the URL so Back returns to the same results
  useEffect(() => {
    setParams(query ? { q: query } : {}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <div className="page">
      <section className="hero">
        <h1>Is it cheaper at Kaufland?</h1>
        <p>Search any product to see its Kaufland Timișoara price, how it changed over time, and compare it with the shop you're in.</p>
        <SearchBox initial={text} onChange={setText} onSubmit={(v) => setText(v)} />
        {!query && (
          <div className="chips">
            {CHIPS.map((c) => (
              <button key={c} className="chip" onClick={() => setText(c)}>{c}</button>
            ))}
          </div>
        )}
      </section>

      {query && (
        <section aria-live="polite">
          <div className="section-head">
            <h2>
              {results.data ? `${results.data.total.toLocaleString('ro-RO')} results for “${query}”` : 'Searching…'}
            </h2>
            {results.data?.total > 0 && (
              <Link to={`/compare?q=${encodeURIComponent(query)}`}>Compare by unit price →</Link>
            )}
          </div>
          {results.data?.total === 0 && <p className="empty">No products found for “{query}”.</p>}
          <div className="grid">
            {results.data?.items.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
          {results.data?.total > results.data?.items.length && (
            <Link className="btn btn-wide btn-center" to={`/search?q=${encodeURIComponent(query)}`}>
              See all {results.data.total.toLocaleString('ro-RO')} results
            </Link>
          )}
        </section>
      )}

      {s && (
        <section className="stats" aria-label="Database stats">
          <div className="stat"><b>{s.products?.toLocaleString('ro-RO')}</b><span>products tracked</span></div>
          <div className="stat"><b>{s.promos?.toLocaleString('ro-RO')}</b><span>on promo now</span></div>
          <div className="stat"><b>{s.days}</b><span>{s.days === 1 ? 'day' : 'days'} of history</span></div>
          <div className="stat"><b>{shortDate(s.latest)}</b><span>last update</span></div>
        </section>
      )}
      {stats.error && <div className="error">Can't reach the API: {stats.error.message}. Is the server running?</div>}

      <section>
        <div className="section-head">
          <h2>Biggest promotions</h2>
          <Link to="/deals">See all</Link>
        </div>
        <div className="grid">
          {deals.data?.promos.map((p) => <ProductCard key={p.id} p={p} />)}
        </div>
      </section>

      <section>
        <h2>Browse categories</h2>
        <div className="cat-list">
          {cats.data?.map((g) => (
            <details key={g.name} className="cat-group">
              <summary>
                <span>{g.name}</span>
                <small>{g.count}</small>
              </summary>
              <ul>
                {g.categories.map((c) => (
                  <li key={c.name}>
                    <Link to={`/search?category=${encodeURIComponent(c.name)}&sort=price_asc`}>
                      {c.name} <small>{c.count}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

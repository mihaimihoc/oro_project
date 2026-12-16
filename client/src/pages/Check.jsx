import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { packLabel, ron, useApi, useDebounced } from '../api.js';
import ProductImage from '../components/ProductImage.jsx';
import SearchBox from '../components/SearchBox.jsx';
import ShopCompare from '../components/ShopCompare.jsx';
import { PriceTag, UnitPrice } from '../components/ProductCard.jsx';

export default function Check() {
  const [params, setParams] = useSearchParams();
  const id = params.get('id');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 250);
  const results = useApi(query.length >= 2 && !id ? '/search' : null, { q: query, limit: 12 });
  const selected = useApi(id ? `/products/${id}` : null);

  const p = selected.data;

  return (
    <div className="page check-page">
      <h1>In-store check</h1>
      <p className="lead">In another shop? Find the product, type the price on the shelf, and see if Kaufland is cheaper.</p>

      {!id && (
        <>
          <SearchBox placeholder="Product name or barcode number…" autoFocus onChange={setText} />
          <ul className="pick-list">
            {results.data?.items.map((r) => (
              <li key={r.id}>
                <button className="pick" onClick={() => setParams({ id: r.id })}>
                  <ProductImage src={r.image} size={96} className="thumb-sm" />
                  <span className="pick-name">
                    {r.name}
                    <small>{packLabel(r.pack)}</small>
                  </span>
                  <b>{ron(r.effectivePrice)}</b>
                </button>
              </li>
            ))}
          </ul>
          {results.data?.total === 0 && <p className="empty">No products found.</p>}
        </>
      )}

      {id && p && (
        <div className="check-selected">
          <div className="card check-product">
            <ProductImage src={p.image} size={200} className="thumb-md" lazy={false} />
            <div>
              <Link to={`/product/${p.id}`} className="check-name">{p.name}</Link>
              <div className="product-meta">
                {packLabel(p.pack) && <span>{packLabel(p.pack)}</span>}
                <UnitPrice p={p} />
              </div>
              <PriceTag p={p} />
            </div>
          </div>
          <ShopCompare key={p.id} product={p} />
          <button className="btn btn-wide btn-ghost" onClick={() => setParams({})}>Check another product</button>
        </div>
      )}
      {id && selected.error && <div className="error">{selected.error.message}</div>}
    </div>
  );
}

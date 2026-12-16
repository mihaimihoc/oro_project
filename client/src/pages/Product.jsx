import { Link, useNavigate, useParams } from 'react-router-dom';
import { packLabel, ron, shortDate, useApi } from '../api.js';
import ProductImage from '../components/ProductImage.jsx';
import { PriceTag, UnitPrice } from '../components/ProductCard.jsx';
import PriceChart from '../components/PriceChart.jsx';
import ShopCompare from '../components/ShopCompare.jsx';
import { Icon } from '../components/Icon.jsx';
import ProductCard from '../components/ProductCard.jsx';

export default function Product() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: p, error, loading } = useApi(`/products/${id}`);

  if (loading && !p) return <p className="empty">Loading…</p>;
  if (error) return <div className="page"><div className="error">{error.message}</div></div>;
  if (!p) return null;

  return (
    <div className="page product-page">
      <button className="back" onClick={() => nav(-1)}><Icon name="back" size={18} /> Back</button>

      <div className="product-top">
        <div className="product-hero-img">
          <ProductImage src={p.image} size={600} alt={p.name} lazy={false} />
        </div>
        <div className="product-info">
          <div className="crumbs">
            <Link to={`/search?category=${encodeURIComponent(p.category)}&sort=price_asc`}>{p.category}</Link>
            {p.subcategory && p.subcategory !== p.category && <> › <span>{p.subcategory}</span></>}
          </div>
          <h1>{p.name}</h1>
          <div className="product-meta">
            {packLabel(p.pack) && <span>{packLabel(p.pack)}</span>}
            <UnitPrice p={p} />
          </div>
          <PriceTag p={p} large />
          <div className="badges">
            {p.promoPrice && <span className="badge badge-promo">Promo {p.promoLabel}</span>}
            {p.stats.points > 1 && p.stats.isLowest && <span className="badge badge-good">Lowest price recorded</span>}
            {p.outOfStock && <span className="badge badge-muted">Out of stock</span>}
            {!p.available && <span className="badge badge-muted">Not listed since {shortDate(p.lastSeen)}</span>}
          </div>
          <ShopCompare product={p} />
        </div>
      </div>

      <PriceChart history={p.history} />

      <section className="stats stats-small" aria-label="Price statistics">
        <div className="stat"><b>{ron(p.stats.min)}</b><span>lowest ({shortDate(p.stats.minDate)})</span></div>
        <div className="stat"><b>{ron(p.stats.max)}</b><span>highest</span></div>
        <div className="stat"><b>{ron(p.stats.avg)}</b><span>average</span></div>
        <div className="stat"><b>{p.stats.points}</b><span>price records since {shortDate(p.firstSeen)}</span></div>
      </section>

      {p.similar.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Other products in “{p.subcategory}”</h2>
          </div>
          <div className="grid">
            {p.similar.map((s) => <ProductCard key={s.id} p={s} />)}
          </div>
        </section>
      )}

      {p.description && (
        <details className="card description">
          <summary>Description, ingredients & nutrition</summary>
          <p>{p.description}</p>
        </details>
      )}
      <p className="fineprint">
        Product code {p.id}{p.ean && <> · EAN {p.ean}</>}
      </p>
    </div>
  );
}

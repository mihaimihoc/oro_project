import { Link } from 'react-router-dom';
import { num, packLabel, ron } from '../api.js';
import ProductImage from './ProductImage.jsx';

export function PriceTag({ p, large = false }) {
  return (
    <div className={`price-tag ${large ? 'large' : ''}`}>
      <span className={`price-now ${p.promoPrice ? 'is-promo' : ''}`}>{ron(p.effectivePrice)}</span>
      {p.promoPrice && <s className="price-old">{ron(p.price)}</s>}
    </div>
  );
}

export function UnitPrice({ p }) {
  if (p.unitPrice == null) return null;
  return (
    <span className="unit-price">
      {num(p.unitPrice)} {p.unitLabel}
    </span>
  );
}

export default function ProductCard({ p, extra }) {
  return (
    <Link to={`/product/${p.id}`} className="card product-card">
      <div className="product-img">
        <ProductImage src={p.image} />
        {p.promoPrice && <span className="badge badge-promo">-{p.discountPct}%</span>}
        {p.outOfStock && <span className="badge badge-muted">Out of stock</span>}
      </div>
      <div className="product-body">
        <h3 className="product-name">{p.name}</h3>
        <div className="product-meta">
          {packLabel(p.pack) && <span>{packLabel(p.pack)}</span>}
          <UnitPrice p={p} />
        </div>
        <PriceTag p={p} />
        {extra}
      </div>
    </Link>
  );
}

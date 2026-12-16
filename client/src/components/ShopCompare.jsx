import { useState } from 'react';
import { num, ron } from '../api.js';

// compares a shelf price from another shop with the Kaufland price
export default function ShopCompare({ product: p }) {
  const [value, setValue] = useState('');
  const other = parseFloat(value.replace(',', '.'));
  const valid = Number.isFinite(other) && other > 0;
  const k = p.effectivePrice;
  const diff = valid ? other - k : 0;
  const pct = valid ? Math.round((Math.abs(diff) / Math.max(other, k)) * 100) : 0;

  let verdict = null;
  if (valid) {
    if (Math.abs(diff) < 0.005) verdict = { cls: 'same', title: 'Same price', text: 'No difference between the shops.' };
    else if (diff > 0)
      verdict = { cls: 'kaufland', title: `Kaufland is ${ron(diff)} cheaper`, text: `You'd save ${pct}% by buying it at Kaufland.` };
    else
      verdict = { cls: 'other', title: `This shop is ${ron(-diff)} cheaper`, text: `Kaufland costs ${pct}% more. Buy it here.` };
  }

  return (
    <div className="shop-compare card">
      <label htmlFor={`other-${p.id}`} className="shop-compare-label">Price in the shop you're in</label>
      <div className="shop-compare-row">
        <div className="money-input">
          <input id={`other-${p.id}`} inputMode="decimal" placeholder="0,00" value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^0-9.,]/g, ''))} />
          <span>RON</span>
        </div>
        <div className="shop-compare-k">
          <span>Kaufland</span>
          <b>{ron(k)}</b>
        </div>
      </div>
      {verdict && (
        <div className={`verdict verdict-${verdict.cls}`} role="status">
          <strong>{verdict.title}</strong>
          <span>{verdict.text}</span>
          {p.promoPrice && <span className="verdict-note">Kaufland price includes promo {p.promoLabel} (regular {num(p.price)} RON).</span>}
        </div>
      )}
    </div>
  );
}

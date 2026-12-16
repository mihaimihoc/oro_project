import { q, normalize } from './db.js';

const UNIT_LABEL = { l: 'RON/L', kg: 'RON/kg', buc: 'RON/buc' };
const round2 = (n) => (n == null ? null : Math.round(n * 100) / 100);

export function latestDate() {
  return q("SELECT MAX(date) AS d FROM prices WHERE source = 'scrape'").get()?.d ?? null;
}

export function shape(r, latest = latestDate()) {
  const effective = r.promo_price ?? r.price;
  const unitPrice = r.pack_qty ? effective / r.pack_qty : null;
  return {
    id: r.id,
    name: r.name,
    group: r.group_name,
    category: r.category,
    subcategory: r.subcategory,
    image: r.image_url,
    ean: r.ean,
    pack: r.pack_unit ? { qty: r.pack_qty, unit: r.pack_unit } : null,
    weighted: !!r.is_weighted,
    price: r.price,
    promoPrice: r.promo_price,
    promoLabel: r.promo_label,
    effectivePrice: effective,
    discountPct: r.promo_price ? Math.round((1 - r.promo_price / r.price) * 100) : 0,
    unitPrice: round2(unitPrice),
    unitLabel: r.pack_unit ? UNIT_LABEL[r.pack_unit] : null,
    outOfStock: !!r.out_of_stock,
    available: r.last_seen === latest,
    priceDate: r.price_date,
    lastSeen: r.last_seen,
  };
}

// Relevance score: the name counts most, then the subcategory, so "lapte" puts
// plain milk above "Ciocolata cu lapte".
function relevance(r, nq) {
  const name = normalize(r.name);
  const sub = normalize(r.subcategory || '');
  const cat = normalize(r.category || '');
  const q = escapeRe(nq);
  let s = 0;
  const word = new RegExp(`(^|[^a-z])${q}([^a-z]|$)`);
  if (name === nq) s += 40;
  else if (new RegExp(`^${q}([^a-z]|$)`).test(name)) s += 30;
  else if (word.test(name)) s += 25;
  // prefix match ("banan" -> "Banane"), only from 4 letters so "unt" doesn't hit "Untar"
  else if (nq.length >= 4 && new RegExp(`^${q}`).test(name)) s += 24;
  else if (nq.length >= 4 && new RegExp(`(^|[^a-z])${q}`).test(name)) s += 16;
  else if (name.includes(nq)) s += 6;
  if (name.split(' ').length <= 3) s += 5;
  if (sub.startsWith(nq)) s += 14;
  else if (word.test(sub)) s += 6;
  if (cat.startsWith(nq)) s += 6;
  if (new RegExp(`\\b(cu|de|din|si|fara)\\s+${q}`).test(name)) s -= 20; // "iaurt cu banane"
  return s;
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORTS = {
  price_asc: (a, b) => a.effectivePrice - b.effectivePrice,
  price_desc: (a, b) => b.effectivePrice - a.effectivePrice,
  unit_asc: (a, b) => (a.unitPrice ?? Infinity) - (b.unitPrice ?? Infinity),
  discount: (a, b) => b.discountPct - a.discountPct,
  relevance: (a, b) => b.score - a.score || a.effectivePrice - b.effectivePrice,
};

export function search({ query = '', category, promo, sort = 'relevance', limit = 60, offset = 0, includeGone = false }) {
  const latest = latestDate();
  const nq = normalize(query);
  const where = [];
  const params = [];

  if (/^\d{5,}$/.test(nq)) {
    // barcode or product code
    where.push('(ean LIKE ? OR id = ?)');
    params.push(`%${nq}%`, nq);
  } else {
    for (const tok of nq.split(' ').filter(Boolean)) {
      where.push('search_text LIKE ?');
      params.push(`%${tok}%`);
    }
  }
  if (category) {
    where.push('(category = ? OR group_name = ? OR subcategory = ?)');
    params.push(category, category, category);
  }
  if (promo) where.push('promo_price IS NOT NULL');
  if (!includeGone) {
    where.push('last_seen = ?');
    params.push(latest);
  }

  const sql = `SELECT * FROM current_prices ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const rows = q(sql).all(...params);
  const items = rows.map((r) => ({ ...shape(r, latest), score: nq ? relevance(r, nq) : 0 }));
  items.sort(SORTS[sort] || SORTS.relevance);
  return { total: items.length, items: items.slice(offset, offset + limit) };
}

// group matches by subcategory and sort each group by price per unit
export function compare(query) {
  const { items } = search({ query, limit: 100000 });
  const groups = new Map();
  for (const it of items) {
    if (it.unitPrice == null) continue;
    // key includes the unit so powdered milk (kg) isn't ranked with liquid milk (L)
    const sub = it.subcategory || 'Altele';
    const key = `${sub}|${it.pack.unit}`;
    if (!groups.has(key)) groups.set(key, { key, subcategory: sub, category: it.category, score: 0, items: [] });
    const g = groups.get(key);
    g.items.push(it);
    g.score = Math.max(g.score, it.score);
  }
  const all = [...groups.values()];
  const result = all
    .map((g) => {
      const dup = all.filter((o) => o.subcategory === g.subcategory).length > 1;
      g.title = dup ? `${g.subcategory} (${UNIT_LABEL[g.items[0].pack.unit]})` : g.subcategory;
      g.items.sort(SORTS.unit_asc);
      const units = g.items.map((i) => i.unitPrice);
      return {
        ...g,
        count: g.items.length,
        unitLabel: g.items[0].unitLabel,
        minUnit: units[0],
        maxUnit: units[units.length - 1],
        medianUnit: units[Math.floor(units.length / 2)],
      };
    })
    .sort((a, b) => b.score - a.score || b.count - a.count);
  return { query, groups: result, skipped: items.filter((i) => i.unitPrice == null).length };
}

export function product(id) {
  const latest = latestDate();
  const row = q('SELECT * FROM current_prices WHERE id = ?').get(id);
  if (!row) return null;
  const history = q(
    'SELECT date, price, promo_price AS promoPrice, promo_label AS promoLabel, source FROM prices WHERE product_id = ? ORDER BY date'
  ).all(id);
  const eff = history.map((h) => h.promoPrice ?? h.price);
  const min = Math.min(...eff);
  const max = Math.max(...eff);
  const p = shape(row, latest);
  return {
    ...p,
    description: row.description,
    firstSeen: row.first_seen,
    history,
    stats: {
      min,
      max,
      avg: round2(eff.reduce((a, b) => a + b, 0) / eff.length),
      minDate: history[eff.indexOf(min)].date,
      points: history.length,
      isLowest: p.effectivePrice <= min,
    },
    similar: q(
      `SELECT * FROM current_prices WHERE subcategory = ? AND id != ? AND last_seen = ? AND pack_qty IS NOT NULL`
    )
      .all(row.subcategory, id, latest)
      .map((r) => shape(r, latest))
      .sort(SORTS.unit_asc)
      .slice(0, 8),
  };
}

export function deals(limit = 40) {
  const latest = latestDate();
  const promos = q('SELECT * FROM current_prices WHERE promo_price IS NOT NULL AND last_seen = ?')
    .all(latest)
    .map((r) => shape(r, latest))
    .sort(SORTS.discount)
    .slice(0, limit);

  const prev = q('SELECT MAX(date) AS d FROM prices WHERE date < ?').get(latest)?.d ?? null;
  let drops = [];
  let rises = [];
  if (prev) {
    const rows = q(
      `SELECT c.*, COALESCE(o.promo_price, o.price) AS old_effective
       FROM current_prices c JOIN prices o ON o.product_id = c.id AND o.date = ?
       WHERE c.price_date = ? AND COALESCE(o.promo_price, o.price) != COALESCE(c.promo_price, c.price)`
    ).all(prev, latest);
    const changes = rows.map((r) => {
      const p = shape(r, latest);
      return { ...p, oldPrice: r.old_effective, change: round2(p.effectivePrice - r.old_effective),
               changePct: Math.round((p.effectivePrice / r.old_effective - 1) * 100) };
    });
    drops = changes.filter((c) => c.change < 0).sort((a, b) => a.changePct - b.changePct).slice(0, limit);
    rises = changes.filter((c) => c.change > 0).sort((a, b) => b.changePct - a.changePct).slice(0, limit);
  }
  return { latest, previous: prev, promos, drops, rises };
}

export function categories() {
  const latest = latestDate();
  const rows = q(
    `SELECT group_name AS grp, category, COUNT(*) AS n FROM products WHERE last_seen = ?
     GROUP BY group_name, category ORDER BY group_name, category`
  ).all(latest);
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.grp)) groups.set(r.grp, { name: r.grp, count: 0, categories: [] });
    const g = groups.get(r.grp);
    g.count += r.n;
    g.categories.push({ name: r.category, count: r.n });
  }
  return [...groups.values()];
}

export function stats() {
  const latest = latestDate();
  const s = q(
    `SELECT COUNT(*) AS products, SUM(promo_price IS NOT NULL) AS promos FROM current_prices WHERE last_seen = ?`
  ).get(latest);
  const d = q(
    `SELECT MIN(date) AS first, COUNT(DISTINCT date) AS days, COUNT(*) AS points,
            SUM(source = 'mock') AS mockPoints FROM prices`
  ).get();
  const lastRun = q('SELECT * FROM scrape_runs ORDER BY id DESC LIMIT 1').get() ?? null;
  return { ...s, ...d, latest, lastRun };
}

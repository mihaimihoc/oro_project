// Builds the basket problem from current prices and runs optimizer/basket.py on it.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT, q, normalize } from './db.js';
import { compare, latestDate } from './products.js';

const SCRIPT = path.join(ROOT, 'optimizer', 'basket.py');
const PYTHON = process.env.KPRICE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const UNIT = { l: 'L', kg: 'kg', buc: 'buc' };
const MAX_ITEMS = 20;

// Kaufland names start with the brand ("Zuzu", "K-Classic", "Vdr")
function brandOf(name) {
  const w = name.split(/\s+/);
  return w[0].length <= 2 && w[1] ? `${w[0]} ${w[1]}` : w[0];
}

const brandRe = (brand) =>
  new RegExp(`(^|[^a-z0-9])${normalize(brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`);

function pickGroup(query, groupKey) {
  const { groups } = compare(query);
  const group = groups.find((g) => g.key === groupKey) || groups[0] || null;
  return { groups, group };
}

// types, unit and brands for one row of the list
export function basketOptions(query, groupKey) {
  const { groups, group } = pickGroup(query, groupKey);
  const brands = new Map();
  for (const it of group?.items ?? []) {
    const name = brandOf(it.name);
    const k = normalize(name);
    if (!brands.has(k)) brands.set(k, { name, count: 0 });
    brands.get(k).count++;
  }
  return {
    // drop weak matches, e.g. shower gels "cu lapte" when searching lapte
    groups: groups
      .filter((g, i) => i === 0 || g === group || g.score >= Math.max(groups[0].score - 15, 10))
      .slice(0, 12)
      .map((g) => ({ key: g.key, title: g.title, count: g.count, unit: UNIT[g.items[0].pack.unit] })),
    group: group?.key ?? null,
    unit: group ? UNIT[group.items[0].pack.unit] : null,
    brands: [...brands.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  };
}

const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def);

function runSolver(problem) {
  return new Promise((resolve, reject) => {
    const child = spawn(PYTHON, [SCRIPT], { windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill(), 60_000);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`Could not start Python (${PYTHON}): ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(out));
      } catch {
        reject(new Error(`Optimizer failed (exit ${code}): ${err.trim().split('\n').pop() || 'no output'}`));
      }
    });
    child.stdin.end(JSON.stringify(problem));
  });
}

// cost of the same basket on every date where all its products have a price
function basketHistory(picks) {
  if (!picks.length) return [];
  const ids = [...new Set(picks.map((p) => p.id))];
  const rows = q(
    `SELECT product_id AS id, date, COALESCE(promo_price, price) AS paid, price FROM prices
     WHERE product_id IN (${ids.map(() => '?').join(',')}) ORDER BY date`
  ).all(...ids);
  const byDate = new Map();
  for (const r of rows) {
    if (!byDate.has(r.date)) byDate.set(r.date, new Map());
    byDate.get(r.date).set(r.id, r);
  }
  const out = [];
  for (const [date, m] of byDate) {
    if (!ids.every((id) => m.has(id))) continue;
    let paid = 0;
    let regular = 0;
    for (const p of picks) {
      paid += m.get(p.id).paid * p.qty;
      regular += m.get(p.id).price * p.qty;
    }
    out.push({ date, cost: Math.round(paid * 100) / 100, regular: Math.round(regular * 100) / 100 });
  }
  return out;
}

export async function optimizeBasket(body) {
  const latest = latestDate();
  const budget = body.budget === null || body.budget === '' || body.budget === undefined ? null : num(body.budget, null);
  if (budget !== null && !(budget > 0)) return { status: 'error', message: 'The budget must be a positive number.' };
  const raw = Array.isArray(body.items) ? body.items.slice(0, MAX_ITEMS) : [];
  if (!raw.length) return { status: 'error', message: 'Add at least one item to the list.' };

  const items = [];
  const products = new Map();
  const notes = [];
  for (const [idx, r] of raw.entries()) {
    const query = String(r.query || '').trim().slice(0, 80);
    if (!query) continue;
    const key = String(r.key ?? idx);
    const want = num(r.want);
    const min = Math.min(Math.max(num(r.min), 0), want);
    if (!(want > 0)) return { status: 'error', message: `Set a wanted quantity for “${query}”.` };
    const { group } = pickGroup(query, r.group);
    if (!group) return { status: 'error', message: `No Kaufland products found for “${query}”.` };

    const exclude = new Set(Array.isArray(r.exclude) ? r.exclude.map(String) : []);
    const brand = String(r.brand || '').trim();
    const re = brand ? brandRe(brand) : null;
    const ranked = [...group.items].sort((a, b) => b.score - a.score || a.effectivePrice - b.effectivePrice);
    let cands = ranked
      .map((p, rank) => ({ p, rank }))
      .filter(({ p }) => !exclude.has(p.id) && !p.outOfStock && p.effectivePrice > 0 && p.pack?.qty > 0);
    const preferred = (p) => !!re && re.test(normalize(p.name));
    if (brand && r.brandMode === 'only') {
      cands = cands.filter(({ p }) => preferred(p));
      if (!cands.length) return { status: 'error', message: `No “${brand}” products in “${group.title}”.` };
    } else if (brand && !cands.some(({ p }) => preferred(p))) {
      notes.push(`No “${brand}” products found for “${query}”, so any brand was used.`);
    }
    if (!cands.length) return { status: 'error', message: `All products for “${query}” are excluded.` };

    for (const { p } of cands) products.set(p.id, p);
    items.push({
      key,
      name: query,
      group: group.key,
      groupTitle: group.title,
      unit: UNIT[group.items[0].pack.unit],
      min,
      want,
      priority: Math.min(Math.max(Math.round(num(r.priority, 2)), 1), 3),
      brand: brand || null,
      brandMode: brand ? (r.brandMode === 'only' ? 'only' : 'prefer') : null,
      preferBrand: !!brand && r.brandMode !== 'only',
      candidates: cands.map(({ p, rank }) => ({
        id: p.id,
        price: p.effectivePrice,
        size: p.weighted ? 1 : p.pack.qty,
        weighted: p.weighted,
        preferred: preferred(p),
        rank,
      })),
    });
  }
  if (!items.length) return { status: 'error', message: 'Add at least one item to the list.' };

  const result = await runSolver({ budget, items, whatIfStep: num(body.whatIfStep, 10) || 10 });

  const enrich = (sol) => {
    if (!sol) return sol;
    return {
      ...sol,
      items: sol.items.map((s) => ({
        ...s,
        picks: s.picks.map((pk) => ({ ...pk, product: products.get(pk.id) })),
      })),
    };
  };
  for (const k of ['best', 'lp', 'whatIf', 'fullList']) result[k] = enrich(result[k]);
  // explain what the preferred brand cost extra, or why it wasn't bought
  const brandNotes = {};
  for (const it of items) {
    if (!it.preferBrand || !result.best) continue;
    const sol = result.best.items.find((s) => s.key === it.key);
    const pref = it.candidates.filter((c) => c.preferred);
    if (!pref.length || !sol.picks.length) continue;
    const unit = (c) => c.price / c.size;
    const cheapest = Math.min(...it.candidates.map(unit));
    const byId = new Map(it.candidates.map((c) => [c.id, c]));
    const extra = sol.picks
      .filter((p) => byId.get(p.id)?.preferred)
      .reduce((a, p) => a + p.amount * (unit(byId.get(p.id)) - cheapest), 0);
    const share = sol.got > 0 ? sol.preferred / sol.got : 0;
    const bestPref = Math.min(...pref.map(unit));
    brandNotes[it.key] = {
      brand: it.brand,
      status: share >= 0.999 ? 'all' : share > 0 ? 'part' : 'none',
      extra: Math.round(extra * 100) / 100,
      unitPrice: Math.round(bestPref * 100) / 100,
      cheapestUnitPrice: Math.round(cheapest * 100) / 100,
      extraPct: Math.round((bestPref / cheapest - 1) * 100),
    };
  }
  const allPicks = (result.best?.items ?? []).flatMap((s) => s.picks.map((p) => ({ id: p.id, qty: p.qty })));

  return {
    ...result,
    date: latest,
    notes,
    items: items.map(({ candidates, preferBrand, ...it }) => ({ ...it, candidates: candidates.length, brandNote: brandNotes[it.key] ?? null })),
    variables: items.reduce((a, it) => a + it.candidates.length + 1 + (it.preferBrand ? 1 : 0), 0),
    history: basketHistory(allPicks),
  };
}


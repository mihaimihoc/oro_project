import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, num, post, ron, shortDate, useDebounced } from '../api.js';
import { Icon } from '../components/Icon.jsx';
import ProductImage from '../components/ProductImage.jsx';

const STORE = 'kprice-basket-v1';
const PRIORITY = [
  { v: 1, label: 'Low' },
  { v: 2, label: 'Medium' },
  { v: 3, label: 'High' },
];
let nextKey = Date.now();
const newItem = (o = {}) => ({
  key: String(nextKey++), query: '', group: null, min: 0, want: 1, priority: 2, brand: '', brandMode: 'prefer',
  exclude: [], ...o,
});
const EXAMPLE = {
  budget: 80,
  noLimit: false,
  items: [
    newItem({ query: 'lapte', min: 2, want: 4, priority: 3 }),
    newItem({ query: 'oua', min: 10, want: 20, priority: 3 }),
    newItem({ query: 'cascaval', min: 0.4, want: 1, priority: 2 }),
    newItem({ query: 'paste', min: 0.5, want: 1.5, priority: 2 }),
    newItem({ query: 'ciocolata', min: 0, want: 0.3, priority: 1, brand: 'Milka' }),
  ],
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s?.items?.length) return s;
  } catch { /* ignore */ }
  return EXAMPLE;
}

const qty = (n, unit) => {
  if (n == null) return '–';
  if (unit === 'buc') return `${Math.round(n * 100) / 100} buc`;
  if (n < 1 && n > 0) return `${Math.round(n * 1000)} ${unit === 'L' ? 'ml' : 'g'}`;
  return `${num(n).replace(/,00$/, '').replace(/(,\d)0$/, '$1')} ${unit}`;
};

function ItemRow({ item, onChange, onRemove, index }) {
  const q = useDebounced(item.query.trim(), 350);
  const [opts, setOpts] = useState(null);
  useEffect(() => {
    if (q.length < 2) return setOpts(null);
    let alive = true;
    api('/basket/options', { q, group: item.group })
      .then((o) => {
        if (!alive) return;
        setOpts(o);
        if (o.group !== item.group) onChange({ group: o.group });
      })
      .catch(() => alive && setOpts(null));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, item.group]);

  const unit = opts?.unit;
  const step = unit === 'buc' ? 1 : 0.1;
  // a saved brand stays selectable even if this type doesn't have it
  const brands = opts?.brands ?? [];
  const brandList = item.brand && !brands.some((b) => b.name.toLowerCase() === item.brand.toLowerCase())
    ? [{ name: item.brand, count: 0 }, ...brands] : brands;
  return (
    <li className="card basket-item">
      <div className="basket-item-head">
        <span className="basket-num">{index + 1}</span>
        <input className="basket-query" value={item.query} placeholder="What do you need? e.g. lapte"
          aria-label="Product" onChange={(e) => onChange({ query: e.target.value, group: null, exclude: [], brand: '' })} />
        <button className="icon-btn" onClick={onRemove} aria-label="Remove item" title="Remove"><Icon name="close" size={18} /></button>
      </div>

      {opts && opts.groups.length === 0 && <p className="hint">No Kaufland products found for “{q}”.</p>}
      {opts && opts.groups.length > 0 && (
        <>
          <div className="field">
            <label htmlFor={`type-${item.key}`}>Type</label>
            <select id={`type-${item.key}`} value={item.group || ''} onChange={(e) => onChange({ group: e.target.value, exclude: [], brand: '' })}>
              {opts.groups.map((g) => (
                <option key={g.key} value={g.key}>{g.title} ({g.count} products)</option>
              ))}
            </select>
          </div>
          <div className="field-row">
            <label className="field">
              <span>At least</span>
              <div className="unit-input">
                <input type="number" min="0" step={step} value={item.min}
                  onChange={(e) => onChange({ min: e.target.value })} />
                <em>{unit}</em>
              </div>
            </label>
            <label className="field">
              <span>Want</span>
              <div className="unit-input">
                <input type="number" min="0" step={step} value={item.want}
                  onChange={(e) => onChange({ want: e.target.value })} />
                <em>{unit}</em>
              </div>
            </label>
          </div>
          <div className="field">
            <span>Priority</span>
            <div className="seg seg-full" role="group" aria-label="Priority">
              {PRIORITY.map((p) => (
                <button key={p.v} className={item.priority === p.v ? 'active' : ''} onClick={() => onChange({ priority: p.v })}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor={`brand-${item.key}`}>Brand</label>
              <select id={`brand-${item.key}`} value={brandList.find((b) => b.name.toLowerCase() === item.brand.toLowerCase())?.name ?? ''}
                onChange={(e) => onChange({ brand: e.target.value })}>
                <option value="">Any brand</option>
                {brandList.map((b) => (
                  <option key={b.name} value={b.name}>{b.name}{b.count ? ` (${b.count})` : ' (none in this type)'}</option>
                ))}
              </select>
            </div>
            <div className="field field-narrow">
              <label htmlFor={`rule-${item.key}`}>Brand rule</label>
              <select id={`rule-${item.key}`} value={item.brandMode} disabled={!item.brand} onChange={(e) => onChange({ brandMode: e.target.value })}>
                <option value="prefer">Prefer</option>
                <option value="only">Only this</option>
              </select>
            </div>
          </div>
          {item.exclude.length > 0 && (
            <p className="hint">
              {item.exclude.length} product{item.exclude.length > 1 ? 's' : ''} excluded ·{' '}
              <button className="link-btn" onClick={() => onChange({ exclude: [] })}>Undo</button>
            </p>
          )}
        </>
      )}
    </li>
  );
}

function Coverage({ got, want, min }) {
  const pct = Math.min(100, (got / want) * 100);
  return (
    <div className="cov-track" title={`${Math.round(pct)}% of what you want`}>
      <div className={`cov-fill ${pct >= 99.9 ? 'full' : ''}`} style={{ width: `${pct}%` }} />
      {min > 0 && <div className="cov-min" style={{ left: `${Math.min(100, (min / want) * 100)}%` }} />}
    </div>
  );
}

function ItemResult({ info, sol, onExclude }) {
  const short = sol.got < info.want - 1e-6;
  return (
    <li className="res-item">
      <div className="res-item-head">
        <div>
          <strong>{info.name}</strong> <small className="muted">· {info.groupTitle}</small>
        </div>
        <span className="res-qty">{qty(sol.got, info.unit)} <small>of {qty(info.want, info.unit)}</small></span>
      </div>
      <Coverage got={sol.got} want={info.want} min={info.min} />
      <div className="res-tags">
        {info.min > 0 && <span className="badge badge-muted">min {qty(info.min, info.unit)}</span>}
        {short && <span className="badge badge-warn">Cut by budget</span>}
        {!short && <span className="badge badge-good">Fully covered</span>}
        {sol.bought > info.want + 1e-6 && (
          <span className="badge badge-muted">+{qty(sol.bought - info.want, info.unit)} extra (whole packs)</span>
        )}
        {info.brand && <span className="badge badge-muted">{info.brandMode === 'only' ? 'Only' : 'Prefer'} {info.brand}</span>}
      </div>
      {info.brandNote && (
        <p className="brand-note">
          {info.brandNote.status === 'all' && (info.brandNote.extra > 0.005
            ? <>All {info.brandNote.brand}: it costs <b>{ron(info.brandNote.extra)} more</b> than the cheapest option, and your budget allows it.</>
            : <>All {info.brandNote.brand}, and it is also the cheapest option.</>)}
          {info.brandNote.status === 'part' && <>Partly {info.brandNote.brand}: the budget wasn't enough to take all of it in
            {' '}{info.brandNote.brand} ({num(info.brandNote.unitPrice)} vs {num(info.brandNote.cheapestUnitPrice)} RON per {info.unit}).</>}
          {info.brandNote.status === 'none' && <>{info.brandNote.brand} not picked: it costs {num(info.brandNote.unitPrice)} RON per {info.unit},
            {' '}{info.brandNote.extraPct}% more than the cheapest ({num(info.brandNote.cheapestUnitPrice)} RON), and with this budget that money
            buys more of your list. Raise the budget or choose “Only this”.</>}
        </p>
      )}
      {sol.picks.length === 0 && <p className="hint">Nothing bought: other items gave more value for the money.</p>}
      <ul className="pick-rows">
        {sol.picks.map((pk) => {
          const p = pk.product;
          return (
            <li key={pk.id} className="pick-row">
              <ProductImage src={p.image} size={96} className="thumb-sm" />
              <div className="pick-main">
                <Link to={`/product/${p.id}`} className="pick-title">{p.name}</Link>
                <small className="muted">
                  {p.weighted ? `${qty(pk.qty, 'kg')} × ${ron(p.effectivePrice)}/kg` : `${pk.qty} × ${ron(p.effectivePrice)}`}
                  {p.promoPrice && <span className="badge badge-promo">-{p.discountPct}%</span>}
                </small>
              </div>
              <strong className="pick-cost">{ron(pk.cost)}</strong>
              <button className="icon-btn" title="Exclude this product and re-optimize" aria-label={`Exclude ${p.name}`}
                onClick={() => onExclude(info.key, p.id)}>
                <Icon name="close" size={16} />
              </button>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

function Insights({ r }) {
  const best = r.best;
  const full = r.fullList;
  const rows = []; // [title, text, LP term]
  if (r.mustHaveCost != null && r.items.some((i) => i.min > 0))
    rows.push(['Minimum budget',
      <>Only the “At least” amounts cost <b>{ron(r.mustHaveCost)}</b>. With less money there is no solution.</>,
      'feasibility']);
  if (full) {
    const enough = r.budget == null || full.cost <= r.budget + 0.005;
    rows.push(['Everything you want',
      enough
        ? <>The full “Want” amount of every item costs <b>{ron(full.cost)}</b> with the cheapest brands
            {r.budget != null && <>, so your budget covers it all</>}
            {best.cost > full.cost + 0.005 && <>. You pay {ron(best.cost - full.cost)} more for your preferred brands</>}.</>
        : <>The full “Want” amount of every item costs <b>{ron(full.cost)}</b>. Your budget is {ron(r.budget)},{' '}
            <b>{ron(full.cost - r.budget)} short</b>, so something gets cut: the optimizer cuts where you lose the least
            (low priority, expensive per unit).</>,
      null]);
  }
  if (full && r.naive && r.naive.cost > full.cost + 0.005) {
    const save = r.naive.cost - full.cost;
    rows.push(['Money saved',
      <>Buying a typical product for each item (the middle price per L, kg or piece of its type) would cost{' '}
        <b>{ron(r.naive.cost)}</b> for the full list. The cheapest choice costs {ron(full.cost)}:{' '}
        <b className="good">{ron(save)} less ({Math.round((save / r.naive.cost) * 100)}%)</b>.</>,
      'optimal vs baseline']);
  }
  if (r.lp?.budgetShadow > 0.0001)
    rows.push(['Value of 1 more RON',
      <>Right now every extra RON would get you about <b>{num(r.lp.budgetShadow)}% more</b> of your list.</>,
      'shadow price of the budget (dual value)']);
  if (r.whatIf) {
    const changed = r.whatIf.items
      .map((w) => {
        const info = r.items.find((i) => i.key === w.key);
        const before = best.items.find((b) => b.key === w.key);
        return w.got > before.got + 1e-6 ? `${info.name} ${qty(before.got, info.unit)} → ${qty(w.got, info.unit)}` : null;
      })
      .filter(Boolean);
    rows.push([`With ${r.whatIf.step} RON more`,
      <>You would get <b>{num(r.whatIf.score)}%</b> of your list instead of {num(best.score)}%
        {changed.length > 0 && <>: {changed.join(', ')}</>}.</>,
      'sensitivity analysis']);
  }
  if (r.lp && r.lp.score > best.score + 0.05)
    rows.push(['Whole packs',
      <>If you could buy part of a pack you would get {num(r.lp.score)}% instead of {num(best.score)}%. The{' '}
        {num(r.lp.score - best.score)}% difference is because packs only come whole.</>,
      'LP relaxation vs integer solution']);
  return (
    <section className="card insights">
      <h2>What the numbers say</h2>
      <dl className="insight-list">
        {rows.map(([title, text, term]) => (
          <div key={title} className="insight">
            <dt>{title}{term && <span className="lp-term">{term}</span>}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function History({ rows }) {
  if (rows.length < 2) return null;
  const first = rows[0].cost;
  return (
    <section className="card insights">
      <h2>This basket over time</h2>
      <p className="hint">What exactly these products would have cost on earlier dates.</p>
      <table className="table">
        <thead><tr><th>Date</th><th>Cost</th><th>vs first</th></tr></thead>
        <tbody>
          {[...rows].reverse().map((h) => {
            const d = h.cost - first;
            return (
              <tr key={h.date}>
                <td>{shortDate(h.date)}</td>
                <td>{ron(h.cost)}</td>
                <td className={d < 0 ? 'change-down' : d > 0 ? 'change-up' : ''}>{d === 0 ? '–' : `${d > 0 ? '+' : ''}${num(d)}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Model({ r }) {
  const I = r.items.length;
  const P = r.items.filter((i) => i.brandMode === 'prefer').length;
  return (
    <details className="card model">
      <summary><h2>The math behind it</h2></summary>
      <p>The basket is a <b>mixed-integer linear program</b> solved with HiGHS (SciPy). For this list it has{' '}
        <b>{r.variables}</b> variables and <b>{2 * I + 2 * P + (r.budget != null ? 1 : 0)}</b> constraints.</p>
      <dl>
        <dt>Variables</dt>
        <dd><code>n<sub>j</sub></code>: packs of product j (whole number; kg for products sold by weight).<br />
          <code>y<sub>i</sub></code>: useful amount of item i, between 0 and the amount you want <code>w<sub>i</sub></code>.
          {P > 0 && <><br /><code>z<sub>i</sub></code>: the part of y<sub>i</sub> that is your preferred brand.</>}</dd>
        <dt>Objective</dt>
        <dd>maximize <code>100 · Σ p<sub>i</sub> · y<sub>i</sub> / w<sub>i</sub> / Σ p<sub>i</sub></code>: the share of your list
          covered, weighted by priority p (1, 2 or 3).
          {P > 0 && <> Then, with a much smaller weight, <code>+ 0.05 · Σ z<sub>i</sub> / w<sub>i</sub></code>: as much of your preferred brands as possible.</>}
          {' '}Ties go to the cheapest basket.</dd>
        <dt>Constraints</dt>
        <dd>
          <code>y<sub>i</sub> ≤ Σ s<sub>j</sub> · n<sub>j</sub></code>: you can only use what you buy (s = pack size)<br />
          <code>Σ s<sub>j</sub> · n<sub>j</sub> ≥ m<sub>i</sub></code>: every must-have amount m is reached<br />
          {P > 0 && <><code>z<sub>i</sub> ≤ Σ<sub>brand</sub> s<sub>j</sub> · n<sub>j</sub></code>, <code>z<sub>i</sub> ≤ y<sub>i</sub></code>: preferred amount comes from that brand's products<br /></>}
          {r.budget != null && <><code>Σ c<sub>j</sub> · n<sub>j</sub> ≤ {num(r.budget)}</code>: total price stays within the budget<br /></>}
          <code>n<sub>j</sub> ≥ 0</code>, integer for packs
        </dd>
        <dt>Brands</dt>
        <dd>“Only this” removes other brands' products from the model. “Prefer” adds the small z bonus: covering your list always
          comes first, so the preferred brand is bought whenever the budget allows, and cheaper brands are used when money is tight.</dd>
      </dl>
      <p className="hint">Prices: Kaufland Timișoara on {shortDate(r.date)}, promo price when there is one.</p>
    </details>
  );
}

export default function Basket() {
  const [state, setState] = useState(load);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const resultsRef = useRef(null);

  useEffect(() => localStorage.setItem(STORE, JSON.stringify(state)), [state]);

  const setItem = (key, patch) =>
    setState((s) => ({ ...s, items: s.items.map((it) => (it.key === key ? { ...it, ...patch } : it)) }));

  async function optimize(next = state, scroll = true) {
    setBusy(true);
    setError(null);
    try {
      const body = {
        budget: next.noLimit ? null : next.budget,
        items: next.items.filter((i) => i.query.trim()).map((i) => ({ ...i, min: Number(i.min) || 0, want: Number(i.want) || 0 })),
      };
      const r = await post('/basket/optimize', body);
      if (r.status === 'error') {
        setError(r.message);
        setResult(null);
      } else setResult(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      if (scroll) requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  function exclude(itemKey, productId) {
    const next = {
      ...state,
      items: state.items.map((it) => (it.key === itemKey ? { ...it, exclude: [...it.exclude, productId] } : it)),
    };
    setState(next);
    optimize(next, false);
  }

  const best = result?.best;
  const infoByKey = useMemo(() => Object.fromEntries((result?.items ?? []).map((i) => [i.key, i])), [result]);

  return (
    <div className="page basket-page">
      <h1>Basket optimizer</h1>
      <p className="lead">List what you need and your budget. Kprice picks the Kaufland products and amounts that cover as much of
        your list as possible for that money.</p>

      <div className="basket-layout">
        <div className="basket-editor">
          <section className="card basket-budget">
            <label className="field">
              <span>Budget</span>
              <div className="unit-input unit-input-lg">
                <input type="number" min="1" step="1" value={state.budget} disabled={state.noLimit}
                  onChange={(e) => setState((s) => ({ ...s, budget: e.target.value }))} />
                <em>RON</em>
              </div>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={state.noLimit} onChange={(e) => setState((s) => ({ ...s, noLimit: e.target.checked }))} />
              No limit (buy the whole list)
            </label>
          </section>

          <ul className="basket-items">
            {state.items.map((it, i) => (
              <ItemRow key={it.key} item={it} index={i} onChange={(patch) => setItem(it.key, patch)}
                onRemove={() => setState((s) => ({ ...s, items: s.items.filter((x) => x.key !== it.key) }))} />
            ))}
          </ul>
          <div className="basket-actions">
            <button className="btn btn-ghost" onClick={() => setState((s) => ({ ...s, items: [...s.items, newItem()] }))}>
              <Icon name="plus" size={16} /> Add item
            </button>
            <button className="link-btn" onClick={() => { setState({ ...EXAMPLE, items: EXAMPLE.items.map(({ key, ...rest }) => newItem(rest)) }); setResult(null); }}>
              Reset to example
            </button>
          </div>
          <button className="btn btn-wide" onClick={() => optimize()} disabled={busy}>
            {busy ? 'Optimizing…' : 'Optimize basket'}
          </button>
        </div>

        <div className="basket-results" aria-live="polite" ref={resultsRef}>
          {error && <div className="error">{error}</div>}
          {!result && !error && (
            <p className="empty">Set your list and budget, then press <b>Optimize basket</b>.</p>
          )}
          {result?.notes?.map((n) => <p key={n} className="hint">{n}</p>)}

          {result?.status === 'infeasible' && (
            <div className="card verdict-box">
              <h2>Budget too small</h2>
              <p>{result.message}</p>
              <button className="btn" onClick={() => {
                const next = { ...state, budget: Math.ceil(result.mustHaveCost), noLimit: false };
                setState(next);
                optimize(next);
              }}>Use {Math.ceil(result.mustHaveCost)} RON</button>
            </div>
          )}

          {best && (
            <>
              <section className="card basket-summary">
                <div className="sum-tile">
                  <small>Total</small>
                  <strong>{ron(best.cost)}</strong>
                  {result.budget != null && <small>of {ron(result.budget)} budget</small>}
                </div>
                <div className="sum-tile">
                  <small>List covered</small>
                  <strong className={best.score >= 99.99 ? 'good' : ''}>{num(best.score)}%</strong>
                  <small>weighted by priority</small>
                </div>
                {result.budget != null && (
                  <div className="sum-tile">
                    <small>Left over</small>
                    <strong>{ron(Math.max(0, result.budget - best.cost))}</strong>
                  </div>
                )}
              </section>

              <section className="card">
                <h2>Your basket</h2>
                <ul className="res-items">
                  {best.items.map((s) => (
                    <ItemResult key={s.key} info={infoByKey[s.key]} sol={s} onExclude={exclude} />
                  ))}
                </ul>
              </section>

              <Insights r={result} />
              <History rows={result.history} />
              <Model r={result} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

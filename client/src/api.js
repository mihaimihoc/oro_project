import { useEffect, useState } from 'react';

export async function api(path, params = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
  ).toString();
  const res = await fetch(`/api${path}${qs ? `?${qs}` : ''}`);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.json();
}

export async function post(path, body) {
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.json();
}

// fetches on mount and whenever the params change
export function useApi(path, params, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    if (!path) return setState({ data: null, error: null, loading: false });
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    api(path, params)
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((error) => alive && setState({ data: null, error, loading: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps ?? [path, JSON.stringify(params)]);
  return state;
}

export function useDebounced(value, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export const ron = (n) => (n == null ? '–' : `${n.toFixed(2).replace('.', ',')} RON`);
export const num = (n) => (n == null ? '–' : n.toFixed(2).replace('.', ','));

export function packLabel(pack) {
  if (!pack) return null;
  const { qty, unit } = pack;
  if (unit === 'l') return qty < 1 ? `${Math.round(qty * 1000)} ml` : `${num(qty).replace(',00', '')} L`;
  if (unit === 'kg') return qty < 1 ? `${Math.round(qty * 1000)} g` : `${num(qty).replace(',00', '')} kg`;
  return `${qty} buc`;
}

export function shortDate(iso) {
  if (!iso) return '–';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

// the image CDN can resize on the fly
export function thumb(url, size = 300) {
  if (!url || !url.includes('dhmedia.io')) return url;
  const t = btoa(JSON.stringify([{ resize: { width: size, height: size } }, { webp: {} }]));
  return `${url}?t=${t}`;
}

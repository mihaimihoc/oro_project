import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './db.js';
import { categories, compare, deals, product, search, stats } from './products.js';
import { basketOptions, optimizeBasket } from './basket.js';

const app = express();
// not PORT: dev tools set PORT for the Vite server
const PORT = Number(process.env.KPRICE_PORT) || 3001;

const int = (v, def, max) => Math.min(Math.max(parseInt(v, 10) || def, 0), max);

app.get('/api/stats', (req, res) => res.json(stats()));

app.get('/api/categories', (req, res) => res.json(categories()));

app.get('/api/search', (req, res) => {
  const { q = '', category, promo, sort } = req.query;
  res.json(
    search({
      query: String(q).slice(0, 100),
      category: category ? String(category) : undefined,
      promo: promo === '1' || promo === 'true',
      sort: String(sort || 'relevance'),
      limit: int(req.query.limit, 60, 500),
      offset: int(req.query.offset, 0, 100000),
    })
  );
});

app.get('/api/compare', (req, res) => {
  const query = String(req.query.q || '').trim().slice(0, 100);
  if (!query) return res.status(400).json({ error: 'Missing ?q=' });
  res.json(compare(query));
});

app.get('/api/deals', (req, res) => res.json(deals(int(req.query.limit, 40, 5000))));

app.get('/api/products/:id', (req, res) => {
  const p = product(req.params.id);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  res.json(p);
});

app.get('/api/basket/options', (req, res) => {
  const query = String(req.query.q || '').trim().slice(0, 80);
  if (!query) return res.status(400).json({ error: 'Missing ?q=' });
  res.json(basketOptions(query, req.query.group ? String(req.query.group) : undefined));
});

app.post('/api/basket/optimize', express.json({ limit: '100kb' }), async (req, res, next) => {
  try {
    res.json(await optimizeBasket(req.body || {}));
  } catch (e) {
    next(e);
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown endpoint' }));

const dist = path.join(ROOT, 'client', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

app.listen(PORT, () => console.log(`Kprice API on http://localhost:${PORT}`));

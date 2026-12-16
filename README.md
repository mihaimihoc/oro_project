# Kprice

**Kprice** tracks Kaufland Timișoara prices over time so you can answer *"is it cheaper at Kaufland?"*
while standing in another shop.

- **Search** ~11,000 Kaufland products (name, brand or barcode/EAN).
- **Price history** chart for every product (regular price vs. price with promo).
- **Compare by unit price**: type `lapte` and see all milk ranked by RON/L, grouped by type
  (fresh, UHT, powder…), so "ciocolată cu lapte" doesn't pollute the results.
- **In-store check**: pick a product, type the shelf price in the shop you're in, get a verdict.
- **Deals**: biggest current promotions, price drops and price increases since the last scrape.
- **Basket optimizer** (linear programming): list what you need (minimum and wanted amount, priority, optional
  brand) and a budget; a mixed-integer linear program picks the Kaufland products and pack counts that cover the
  most of the list for that money. See [Basket optimizer](#basket-optimizer-linear-programming).

Real data: prices come from Kaufland Timișoara's store on Glovo
(<https://glovoapp.com/ro/ro/timisoara/stores/kaufland-timi>), which is marked *"Preț ca în magazin"*
(same price as in the shop).

## Architecture

```
Glovo web API ──► scraper/ (Python) ──► data/kprice.db (SQLite) ──► server/ (Express API) ──► client/ (React)
                        │                                                     
                        └──► data/raw/YYYY-MM-DD.json.gz  (raw daily snapshot = proof of real data)
```

| Folder | What |
|---|---|
| `scraper/` | `scrape.py` downloads every product; `units.py` reads pack sizes from names (`1,5 l`, `6x0.5L`, `500G`); `reparse.py` re-applies the parser to old data |
| `scripts/` | Windows Task Scheduler scripts for automatic daily scraping |
| `optimizer/` | `basket.py`: the basket MILP (SciPy + HiGHS), called by the server through stdin/stdout |
| `server/` | Express REST API reading SQLite with Node's built-in `node:sqlite` |
| `client/` | React + Vite + Recharts, mobile-first (bottom tab bar on phones) |
| `data/` | `kprice.db`, raw snapshots, logs |

### How the scraper works

The Glovo website loads products from a public JSON API. The scraper makes the same calls (~450 requests, ~8 minutes, with a 0.6 s pause between requests):

1. Download the store page → ~135 category slugs (e.g. `lapte-si-produse-vegetale-c.56870910`) and 25 top-level groups.
2. `GET api.glovoapp.com/v4/stores/73270/addresses/307479/content/main?nodeType=DEEP_LINK&link=<slug>` → first products and the list of the category's sections.
3. `GET .../content/partial?component=section&id=<id>` → the rest of each section.
4. **Search pass.** Products sold per kg (loose fruit, vegetables, meat, cheese) are not in any Glovo category,
   and category sections stop at 100 products. So the scraper also opens Glovo's store search
   (`...kaufland-timi?search=banane`) for ~80 staple words plus the names of sections that hit 100, and reads the
   results from the server-rendered page. Staple searches only add per-kg products (search also returns loosely
   related items). If Glovo answers "no results" (throttling), it waits and retries.
5. Save one price row per product per day. Running twice the same day just updates that day.

To run only the search pass (adds to today's data): `python scraper/scrape.py --search-only`.

Each product has Kaufland's product code, name, price, promo price + label, image URL, description, EAN barcode,
category and subcategory.

### Database (SQLite)

```
products(id, name, group_name, category, subcategory, image_url, description, ean,
         pack_qty, pack_unit, is_weighted, search_text, first_seen, last_seen)
prices(product_id, date, price, promo_price, promo_label, out_of_stock, source)   -- PK (product_id, date)
scrape_runs(id, started_at, finished_at, run_date, product_count, request_count, error_count, status, raw_file)
```

`prices.source` is `'scrape'` for real data and `'mock'` for generated demo history, so the two are never mixed up
in the database.


## Setup

Requirements: **Python 3.10+** and **Node.js 22.13+** (for the built-in `node:sqlite`).

```powershell
npm install          # root helper (concurrently)
npm run setup        # pip install requests, numpy, scipy + npm install in server/ and client/
```

## Run

```powershell
npm run scrape       # collect today's prices (~8 min)
npm run dev          # API on :3001 + website on http://localhost:5173
```

Open <http://localhost:5173>. On a phone on the same Wi-Fi, use the "Network" address Vite prints
(e.g. `http://192.168.1.107:5173`).

Production-style (one server): `npm run build` then `npm start` → <http://localhost:3001>.

Quick scraper test (a few categories only): `python scraper/scrape.py --only lapte oua`.
Parser tests: `npm test`.

## Automatic scraping (Windows Task Scheduler)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\register_task.ps1              # daily at 10:00
powershell -ExecutionPolicy Bypass -File scripts\register_task.ps1 -Time 08:30
powershell -ExecutionPolicy Bypass -File scripts\register_task.ps1 -Weekly      # Wednesdays (new Kaufland offers)
```

- Check: `Get-ScheduledTask -TaskName Kprice-Scraper | Get-ScheduledTaskInfo`
- Run now: `Start-ScheduledTask -TaskName Kprice-Scraper`
- Remove: `powershell -ExecutionPolicy Bypass -File scripts\unregister_task.ps1`
- Log: `data\logs\scheduler.log`. If the PC was off at the scheduled time, the task runs when it is back on.

## Basket optimizer (linear programming)

The problem: *"I have X RON for this week's shopping. Which Kaufland products, and how many of each, give me as
much of my list as possible?"* Data: today's real Kaufland prices (promo price when there is one) and pack sizes
parsed from product names.

For each list item *i* the server finds candidate products *j* (the item's product type from the Compare
grouping, minus excluded products; with *"Only this brand"* only that brand). `optimizer/basket.py` then solves:

| | |
|---|---|
| **Data** | c<sub>j</sub> price per pack · s<sub>j</sub> pack size (L, kg or buc) · m<sub>i</sub> minimum · w<sub>i</sub> wanted amount · p<sub>i</sub> priority 1–3 · B budget |
| **Variables** | n<sub>j</sub> ≥ 0 packs of product j (integer; real kg for products sold by weight) · 0 ≤ y<sub>i</sub> ≤ w<sub>i</sub> useful amount of item i · 0 ≤ z<sub>i</sub> ≤ y<sub>i</sub> part of it in the preferred brand |
| **Objective** | max 100 · Σ p<sub>i</sub> y<sub>i</sub> / w<sub>i</sub> / Σ p<sub>i</sub> + β · Σ z<sub>i</sub> / w<sub>i</sub> − ε · Σ c<sub>j</sub> n<sub>j</sub> |
| **Constraints** | y<sub>i</sub> ≤ Σ<sub>j∈C(i)</sub> s<sub>j</sub> n<sub>j</sub> (use only what you buy) · z<sub>i</sub> ≤ Σ<sub>j∈P(i)</sub> s<sub>j</sub> n<sub>j</sub> (preferred brand's products) · Σ<sub>j∈C(i)</sub> s<sub>j</sub> n<sub>j</sub> ≥ m<sub>i</sub> (must-haves) · Σ c<sub>j</sub> n<sub>j</sub> ≤ B (budget) |

The objective has three goals in strict order (β = 0.05, ε = 10⁻⁵): 1. cover as much of the list as possible
(priority-weighted %); 2. then buy as much of the *preferred brands* as possible; 3. then pay as little as possible.
So *"Prefer"* buys the preferred brand whenever the budget allows it and falls back to cheaper brands only when
that money buys more of the list. Without a budget (or a large one) the budget constraint is not binding, its shadow
price is 0, and the model returns the cheapest full list in the preferred brands.

Besides the main MILP the page reports: the minimum budget for the must-haves, the cheapest full list, the saving vs. a
typical basket (median price per unit for each item), the **shadow price of the budget** (dual value from the LP relaxation:
score points per extra RON), a what-if with +10 RON, the LP-vs-integer gap, and what the chosen basket cost on earlier
dates. Each pick has an ✕ to exclude that product and re-solve.

## API

| Endpoint | Returns |
|---|---|
| `GET /api/stats` | product count, promos, days of history, last scrape run |
| `GET /api/search?q=&category=&promo=1&sort=relevance\|price_asc\|price_desc\|unit_asc\|discount&limit=&offset=` | products with current price and unit price; a numeric `q` searches barcodes |
| `GET /api/compare?q=lapte` | matches grouped by subcategory + unit, ranked by RON/L, RON/kg or RON/piece |
| `GET /api/products/:id` | product, full price history, min/max/avg, cheapest alternatives |
| `GET /api/deals` | current promos, price drops and increases vs. the previous scrape |
| `GET /api/categories` | group → category tree with counts |
| `GET /api/basket/options?q=lapte&group=` | product types for a list item, its unit and brands |
| `POST /api/basket/optimize` | `{budget, items:[{query, group, min, want, priority, brand, brandMode, exclude}]}` → optimal basket and analysis |

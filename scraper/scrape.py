"""Scrapes every Kaufland Timisoara product from Glovo into data/kprice.db (one price row per day).

    python scraper/scrape.py               full run
    python scraper/scrape.py --limit 3     first 3 categories only
    python scraper/scrape.py --search-only

Flow: store page -> category slugs, then content/main per group (-sc.) and category (-c.),
then content/partial for the sections that weren't inlined.
"""
import argparse
import datetime as dt
import gzip
import json
import logging
import random
import re
import sqlite3
import sys
import time
from pathlib import Path

import requests

from units import normalize, parse_pack

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
DB_PATH = DATA / "kprice.db"
RAW_DIR = DATA / "raw"
LOG_DIR = DATA / "logs"
SCHEMA = Path(__file__).resolve().parent / "schema.sql"

STORE_URL = "https://glovoapp.com/ro/ro/timisoara/stores/kaufland-timi"
API = "https://api.glovoapp.com"
STORE_ID = 73270
ADDRESS_ID = 307479
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                  "Chrome/131.0 Safari/537.36",
    "Accept": "application/json",
    "Accept-Language": "ro-RO,ro;q=0.9",
    "Origin": "https://glovoapp.com",
    "Referer": "https://glovoapp.com/",
    "glovo-app-platform": "web",
    "glovo-app-type": "customer",
    "glovo-language-code": "ro",
    "glovo-location-city-code": "TIM",
}

HTML_HEADERS = {
    "User-Agent": HEADERS["User-Agent"],
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ro-RO,ro;q=0.9,en;q=0.8",
}

# these only repeat products from the normal categories
SKIP_SLUGS = {"promotii-pr", "cele-mai-vandute-ts"}

log = logging.getLogger("kprice")


class Client:
    def __init__(self, delay):
        self.s = requests.Session()
        self.s.headers.update(HEADERS)
        self.delay = delay
        self.requests = 0
        self.errors = 0

    def get(self, url, as_json=True):
        # search pages return "no results" if we send the JSON API headers
        headers = None if as_json else HTML_HEADERS
        for attempt in range(4):
            time.sleep(self.delay + random.uniform(0, self.delay / 2))
            self.requests += 1
            try:
                r = (self.s.get(url, timeout=30) if as_json
                     else requests.get(url, headers=headers, cookies=self.s.cookies, timeout=30))
                if r.status_code == 200:
                    return r.json() if as_json else r.text
                log.warning("HTTP %s for %s", r.status_code, url)
                if r.status_code not in (429, 500, 502, 503, 504):
                    break
            except (requests.RequestException, ValueError) as e:
                log.warning("Error %s for %s", e, url)
            time.sleep(5 * (attempt + 1))
        self.errors += 1
        return None

    def content_main(self, slug):
        return self.get(f"{API}/v4/stores/{STORE_ID}/addresses/{ADDRESS_ID}/content/main"
                        f"?nodeType=DEEP_LINK&link={slug}")

    def content_uri(self, uri):
        return self.get(API + uri)


def find_slugs(html):
    text = html.replace('\\"', '"').replace("\\u0026", "&")
    slugs = []
    for s in re.findall(r"link=([a-z0-9\-]+(?:\.\d+)?)", text):
        if s not in slugs and s not in SKIP_SLUGS:
            slugs.append(s)
    groups = [s for s in slugs if "-sc." in s]
    # -s. links are age-restricted tobacco sections, the API answers 400 for those
    cats = [s for s in slugs if "-c." in s]
    return groups, cats


def iter_tiles(obj):
    """Yield every PRODUCT_TILE 'data' dict anywhere inside a JSON response."""
    if isinstance(obj, dict):
        if obj.get("type") == "PRODUCT_TILE" and isinstance(obj.get("data"), dict):
            yield obj
        for v in obj.values():
            yield from iter_tiles(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from iter_tiles(v)


def find_eans(tile):
    m = re.search(r'"eans":\s*"([0-9,; ]+)"', json.dumps(tile.get("actions", [])))
    return m.group(1).replace(";", ",").replace(" ", "") if m else None


def parse_tile(tile, group, category, section):
    d = tile["data"]
    promos = [p for p in (d.get("promotions") or []) if p.get("price") is not None]
    if not promos and d.get("promotion") and d["promotion"].get("price") is not None:
        promos = [d["promotion"]]
    best = min(promos, key=lambda p: p["price"]) if promos else None
    tracking = d.get("tracking") or {}
    is_weighted = bool(tracking.get("isWeightedProduct"))
    name = (d.get("name") or "").strip()
    sub = tracking.get("subCategory") or section
    qty, unit = parse_pack(name, is_weighted, hint=f"{sub} {category} {group}")
    return {
        "id": str(d.get("externalId") or d.get("storeProductId") or d.get("id")),
        "name": name,
        "group_name": group,
        "category": category,
        "subcategory": sub,
        "image_url": d.get("imageUrl"),
        "description": (d.get("description") or "").strip() or None,
        "ean": find_eans(tile),
        "pack_qty": qty,
        "pack_unit": unit,
        "is_weighted": int(is_weighted),
        "price": float(d["price"]),
        "promo_price": float(best["price"]) if best else None,
        "promo_label": best.get("title") if best else None,
        "out_of_stock": int(bool(d.get("outOfStock"))),
        "search_text": normalize(f"{name} | {sub} | {category}"),
    }


# Products sold by the kg aren't in any category and sections stop at 100 items,
# so some products can only be found through search. term -> (group, category).
_FRUIT = ("Fructe si legume", "Fructe proaspete")
_VEG = ("Fructe si legume", "Legume proaspete")
_MEAT = ("Macelarie si Peste", "Carne proaspata (la kg)")
_FISH = ("Macelarie si Peste", "Peste proaspat (la kg)")
_CHEESE = ("Lactate, branzeturi si oua", "Branzeturi (la kg)")
_DELI = ("Mezeluri", "Mezeluri (la kg)")
_NUTS = ("Bacanie", "Nuci si seminte (vrac)")
SEARCH_TERMS = {
    **{t: _FRUIT for t in ["banane", "mere", "pere", "portocale", "clementine", "mandarine", "lamai", "grepfrut",
                           "kiwi", "struguri", "pepene", "piersici", "nectarine", "prune", "caise", "cirese",
                           "capsuni", "ananas", "rodii", "fructe vrac"]},
    **{t: _VEG for t in ["rosii", "castraveti", "ardei", "gogosari", "cartofi", "ceapa", "usturoi", "morcovi",
                         "varza", "conopida", "broccoli", "dovlecei", "vinete", "telina", "sfecla", "ciuperci",
                         "praz", "ridichi", "salata", "legume vrac", "dovleac", "pastarnac"]},
    **{t: _MEAT for t in ["piept de pui", "pulpe pui", "aripi pui", "pui intreg", "carne porc", "ceafa", "cotlet",
                          "muschi", "pulpa porc", "costita", "carne vita", "carne tocata", "mici", "carnati proaspeti",
                          "carne curcan", "miel"]},
    **{t: _FISH for t in ["peste", "somon", "crap", "pastrav", "macrou", "dorada"]},
    **{t: _CHEESE for t in ["cascaval", "telemea", "branza", "branza vrac", "mozzarella"]},
    **{t: _DELI for t in ["salam", "sunca", "parizer", "kaizer", "slanina", "pastrama"]},
    **{t: _NUTS for t in ["nuci", "alune", "migdale", "seminte"]},
}

_RSC_CHUNK = re.compile(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)', re.S)


def parse_search_page(html):
    """Return the PRODUCT_ROW data dicts of a Glovo store search page (server-rendered Next.js payload)."""
    rsc = "".join(json.loads(c) for c in _RSC_CHUNK.findall(html))
    i = rsc.find('"slug":"search-results","elements":')
    if i < 0:
        return []
    arr, _ = json.JSONDecoder().raw_decode(rsc, rsc.index("[", i))
    return [e["data"] for e in arr if isinstance(e, dict) and e.get("type") in ("PRODUCT_ROW", "PRODUCT_TILE")]


def parse_row(d, group, category):
    """Search results have no tracking info, so category comes from the keyword and weight from the text."""
    promo = d.get("promotion") if isinstance(d.get("promotion"), dict) else None
    if promo and promo.get("price") is None:
        promo = None
    desc = (d.get("description") or "").strip()
    name = (d.get("name") or "").strip()
    is_weighted = "per kg" in desc.lower() or name.lower().rstrip().endswith(("/kg", " kg"))
    image = d.get("imageUrl")
    if not image and str(d.get("imageId", "")).startswith("dh:"):
        image = "https://glovo.dhmedia.io/image/" + d["imageId"][3:]
    qty, unit = parse_pack(name, is_weighted, hint=f"{category} {group}")
    return {
        "id": str(d.get("externalId") or d.get("storeProductId") or d.get("id")),
        "name": name,
        "group_name": group,
        "category": category,
        "subcategory": category,
        "image_url": image,
        "description": desc or None,
        "ean": None,
        "pack_qty": qty,
        "pack_unit": unit,
        "is_weighted": int(is_weighted),
        "price": float(d["price"]),
        "promo_price": float(promo["price"]) if promo else None,
        "promo_label": promo.get("title") if promo else None,
        "out_of_stock": int(bool(d.get("outOfStock"))),
        "search_text": normalize(f"{name} | {category} | {group}"),
    }


def search_pass(client, products, extra_terms):
    """Add products only reachable through search. Never overrides data found in categories.

    SEARCH_TERMS (staples) only add per-kg products, because search also returns loosely related items
    (e.g. "banane" finds a banana-flavoured vape). extra_terms (titles of sections cut at 100) add everything.
    """
    terms = {t: (gc, True) for t, gc in SEARCH_TERMS.items()}
    for t, gc in extra_terms.items():
        terms[t] = (gc, False)
    for i, (term, ((group, category), weighted_only)) in enumerate(terms.items(), 1):
        rows = []
        for attempt in range(3):
            html = client.get(f"{STORE_URL}?search={requests.utils.quote(term)}", as_json=False)
            try:
                rows = parse_search_page(html) if html else []
            except ValueError as e:
                log.warning("Could not parse search page for %r: %s", term, e)
            # "no results" usually means we're being throttled
            if rows or not html or "NoResultError" not in html:
                break
            wait = 20 * (attempt + 1)
            log.warning("Search %r returned 'no results', retrying in %ds", term, wait)
            time.sleep(wait)
        else:
            client.errors += 1
            log.warning("Search %r still empty after retries (throttled?)", term)
        time.sleep(1.0)
        before = len(products)
        for d in rows:
            try:
                p = parse_row(d, group, category)
            except (KeyError, TypeError, ValueError):
                continue
            if p["id"] not in products:
                if weighted_only and not p["is_weighted"]:
                    continue
                products[p["id"]] = p
            elif p["is_weighted"] and not products[p["id"]]["is_weighted"]:
                products[p["id"]]["is_weighted"] = 1
        log.info("[search %d/%d] %r: %d results, +%d new (total %d)", i, len(terms), term, len(rows),
                 len(products) - before, len(products))


def scrape(client, limit=None, only=None, search_only=False):
    if search_only:
        products = {}
        search_pass(client, products, {})
        return list(products.values())

    log.info("Downloading store page")
    html = client.get(STORE_URL, as_json=False)
    if not html:
        raise RuntimeError("Could not download the store page")
    groups, cats = find_slugs(html)
    log.info("Found %d groups and %d categories", len(groups), len(cats))

    cat_group = {}
    for g in groups:
        resp = client.content_main(g)
        if not resp:
            continue
        title = resp.get("data", {}).get("title")
        if not title or title.startswith("#"):  # "#trending" and similar aren't real groups
            continue
        for c in re.findall(r"[a-z0-9\-]+-c\.\d+", json.dumps(resp)):
            cat_group.setdefault(c, title)

    # ungrouped categories go last so a product keeps its normal category (first one wins)
    cats = [c for c in cats if c in cat_group] + [c for c in cats if c not in cat_group]
    if only:
        cats = [c for c in cats if any(o in c for o in only)]
    if limit:
        cats = cats[:limit]

    products = {}
    capped = {}  # sections cut off at 100 products, searched later
    for i, slug in enumerate(cats, 1):
        resp = client.content_main(slug)
        if not resp:
            continue
        data = resp.get("data", {})
        category = data.get("title") or slug
        group = cat_group.get(slug) or category
        before = len(products)
        for block in data.get("body", []):
            bdata = block.get("data", {})
            section = bdata.get("title")
            if block.get("type") == "CONTENT_PLACEHOLDER" and bdata.get("contentUri"):
                part = client.content_uri(bdata["contentUri"])
                tiles = iter_tiles(part) if part else []
            else:
                tiles = iter_tiles(block)
            tiles = list(tiles)
            if len(tiles) >= 100 and section:
                capped[normalize(section)] = (group, category)
            for t in tiles:
                try:
                    p = parse_tile(t, group, category, section)
                except (KeyError, TypeError, ValueError) as e:
                    log.warning("Skipping bad tile in %s: %s", slug, e)
                    continue
                products.setdefault(p["id"], p)
        log.info("[%d/%d] %s: +%d products (total %d)", i, len(cats), category,
                 len(products) - before, len(products))

    if not only and not limit:
        log.info("%d sections were cut at 100 products: %s", len(capped), ", ".join(capped))
        search_pass(client, products, capped)
    return list(products.values())


def open_db():
    DATA.mkdir(exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript(SCHEMA.read_text(encoding="utf8"))
    return con


def save(con, products, day):
    with con:
        for p in products:
            con.execute(
                """INSERT INTO products (id, name, group_name, category, subcategory, image_url, description, ean,
                                         pack_qty, pack_unit, is_weighted, search_text, first_seen, last_seen)
                   VALUES (:id, :name, :group_name, :category, :subcategory, :image_url, :description, :ean,
                           :pack_qty, :pack_unit, :is_weighted, :search_text, :day, :day)
                   ON CONFLICT(id) DO UPDATE SET
                       name=excluded.name, group_name=excluded.group_name, category=excluded.category,
                       subcategory=excluded.subcategory, image_url=excluded.image_url,
                       description=COALESCE(excluded.description, products.description),
                       ean=COALESCE(excluded.ean, products.ean), pack_qty=excluded.pack_qty,
                       pack_unit=excluded.pack_unit, is_weighted=excluded.is_weighted,
                       search_text=excluded.search_text, last_seen=excluded.last_seen""",
                {**p, "day": day})
            con.execute(
                """INSERT INTO prices (product_id, date, price, promo_price, promo_label, out_of_stock, source)
                   VALUES (?, ?, ?, ?, ?, ?, 'scrape')
                   ON CONFLICT(product_id, date) DO UPDATE SET price=excluded.price,
                       promo_price=excluded.promo_price, promo_label=excluded.promo_label,
                       out_of_stock=excluded.out_of_stock, source='scrape'""",
                (p["id"], day, p["price"], p["promo_price"], p["promo_label"], p["out_of_stock"]))


def main():
    ap = argparse.ArgumentParser(description="Scrape Kaufland Timisoara prices from Glovo")
    ap.add_argument("--limit", type=int, help="only scrape the first N categories (testing)")
    ap.add_argument("--only", nargs="+", help="only categories whose slug contains one of these words")
    ap.add_argument("--search-only", action="store_true",
                    help="only run the search pass (per-kg products); adds to today's data")
    ap.add_argument("--delay", type=float, default=0.6, help="seconds between requests")
    args = ap.parse_args()
    partial_run = bool(args.limit or args.only or args.search_only)

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    day = dt.date.today().isoformat()
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
        handlers=[logging.StreamHandler(sys.stdout),
                  logging.FileHandler(LOG_DIR / f"scrape-{day}.log", encoding="utf8")])

    con = open_db()
    started = dt.datetime.now().isoformat(timespec="seconds")
    run_id = con.execute("INSERT INTO scrape_runs (started_at, run_date, status) VALUES (?, ?, 'running')",
                         (started, day)).lastrowid
    con.commit()

    client = Client(args.delay)
    status, products, raw_file = "failed", [], None
    try:
        products = scrape(client, args.limit, args.only, args.search_only)
        if products:
            raw_file = RAW_DIR / (f"{day}.json.gz" if not partial_run else f"{day}-partial-{run_id}.json.gz")
            with gzip.open(raw_file, "wt", encoding="utf8") as f:
                json.dump({"date": day, "store": STORE_URL, "products": products}, f, ensure_ascii=False)
            save(con, products, day)
            status = "ok" if client.errors == 0 and not partial_run else "partial"
    except Exception:
        log.exception("Scrape failed")
    finally:
        con.execute("""UPDATE scrape_runs SET finished_at=?, product_count=?, request_count=?, error_count=?,
                       status=?, raw_file=? WHERE id=?""",
                    (dt.datetime.now().isoformat(timespec="seconds"), len(products), client.requests,
                     client.errors, status, raw_file and raw_file.name, run_id))
        con.commit()
        con.close()
    log.info("Done: %d products, %d requests, %d errors, status=%s",
             len(products), client.requests, client.errors, status)
    return 0 if status != "failed" else 1


if __name__ == "__main__":
    sys.exit(main())

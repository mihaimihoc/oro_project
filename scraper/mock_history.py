"""Demo price history (Sep - Dec 2026) for ~50 common products.

Rows are saved with source = 'mock' and only before a product's first real price,
so scraped data is never overwritten. --remove deletes them again.
"""
import argparse
import datetime as dt
import random
import sqlite3
import sys
from pathlib import Path

from scrape import DB_PATH, ROOT, open_db

# weekly, on Wednesdays (when Kaufland offers change)
START = dt.date(2026, 9, 2)
WEEKS = [START + dt.timedelta(weeks=i) for i in range(14)]

# how each product's price moves; LAST_DROP / LAST_RISE change in the last week so they show up in Deals
DROPPED = "dropped"
ROSE = "rose"
PROMOS = "promos"
WAVY = "wavy"
LAST_DROP = "last_drop"
LAST_RISE = "last_rise"

# (product id, search term, story)
PRODUCTS = [
    ("09700041", "banane", PROMOS),
    ("00106600", "banane", ROSE),
    ("00138381", "mere", WAVY),
    ("09700170", "rosii", LAST_DROP),
    ("09700951", "rosii cherry", PROMOS),
    ("09700122", "cartofi", LAST_RISE),
    ("09700093", "ceapa", ROSE),
    ("09700108", "lamai", PROMOS),
    ("09700146", "portocale", DROPPED),
    ("09700151", "castraveti", WAVY),
    ("00403723", "lapte", LAST_RISE),
    ("00400570", "lapte zuzu", PROMOS),
    ("00400512", "lapte napolact", PROMOS),
    ("00010423", "lapte uht", DROPPED),
    ("00071561", "oua", ROSE),
    ("00600630", "oua 30", DROPPED),
    ("00042167", "unt", ROSE),
    ("00600051", "unt albalact", PROMOS),
    ("00404944", "iaurt", WAVY),
    ("00048837", "smantana", ROSE),
    ("20341850", "cascaval napolact", PROMOS),
    ("00028544", "cascaval", DROPPED),
    ("00501811", "telemea", PROMOS),
    ("00136738", "piept de pui", LAST_DROP),
    ("00701140", "piept pui", PROMOS),
    ("00125857", "pulpe pui", ROSE),
    ("20918776", "carne tocata", WAVY),
    ("20736817", "ceafa porc", PROMOS),
    ("20342370", "parizer", ROSE),
    ("00140140", "salam", WAVY),
    ("20347940", "paine", ROSE),
    ("00119091", "paine cereale", PROMOS),
    ("00026525", "faina", DROPPED),
    ("03600320", "faina titan", ROSE),
    ("03900296", "ulei floarea", LAST_DROP),
    ("03900401", "ulei spornic", PROMOS),
    ("00131806", "paste", WAVY),
    ("00025225", "orez", ROSE),
    ("02401300", "jacobs", ROSE),
    ("00121508", "nescafe", PROMOS),
    ("20854369", "dorna", WAVY),
    ("20792967", "coca cola", LAST_RISE),
    ("20678719", "pepsi", PROMOS),
    ("20678625", "bere ursus", PROMOS),
    ("02500147", "ciocolata milka", DROPPED),
    ("02802914", "biscuiti", PROMOS),
    ("00147040", "hartie igienica", ROSE),
    ("00080740", "detergent", PROMOS),
    ("20698723", "sampon", WAVY),
    ("00171320", "pasta de dinti", DROPPED),
]

DESCRIBE = {
    DROPPED: "Price DROPPED: regular price was higher in Sept/Oct, came down later",
    ROSE: "Price WENT UP: regular price was lower in Sept/Oct, increased later",
    PROMOS: "PAST PROMOS: same regular price, with 2-3 promo weeks in the past",
    WAVY: "UP AND DOWN: small price changes + one past promo",
    LAST_DROP: "DROPPED THIS WEEK: higher until 2 Dec, cheaper now (Deals > Price drops)",
    LAST_RISE: "WENT UP THIS WEEK: cheaper until 2 Dec, more expensive now (Deals > Price increases)",
}


def shelf(p):
    """Round to a typical shelf price ending in 9 (e.g. 5.49, 12.99)."""
    p = max(p, 0.49)
    return round(round(p * 10) / 10 - 0.01, 2) if p >= 1 else round(p, 2)


def history(story, regular, rnd):
    """Return [(date, price, promo_price, promo_label)] for the 14 weeks."""
    n = len(WEEKS)
    prices = [regular] * n

    if story == DROPPED:
        k = rnd.randint(5, 10)
        old = regular * rnd.uniform(1.10, 1.25)
        prices = [old if i < k else regular for i in range(n)]
    elif story == ROSE:
        k1 = rnd.randint(3, 6)
        k2 = rnd.randint(8, 12)
        old = regular * rnd.uniform(0.80, 0.90)
        mid = (old + regular) / 2
        prices = [old if i < k1 else mid if i < k2 else regular for i in range(n)]
    elif story == LAST_DROP:
        old = regular * rnd.uniform(1.12, 1.22)
        prices = [old] * n
    elif story == LAST_RISE:
        old = regular * rnd.uniform(0.85, 0.92)
        prices = [old * (0.95 if i < 5 else 1.0) for i in range(n)]
    elif story == WAVY:
        level = regular
        for i in range(n):
            if i % 3 == 0:
                level = regular * rnd.uniform(0.94, 1.06)
            prices[i] = level
    prices = [shelf(p) for p in prices]

    promo_weeks = set()
    if story == PROMOS:
        promo_weeks = set(rnd.sample(range(1, n - 1), 3))
    elif story in (WAVY, DROPPED, ROSE):
        promo_weeks = {rnd.randint(1, n - 2)}

    rows = []
    for i, d in enumerate(WEEKS):
        price, promo, label = prices[i], None, None
        if i in promo_weeks:
            promo = shelf(price * (1 - rnd.uniform(0.15, 0.35)))
            if promo < price:
                label = f"-{price - promo:.2f} RON".replace(".", ",")
            else:
                promo = None
        rows.append((d.isoformat(), price, promo, label))
    return rows


def remove(con):
    with con:
        n = con.execute("DELETE FROM prices WHERE source = 'mock'").rowcount
        con.execute("""UPDATE products SET first_seen =
                       COALESCE((SELECT MIN(date) FROM prices WHERE product_id = products.id), first_seen)""")
    print(f"Removed {n} mock price rows.")


def generate(con):
    remove(con)
    lines = []
    made = 0
    with con:
        for pid, term, story in PRODUCTS:
            row = con.execute(
                """SELECT p.name, x.price, (SELECT MIN(date) FROM prices WHERE product_id = p.id) AS first
                   FROM current_prices x JOIN products p ON p.id = x.id WHERE p.id = ?""", (pid,)).fetchone()
            if not row:
                print(f"  skip {pid} ({term}): not in database")
                continue
            name, regular, first_real = row
            rnd = random.Random(pid)  # seeded, so reruns give the same history
            rows = [r for r in history(story, regular, rnd) if r[0] < first_real]
            con.executemany(
                """INSERT INTO prices (product_id, date, price, promo_price, promo_label, out_of_stock, source)
                   VALUES (?, ?, ?, ?, ?, 0, 'mock') ON CONFLICT(product_id, date) DO NOTHING""",
                [(pid, *r) for r in rows])
            con.execute("UPDATE products SET first_seen = ? WHERE id = ? AND first_seen > ?",
                        (WEEKS[0].isoformat(), pid, WEEKS[0].isoformat()))
            made += len(rows)
            lines.append((term, name, story))

    out = ROOT / "MOCK_PRODUCTS.txt"
    with open(out, "w", encoding="utf-8") as f:
        f.write("KPRICE - PRODUCTS WITH DEMO PRICE HISTORY (Sept - Dec 2026)\n")
        f.write("=" * 64 + "\n\n")
        f.write("Type the search word in Kprice (Home or Search), open the product,\n")
        f.write("and look at the price history chart. Weekly prices from 02.09.2026 to 02.12.2026;\n")
        f.write("the price on 03.12.2026 is the real one from Kaufland.\n\n")
        f.write("Remove all demo history:  python scraper/mock_history.py --remove\n\n")
        for story in (LAST_DROP, LAST_RISE, DROPPED, ROSE, PROMOS, WAVY):
            items = [(t, n) for t, n, s in lines if s == story]
            if not items:
                continue
            f.write(f"{DESCRIBE[story]}\n" + "-" * 64 + "\n")
            for i, (t, n) in enumerate(items, 1):
                f.write(f"  {i:2}. search: {t:<20} -> {n}\n")
            f.write("\n")
        f.write("Good demos:\n")
        f.write("  - Deals page -> 'Price drops' and 'Price increases' tabs\n")
        f.write("  - Compare 'lapte' -> open a milk product -> price chart\n")
        f.write("  - In store -> 'banane' -> type a price -> verdict\n")
    print(f"Added {made} mock price rows for {len(lines)} products. List written to {out}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--remove", action="store_true", help="delete all mock price rows")
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    con = open_db()
    remove(con) if args.remove else generate(con)
    con.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

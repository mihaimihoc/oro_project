"""Re-runs units.py on all products in the database (after changing the parser)."""
import sqlite3
import sys

from scrape import DB_PATH, open_db
from units import normalize, parse_pack


def main():
    con = open_db()
    con.row_factory = sqlite3.Row
    rows = con.execute("SELECT id, name, group_name, category, subcategory, is_weighted FROM products").fetchall()
    changed = 0
    with con:
        for r in rows:
            qty, unit = parse_pack(r["name"], bool(r["is_weighted"]),
                                   hint=f"{r['subcategory']} {r['category']} {r['group_name']}")
            text = normalize(f"{r['name']} | {r['subcategory']} | {r['category']}")
            cur = con.execute(
                """UPDATE products SET pack_qty=?, pack_unit=?, search_text=?
                   WHERE id=? AND (pack_qty IS NOT ? OR pack_unit IS NOT ? OR search_text IS NOT ?)""",
                (qty, unit, text, r["id"], qty, unit, text))
            changed += cur.rowcount
    missing = con.execute("SELECT COUNT(*) FROM products WHERE pack_unit IS NULL").fetchone()[0]
    print(f"{DB_PATH}: {len(rows)} products, {changed} updated, {missing} still without a pack size")
    return 0


if __name__ == "__main__":
    sys.exit(main())

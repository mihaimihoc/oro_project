CREATE TABLE IF NOT EXISTS products (
    id           TEXT PRIMARY KEY,      -- Glovo externalId (Kaufland product code)
    name         TEXT NOT NULL,
    group_name   TEXT,
    category     TEXT,
    subcategory  TEXT,
    image_url    TEXT,
    description  TEXT,
    ean          TEXT,                  -- barcode(s), comma separated
    pack_qty     REAL,
    pack_unit    TEXT,
    is_weighted  INTEGER NOT NULL DEFAULT 0,
    search_text  TEXT,
    first_seen   TEXT NOT NULL,
    last_seen    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS prices (
    product_id   TEXT NOT NULL REFERENCES products(id),
    date         TEXT NOT NULL,
    price        REAL NOT NULL,
    promo_price  REAL,
    promo_label  TEXT,
    out_of_stock INTEGER NOT NULL DEFAULT 0,
    source       TEXT NOT NULL DEFAULT 'scrape',  -- 'scrape' (real) or 'mock'
    PRIMARY KEY (product_id, date)
);

CREATE INDEX IF NOT EXISTS idx_prices_date ON prices(date);
CREATE INDEX IF NOT EXISTS idx_products_ean ON products(ean);

-- latest price row for each product
CREATE VIEW IF NOT EXISTS current_prices AS
SELECT p.*, x.date AS price_date, x.price, x.promo_price, x.promo_label, x.out_of_stock, x.source
FROM products p
JOIN (SELECT product_id, MAX(date) AS d FROM prices GROUP BY product_id) l ON l.product_id = p.id
JOIN prices x ON x.product_id = l.product_id AND x.date = l.d;

CREATE TABLE IF NOT EXISTS scrape_runs (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at     TEXT NOT NULL,
    finished_at    TEXT,
    run_date       TEXT NOT NULL,
    product_count  INTEGER,
    request_count  INTEGER,
    error_count    INTEGER,
    status         TEXT NOT NULL,
    raw_file       TEXT
);

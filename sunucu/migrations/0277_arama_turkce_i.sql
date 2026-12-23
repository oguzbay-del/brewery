-- Genel arama (E36): I, İ, ı ve i aynı harf sayılır. `simple` yapılandırması `I` harfini `i`
-- yapar ama `ı` harfini korur; "KIŞ" araması "Kış" kaydını bulamazdı. Sorgu tarafı aynı
-- eşlemeyi `crates/api/src/search.rs` içinde yapar. İfade değişince PostgreSQL sütunu ve GIN
-- dizinini yeniden yazar.
SET LOCAL ROLE app_owner;

ALTER TABLE ingredients ALTER COLUMN search SET EXPRESSION AS (
    to_tsvector('simple', translate(
        name || ' ' || coalesce(manufacturer, '') || ' ' || coalesce(origin, ''), 'Iİı', 'iii'))
);

ALTER TABLE recipes ALTER COLUMN search SET EXPRESSION AS (
    to_tsvector('simple', translate(name || ' ' || coalesce(notes, ''), 'Iİı', 'iii'))
);

ALTER TABLE batches ALTER COLUMN search SET EXPRESSION AS (
    to_tsvector('simple', translate(
        code || ' ' || name || ' ' || coalesce(notes, ''), 'Iİı', 'iii'))
);

ALTER TABLE stock_lots ALTER COLUMN search SET EXPRESSION AS (
    to_tsvector('simple', translate(lot_code || ' ' || coalesce(supplier, ''), 'Iİı', 'iii'))
);

RESET ROLE;

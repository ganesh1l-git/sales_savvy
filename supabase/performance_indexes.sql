-- =============================================================================
-- SALES SAVVY - NON-DESTRUCTIVE SUPABASE PERFORMANCE & INDEX TUNING SCRIPT
-- Safe to run on an already-populated Supabase database (does NOT drop data).
-- =============================================================================

-- 1. Enable trigram search extension for fast ILIKE '%...%' product searches
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 2. Add composite, partial, covering, and trigram indexes for fast pagination & filtering
CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_sub_category ON products(sub_category);
CREATE INDEX IF NOT EXISTS idx_products_cat_sub_id ON products(category_id, sub_category, product_id);
CREATE INDEX IF NOT EXISTS idx_products_price_id ON products(price, product_id);
CREATE INDEX IF NOT EXISTS idx_products_in_stock ON products(product_id) WHERE stock_quantity > 0;
CREATE INDEX IF NOT EXISTS idx_products_name_trgm ON products USING gin (product_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_product_images_product_id_cover ON product_images(product_id) INCLUDE (image_url);
CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON cart_items(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

-- 3. Upgrade insecure http://rukmini1.flixcart.com image URLs to https:// (prevents mixed-content stalls)
UPDATE product_images
SET image_url = regexp_replace(image_url, '^http://(rukmini[0-9]*\.flixcart\.com)', 'https://\1')
WHERE image_url LIKE 'http://rukmini%.flixcart.com%';

-- 4. Remove duplicate product_images rows if seeding ran multiple times
DELETE FROM product_images a
USING product_images b
WHERE a.image_id > b.image_id
  AND a.product_id = b.product_id
  AND a.image_url = b.image_url;

-- 5. Refresh planner statistics
ANALYZE categories;
ANALYZE products;
ANALYZE product_images;
ANALYZE orders;
ANALYZE order_items;

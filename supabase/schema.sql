-- =============================================================================
-- SALES SAVVY - SUPABASE DATABASE SCHEMA
-- =============================================================================

-- Enable UUID and trigram search extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 1. CATEGORIES TABLE
CREATE TABLE IF NOT EXISTS categories (
    category_id BIGSERIAL PRIMARY KEY,
    category_name VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. PRODUCTS TABLE
CREATE TABLE IF NOT EXISTS products (
    product_id BIGSERIAL PRIMARY KEY,
    product_name VARCHAR(255) NOT NULL,
    description TEXT,
    price NUMERIC(12, 2) NOT NULL,
    stock_quantity INTEGER NOT NULL DEFAULT 0,
    sub_category VARCHAR(100),
    category_id BIGINT REFERENCES categories(category_id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. PRODUCT IMAGES TABLE
CREATE TABLE IF NOT EXISTS product_images (
    image_id BIGSERIAL PRIMARY KEY,
    product_id BIGINT REFERENCES products(product_id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. CART ITEMS TABLE
CREATE TABLE IF NOT EXISTS cart_items (
    cart_item_id BIGSERIAL PRIMARY KEY,
    user_id UUID DEFAULT auth.uid(),
    product_id BIGINT REFERENCES products(product_id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. ORDERS TABLE
CREATE TABLE IF NOT EXISTS orders (
    order_id BIGSERIAL PRIMARY KEY,
    user_id UUID DEFAULT auth.uid(),
    total_amount NUMERIC(12, 2) NOT NULL,
    shipping_amount NUMERIC(12, 2) DEFAULT 0.00,
    status VARCHAR(50) DEFAULT 'PENDING',
    payment_method VARCHAR(50) DEFAULT 'RAZORPAY',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. ORDER ITEMS TABLE
CREATE TABLE IF NOT EXISTS order_items (
    order_item_id BIGSERIAL PRIMARY KEY,
    order_id BIGINT REFERENCES orders(order_id) ON DELETE CASCADE,
    product_id BIGINT REFERENCES products(product_id) ON DELETE SET NULL,
    product_name VARCHAR(255) NOT NULL,
    quantity INTEGER NOT NULL,
    price NUMERIC(12, 2) NOT NULL
);

-- =============================================================================
-- PERFORMANCE INDEXES
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_sub_category ON products(sub_category);
CREATE INDEX IF NOT EXISTS idx_products_cat_sub_id ON products(category_id, sub_category, product_id);
CREATE INDEX IF NOT EXISTS idx_products_price_id ON products(price, product_id);
CREATE INDEX IF NOT EXISTS idx_products_in_stock ON products(product_id) WHERE stock_quantity > 0;
CREATE INDEX IF NOT EXISTS idx_products_name_trgm ON products USING gin (product_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_product_images_product_id ON product_images(product_id) INCLUDE (image_url);
CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON cart_items(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

-- =============================================================================
-- DATA API ROLE GRANTS
-- =============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON categories, products, product_images TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON cart_items, orders, order_items TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

-- Enable RLS
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

-- Allow public read access to categories, products, and images
CREATE POLICY "Public categories are viewable by everyone" ON categories
    FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Public products are viewable by everyone" ON products
    FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Public product images are viewable by everyone" ON product_images
    FOR SELECT TO anon, authenticated USING (true);

-- Allow authenticated users or guests to manage cart
CREATE POLICY "Users can manage their own cart items" ON cart_items
    FOR ALL TO anon, authenticated
    USING ((select auth.uid()) = user_id OR (select auth.uid()) IS NULL)
    WITH CHECK ((select auth.uid()) = user_id OR (select auth.uid()) IS NULL);

-- Allow authenticated users to view/create their orders
CREATE POLICY "Users can view their own orders" ON orders
    FOR SELECT TO anon, authenticated
    USING ((select auth.uid()) = user_id OR (select auth.uid()) IS NULL);

CREATE POLICY "Users can insert their own orders" ON orders
    FOR INSERT TO anon, authenticated
    WITH CHECK ((select auth.uid()) = user_id OR (select auth.uid()) IS NULL);

CREATE POLICY "Users can view their order items" ON order_items
    FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Users can insert order items" ON order_items
    FOR INSERT TO anon, authenticated WITH CHECK (true);

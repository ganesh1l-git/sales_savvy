import api, { shouldTryBackendApi } from './api';
import { supabase, isSupabaseConfigured } from '../config/supabaseClient';
import { DEFAULT_CATEGORIES, DEFAULT_CATEGORY_MAP } from '../data/defaultCategories';

export const PLACEHOLDER_PRODUCT_IMAGE =
  'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=800&auto=format&fit=crop&q=80';

const CATEGORIES_CACHE_KEY = 'sales_savvy_categories_v1';
const CATEGORIES_TTL_MS = 5 * 60 * 1000;
const PRODUCTS_TTL_MS = 2 * 60 * 1000;

let categoriesCache = null;
let categoriesCacheExpiresAt = 0;
let categoriesMapCache = DEFAULT_CATEGORY_MAP;

const pageCache = new Map();
const productByIdCache = new Map();
const inflightRequests = new Map();
let fallbackCatalogPromise = null;

/**
 * Upgrades insecure Flipkart HTTP CDN URLs to HTTPS so browsers on Vercel
 * never stall or block images due to mixed-content rules.
 */
export const normalizeImageUrl = (url) => {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('http://rukmini')) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  return trimmed;
};

const loadFallbackCatalog = async () => {
  if (!fallbackCatalogPromise) {
    fallbackCatalogPromise = import('../data/productCatalog');
  }
  return fallbackCatalogPromise;
};

const dedupeInflight = (key, fetcher) => {
  if (inflightRequests.has(key)) {
    return inflightRequests.get(key);
  }
  const promise = Promise.resolve()
    .then(fetcher)
    .finally(() => {
      inflightRequests.delete(key);
    });
  inflightRequests.set(key, promise);
  return promise;
};

const getCachedValue = (cacheMap, key) => {
  const entry = cacheMap.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cacheMap.delete(key);
    return null;
  }
  return entry.value;
};

const setCachedValue = (cacheMap, key, value, ttlMs = PRODUCTS_TTL_MS) => {
  // Bound cache size to avoid unbounded memory growth
  if (cacheMap.size > 100) {
    const oldestKey = cacheMap.keys().next().value;
    cacheMap.delete(oldestKey);
  }
  cacheMap.set(key, { value, expiresAt: Date.now() + ttlMs });
};

export const clearProductCache = () => {
  categoriesCache = null;
  categoriesCacheExpiresAt = 0;
  pageCache.clear();
  productByIdCache.clear();
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(CATEGORIES_CACHE_KEY);
    }
  } catch (e) {}
};

/**
 * Normalizes any product representation (Supabase, Spring Boot DTO, or Fallback Catalog)
 * into a single unified object supporting all naming conventions simultaneously.
 */
export const normalizeProduct = (item, categoryMap = categoriesMapCache) => {
  if (!item) return null;

  const productId = item.productId || item.product_id || item.id;
  const name = item.name || item.product_name || item.productName || `Product #${productId}`;
  const description = item.description || '';
  const price = Number(item.price) || 0;
  const stock = item.stock !== undefined
    ? Number(item.stock)
    : (item.stock_quantity !== undefined
      ? Number(item.stock_quantity)
      : (item.stockQuantity !== undefined ? Number(item.stockQuantity) : 10));
  const subCategory = item.subCategory || item.sub_category || '';

  // Extract Category
  let categoryId = item.categoryId || item.category_id;
  let categoryName = item.categoryName || '';

  const catObj = Array.isArray(item.categories) ? item.categories[0] : item.categories;
  if (catObj && catObj.category_name) {
    categoryId = catObj.category_id || categoryId;
    categoryName = catObj.category_name;
  } else if (item.category) {
    if (typeof item.category === 'object') {
      categoryId = item.category.categoryId || item.category.category_id || categoryId;
      categoryName = item.category.categoryName || item.category.category_name || categoryName;
    } else if (typeof item.category === 'string') {
      categoryName = item.category;
    }
  }

  // O(1) category lookup by categoryId if categoryName is generic or missing
  if ((!categoryName || categoryName === 'General') && categoryId) {
    const resolved = categoryMap?.get(Number(categoryId)) || DEFAULT_CATEGORY_MAP.get(Number(categoryId));
    if (resolved) {
      categoryName = resolved;
    }
  }
  if (!categoryName) {
    categoryName = 'General';
  }

  // Extract & deduplicate images while upgrading Flipkart HTTP URLs to HTTPS
  let rawUrls = [];
  if (Array.isArray(item.imageUrls) && item.imageUrls.length > 0) {
    rawUrls = item.imageUrls;
  } else if (Array.isArray(item.product_images) && item.product_images.length > 0) {
    rawUrls = item.product_images.map((img) =>
      typeof img === 'string' ? img : img.image_url || img.imageUrl
    );
  } else if (Array.isArray(item.images) && item.images.length > 0) {
    rawUrls = item.images.map((img) =>
      typeof img === 'string' ? img : img.imageUrl || img.image_url
    );
  } else if (item.imageUrl) {
    rawUrls = [item.imageUrl];
  }

  const imageUrlSet = new Set();
  for (const url of rawUrls) {
    const clean = normalizeImageUrl(url);
    if (clean) imageUrlSet.add(clean);
  }

  const imageUrls = imageUrlSet.size > 0 ? Array.from(imageUrlSet) : [PLACEHOLDER_PRODUCT_IMAGE];
  const images = imageUrls.map((url) => ({ imageUrl: url }));

  return {
    productId: productId ? Number(productId) : null,
    id: productId ? Number(productId) : null,
    name,
    productName: name,
    description,
    price,
    stock,
    stockQuantity: stock,
    subCategory,
    categoryId: categoryId ? Number(categoryId) : null,
    categoryName,
    category: {
      categoryId: categoryId ? Number(categoryId) : null,
      categoryName,
    },
    imageUrls,
    images,
    imageUrl: imageUrls[0],
    createdAt: item.created_at || item.createdAt || new Date().toISOString(),
  };
};

const applyLocalFiltersAndSort = (items, { categoryId, subCategory, search, inStockOnly, sortBy }) => {
  let result = items;

  if (categoryId) {
    const cid = Number(categoryId);
    result = result.filter((p) => p.categoryId === cid);
  }
  if (subCategory && subCategory.trim()) {
    const subLower = subCategory.trim().toLowerCase();
    result = result.filter((p) => p.subCategory && p.subCategory.toLowerCase() === subLower);
  }
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    result = result.filter(
      (p) =>
        (p.productName && p.productName.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q))
    );
  }
  if (inStockOnly) {
    result = result.filter((p) => p.stock > 0);
  }

  if (sortBy === 'price-low') {
    result = [...result].sort((a, b) => a.price - b.price || (a.productId || 0) - (b.productId || 0));
  } else if (sortBy === 'price-high') {
    result = [...result].sort((a, b) => b.price - a.price || (a.productId || 0) - (b.productId || 0));
  } else if (sortBy === 'name') {
    result = [...result].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  } else if (sortBy === 'newest') {
    result = [...result].sort((a, b) => (b.productId || 0) - (a.productId || 0));
  } else {
    result = [...result].sort((a, b) => (a.productId || 0) - (b.productId || 0));
  }

  return result;
};

const getCategoriesMapInternal = async () => {
  await productService.getCategories();
  return categoriesMapCache;
};

export const productService = {
  getCategories: async () => {
    if (categoriesCache && Date.now() < categoriesCacheExpiresAt) {
      return categoriesCache;
    }

    // Check sessionStorage for instant cross-navigation hydration
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(CATEGORIES_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data) && Date.now() < parsed.expiresAt) {
            categoriesCache = parsed.data;
            categoriesCacheExpiresAt = parsed.expiresAt;
            categoriesMapCache = new Map(parsed.data.map((c) => [Number(c.categoryId), c.categoryName]));
            return categoriesCache;
          }
        }
      }
    } catch (e) {}

    return dedupeInflight('categories', async () => {
      const storeCategories = (cats) => {
        categoriesCache = cats;
        categoriesCacheExpiresAt = Date.now() + CATEGORIES_TTL_MS;
        categoriesMapCache = new Map(cats.map((c) => [Number(c.categoryId), c.categoryName]));
        try {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(
              CATEGORIES_CACHE_KEY,
              JSON.stringify({ data: cats, expiresAt: categoriesCacheExpiresAt })
            );
          }
        } catch (e) {}
        return cats;
      };

      // 1. Try Supabase
      if (isSupabaseConfigured && supabase) {
        try {
          const { data, error } = await supabase
            .from('categories')
            .select('category_id, category_name')
            .order('category_id', { ascending: true });

          if (!error && Array.isArray(data) && data.length > 0) {
            return storeCategories(
              data.map((c) => ({
                categoryId: Number(c.category_id),
                categoryName: c.category_name,
              }))
            );
          }
        } catch (err) {
          console.warn('Supabase categories error:', err.message);
        }
      }

      // 2. Try Backend API (only if reachable)
      if (shouldTryBackendApi()) {
        try {
          const response = await api.get('/categories');
          if (Array.isArray(response.data) && response.data.length > 0) {
            return storeCategories(
              response.data.map((c) => ({
                categoryId: Number(c.categoryId || c.category_id),
                categoryName: c.categoryName || c.category_name,
              }))
            );
          }
        } catch (err) {
          // Fallback
        }
      }

      // 3. Tiny built-in category fallback
      return storeCategories(DEFAULT_CATEGORIES);
    });
  },

  /**
   * Fast paginated product listing with server-side filtering, sorting,
   * slim column selection, and in-memory caching.
   */
  getProductsPage: async (params = {}) => {
    const page = Math.max(0, Number(params.page) || 0);
    const size = Math.min(100, Math.max(1, Number(params.size) || 24));
    const categoryId = params.categoryId ? Number(params.categoryId) : null;
    const subCategory = params.subCategory ? String(params.subCategory).trim() : null;
    const search = params.search ? String(params.search).trim() : '';
    const inStockOnly = Boolean(params.inStockOnly);
    const sortBy = params.sortBy || 'featured';
    const includeDescription = Boolean(params.includeDescription);

    const cacheKey = JSON.stringify({
      page,
      size,
      categoryId,
      subCategory,
      search,
      inStockOnly,
      sortBy,
      includeDescription,
    });

    const cached = getCachedValue(pageCache, cacheKey);
    if (cached) {
      return cached;
    }

    return dedupeInflight(`page:${cacheKey}`, async () => {
      const hasActiveFilter = Boolean(categoryId || subCategory || search || inStockOnly);

      // 1. Try Supabase directly with server-side range pagination & slim projection
      if (isSupabaseConfigured && supabase) {
        try {
          const columns = includeDescription
            ? 'product_id, product_name, description, price, stock_quantity, sub_category, category_id, product_images(image_url)'
            : 'product_id, product_name, price, stock_quantity, sub_category, category_id, product_images(image_url)';

          let query = supabase
            .from('products')
            .select(columns, { count: 'exact' });

          if (categoryId) {
            query = query.eq('category_id', categoryId);
          }
          if (subCategory) {
            query = query.ilike('sub_category', subCategory);
          }
          if (search) {
            query = query.ilike('product_name', `%${search}%`);
          }
          if (inStockOnly) {
            query = query.gt('stock_quantity', 0);
          }

          if (sortBy === 'price-low') {
            query = query.order('price', { ascending: true }).order('product_id', { ascending: true });
          } else if (sortBy === 'price-high') {
            query = query.order('price', { ascending: false }).order('product_id', { ascending: true });
          } else if (sortBy === 'name') {
            query = query.order('product_name', { ascending: true }).order('product_id', { ascending: true });
          } else if (sortBy === 'newest') {
            query = query.order('product_id', { ascending: false });
          } else {
            // 'featured': curated showcase products first
            query = query.order('product_id', { ascending: true });
          }

          const from = page * size;
          const to = from + size - 1;
          query = query.range(from, to);

          // Run product query & category map hydration in parallel
          const [{ data, error, count }, catMap] = await Promise.all([
            query,
            getCategoriesMapInternal(),
          ]);

          if (!error && Array.isArray(data) && (data.length > 0 || hasActiveFilter || page > 0)) {
            const content = data.map((row) => normalizeProduct(row, catMap));
            const totalElements = typeof count === 'number' ? count : content.length;
            const totalPages = Math.max(1, Math.ceil(totalElements / size));
            const result = {
              content,
              totalElements,
              totalPages,
              number: page,
              size,
            };
            setCachedValue(pageCache, cacheKey, result);
            return result;
          }
        } catch (err) {
          console.warn('Supabase paginated fetch failed, falling back:', err.message);
        }
      }

      // 2. Try Backend API (only if reachable)
      if (shouldTryBackendApi()) {
        try {
          const apiParams = { page, size };
          if (categoryId) apiParams.categoryId = categoryId;
          if (subCategory) apiParams.subCategory = subCategory;
          if (search) apiParams.search = search;
          if (sortBy === 'price-low') {
            apiParams.sortBy = 'price';
            apiParams.direction = 'asc';
          } else if (sortBy === 'price-high') {
            apiParams.sortBy = 'price';
            apiParams.direction = 'desc';
          } else if (sortBy === 'name') {
            apiParams.sortBy = 'name';
            apiParams.direction = 'asc';
          } else if (sortBy === 'featured') {
            apiParams.sortBy = 'productId';
            apiParams.direction = 'asc';
          }
          const response = await api.get('/products/page', { params: apiParams });
          if (response.data && Array.isArray(response.data.content)) {
            const result = {
              ...response.data,
              content: response.data.content.map((item) => normalizeProduct(item)),
            };
            setCachedValue(pageCache, cacheKey, result);
            return result;
          }
        } catch (err) {
          // Backend not reachable
        }
      }

      // 3. Lazy-load bundled catalog only as last-resort fallback
      const { DEFAULT_PRODUCTS } = await loadFallbackCatalog();
      const normalized = DEFAULT_PRODUCTS.map((item) => normalizeProduct(item, DEFAULT_CATEGORY_MAP));
      const filtered = applyLocalFiltersAndSort(normalized, {
        categoryId,
        subCategory,
        search,
        inStockOnly,
        sortBy,
      });

      const start = page * size;
      const result = {
        content: filtered.slice(start, start + size),
        totalElements: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / size)),
        number: page,
        size,
      };
      setCachedValue(pageCache, cacheKey, result);
      return result;
    });
  },

  getAllProducts: async (categoryId = null, subCategory = null, search = '') => {
    const cacheKey = `all:${categoryId || ''}:${subCategory || ''}:${search || ''}`;
    const cached = getCachedValue(pageCache, cacheKey);
    if (cached) {
      return cached;
    }

    return dedupeInflight(cacheKey, async () => {
      const hasActiveFilter = Boolean(categoryId || subCategory || (search && search.trim()));

      // 1. Try Supabase if configured (slim projection + capped limit)
      if (isSupabaseConfigured && supabase) {
        try {
          let query = supabase
            .from('products')
            .select(
              'product_id, product_name, price, stock_quantity, sub_category, category_id, product_images(image_url)'
            )
            .order('product_id', { ascending: true });

          if (categoryId) {
            query = query.eq('category_id', Number(categoryId));
          }
          if (subCategory) {
            query = query.ilike('sub_category', subCategory.trim());
          }
          if (search && search.trim()) {
            query = query.ilike('product_name', `%${search.trim()}%`);
          }

          const [{ data, error }, catMap] = await Promise.all([
            query.limit(200),
            getCategoriesMapInternal(),
          ]);

          if (!error && Array.isArray(data) && (data.length > 0 || hasActiveFilter)) {
            const normalized = data.map((row) => normalizeProduct(row, catMap));
            setCachedValue(pageCache, cacheKey, normalized);
            return normalized;
          }
        } catch (err) {
          console.warn('Supabase fetch failed, falling back:', err.message);
        }
      }

      // 2. Try Local / Remote Spring Boot API (only if reachable)
      if (shouldTryBackendApi()) {
        try {
          const params = {};
          if (categoryId) params.categoryId = categoryId;
          if (subCategory) params.subCategory = subCategory;
          if (search) params.search = search;
          const response = await api.get('/products', { params });
          if (Array.isArray(response.data) && response.data.length > 0) {
            const normalized = response.data.map((item) => normalizeProduct(item));
            setCachedValue(pageCache, cacheKey, normalized);
            return normalized;
          }
        } catch (err) {
          // Backend not running or endpoint not found on Vercel
        }
      }

      // 3. Lazy-load resilient bundled product catalog
      const { DEFAULT_PRODUCTS } = await loadFallbackCatalog();
      const normalized = DEFAULT_PRODUCTS.map((item) => normalizeProduct(item, DEFAULT_CATEGORY_MAP));
      const filtered = applyLocalFiltersAndSort(normalized, {
        categoryId,
        subCategory,
        search,
        inStockOnly: false,
        sortBy: 'featured',
      });
      setCachedValue(pageCache, cacheKey, filtered);
      return filtered;
    });
  },

  getProductById: async (id) => {
    const idKey = String(id);
    const cached = getCachedValue(productByIdCache, idKey);
    if (cached) {
      return cached;
    }

    return dedupeInflight(`id:${idKey}`, async () => {
      // 1. Try Supabase
      if (isSupabaseConfigured && supabase) {
        try {
          const [{ data, error }, catMap] = await Promise.all([
            supabase
              .from('products')
              .select(`
                product_id,
                product_name,
                description,
                price,
                stock_quantity,
                sub_category,
                category_id,
                product_images (
                  image_url
                )
              `)
              .eq('product_id', Number(id))
              .single(),
            getCategoriesMapInternal(),
          ]);

          if (!error && data) {
            const normalized = normalizeProduct(data, catMap);
            setCachedValue(productByIdCache, idKey, normalized);
            return normalized;
          }
        } catch (err) {
          console.warn('Supabase product query error:', err.message);
        }
      }

      // 2. Try Backend API (only if reachable)
      if (shouldTryBackendApi()) {
        try {
          const response = await api.get(`/products/${id}`);
          if (response.data && typeof response.data === 'object') {
            const normalized = normalizeProduct(response.data);
            setCachedValue(productByIdCache, idKey, normalized);
            return normalized;
          }
        } catch (err) {
          // Fallback
        }
      }

      // 3. Lazy Fallback
      const { DEFAULT_PRODUCTS } = await loadFallbackCatalog();
      const found = DEFAULT_PRODUCTS.find((p) => Number(p.productId) === Number(id));
      if (found) {
        const normalized = normalizeProduct(found, DEFAULT_CATEGORY_MAP);
        setCachedValue(productByIdCache, idKey, normalized);
        return normalized;
      }
      throw new Error('Product not found');
    });
  },
};

import api, { shouldTryBackendApi } from './api';

const CART_KEY = 'sales_savvy_cart';

const getLocalCart = () => {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return { items: [], subtotal: 0, itemCount: 0 };
    return JSON.parse(raw);
  } catch (e) {
    return { items: [], subtotal: 0, itemCount: 0 };
  }
};

const saveLocalCart = (cart) => {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch (e) {
    console.error('Failed to save cart to localStorage', e);
  }
  return cart;
};

const recalculateTotals = (cart) => {
  cart.subtotal = cart.items.reduce((sum, item) => sum + (Number(item.subtotal ?? item.itemTotal) || 0), 0);
  cart.itemCount = cart.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  return cart;
};

const resolveFallbackProduct = async (productId, productData) => {
  if (productData && typeof productData === 'object') {
    return productData;
  }
  try {
    const { DEFAULT_PRODUCTS } = await import('../data/productCatalog');
    const found = DEFAULT_PRODUCTS.find((p) => Number(p.productId) === Number(productId));
    if (found) return found;
  } catch (e) {}

  return {
    productId: Number(productId),
    productName: 'Product ' + productId,
    price: 999,
    stock: 10,
    images: [],
  };
};

export const cartService = {
  getCart: async () => {
    if (shouldTryBackendApi()) {
      try {
        const response = await api.get('/cart');
        if (response.data && Array.isArray(response.data.items)) {
          return response.data;
        }
      } catch (err) {
        // API not available, use local cart
      }
    }
    return getLocalCart();
  },

  addToCart: async (productId, quantity = 1, productData = null) => {
    if (shouldTryBackendApi()) {
      try {
        const response = await api.post('/cart/items', { productId, quantity });
        if (response.data && Array.isArray(response.data.items)) {
          return response.data;
        }
      } catch (err) {
        // Fallback to local cart
      }
    }

    const current = getLocalCart();
    const product = await resolveFallbackProduct(productId, productData);
    const unitPrice = Number(product.price) || 0;
    const availableStock = product.stock !== undefined
      ? Number(product.stock)
      : (product.stockQuantity !== undefined ? Number(product.stockQuantity) : 10);

    const existingIndex = current.items.findIndex(
      (item) => Number(item.productId || item.product?.productId) === Number(productId)
    );

    if (existingIndex > -1) {
      const existing = current.items[existingIndex];
      existing.quantity += quantity;
      const lineTotal = existing.quantity * Number(existing.price ?? existing.product?.price ?? unitPrice);
      existing.subtotal = lineTotal;
      existing.itemTotal = lineTotal;
    } else {
      const itemId = Date.now() + Math.floor(Math.random() * 1000);
      const lineTotal = unitPrice * quantity;
      current.items.push({
        id: itemId,
        cartItemId: itemId,
        productId: Number(productId),
        productName: product.name || product.productName,
        imageUrl: product.imageUrl || product.imageUrls?.[0] || product.images?.[0]?.imageUrl,
        price: unitPrice,
        availableStock,
        product,
        quantity,
        subtotal: lineTotal,
        itemTotal: lineTotal,
      });
    }

    return saveLocalCart(recalculateTotals(current));
  },

  updateQuantity: async (itemId, quantity) => {
    if (shouldTryBackendApi()) {
      try {
        const response = await api.put(`/cart/items/${itemId}`, { quantity });
        if (response.data && Array.isArray(response.data.items)) {
          return response.data;
        }
      } catch (err) {
        // Fallback
      }
    }

    const current = getLocalCart();
    const index = current.items.findIndex(
      (item) => String(item.id || item.cartItemId) === String(itemId)
    );

    if (index > -1) {
      if (quantity <= 0) {
        current.items.splice(index, 1);
      } else {
        const target = current.items[index];
        target.quantity = quantity;
        const unitPrice = Number(target.price ?? target.product?.price ?? 0);
        target.subtotal = quantity * unitPrice;
        target.itemTotal = quantity * unitPrice;
      }
    }

    return saveLocalCart(recalculateTotals(current));
  },

  removeItem: async (itemId) => {
    if (shouldTryBackendApi()) {
      try {
        const response = await api.delete(`/cart/items/${itemId}`);
        if (response.data && Array.isArray(response.data.items)) {
          return response.data;
        }
      } catch (err) {
        // Fallback
      }
    }

    const current = getLocalCart();
    current.items = current.items.filter(
      (item) => String(item.id || item.cartItemId) !== String(itemId)
    );

    return saveLocalCart(recalculateTotals(current));
  },

  clearCart: async () => {
    if (shouldTryBackendApi()) {
      try {
        const response = await api.delete('/cart');
        if (response.data) return response.data;
      } catch (err) {
        // Fallback
      }
    }

    const empty = { items: [], subtotal: 0, itemCount: 0 };
    return saveLocalCart(empty);
  },
};

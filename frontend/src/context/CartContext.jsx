import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { cartService } from '../services/cartService';
import { useAuth } from './AuthContext';

const CartContext = createContext(null);

export const CartProvider = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [cart, setCart] = useState({ items: [], subtotal: 0, itemCount: 0 });
  const [loading, setLoading] = useState(false);

  const fetchCart = useCallback(async () => {
    if (!isAuthenticated) {
      setCart({ items: [], subtotal: 0, itemCount: 0 });
      return;
    }
    try {
      setLoading(true);
      const data = await cartService.getCart();
      setCart(data);
    } catch (err) {
      console.error('Failed to fetch cart:', err);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchCart();
  }, [fetchCart]);

  const addToCart = useCallback(async (productId, quantity = 1, productData = null) => {
    const data = await cartService.addToCart(productId, quantity, productData);
    setCart(data);
    return data;
  }, []);

  const updateQuantity = useCallback(async (itemId, quantity) => {
    const data = await cartService.updateQuantity(itemId, quantity);
    setCart(data);
    return data;
  }, []);

  const removeItem = useCallback(async (itemId) => {
    const data = await cartService.removeItem(itemId);
    setCart(data);
    return data;
  }, []);

  const clearCart = useCallback(async () => {
    await cartService.clearCart();
    setCart({ items: [], subtotal: 0, itemCount: 0 });
  }, []);

  const value = useMemo(() => ({
    cart,
    itemCount: cart.itemCount || 0,
    subtotal: cart.subtotal || 0,
    loading,
    addToCart,
    updateQuantity,
    removeItem,
    clearCart,
    refreshCart: fetchCart,
  }), [cart, loading, addToCart, updateQuantity, removeItem, clearCart, fetchCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};

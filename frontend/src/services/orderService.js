import api, { shouldTryBackendApi } from './api';
import { supabase, isSupabaseConfigured } from '../config/supabaseClient';

const ORDERS_KEY = 'sales_savvy_orders';

const normalizeOrder = (order) => {
  if (!order) return null;
  const orderId = order.orderId || order.order_id || order.id;
  const rawItems = order.items || order.order_items || [];
  const shippingCharge = Number(order.shippingCharge ?? order.shipping_amount ?? 0);
  const totalAmount = Number(order.totalAmount ?? order.total_amount ?? 0);
  const subtotal = Number(order.subtotal ?? Math.max(0, totalAmount - shippingCharge));

  const items = rawItems.map((it) => {
    const unitPrice = Number(it.pricePerUnit ?? it.price ?? it.unitPrice ?? 0);
    const qty = Number(it.quantity ?? 1);
    return {
      ...it,
      id: it.id || it.orderItemId || it.order_item_id,
      productName: it.productName || it.product_name || it.product?.productName || 'Product',
      pricePerUnit: unitPrice,
      totalPrice: Number(it.totalPrice ?? it.subtotal ?? unitPrice * qty),
      quantity: qty,
    };
  });

  return {
    ...order,
    orderId,
    id: orderId,
    createdAt: order.createdAt || order.created_at,
    totalAmount,
    shippingCharge,
    subtotal,
    shippingOption: order.shippingOption || (shippingCharge >= 120 ? 'EXPRESS' : 'STANDARD'),
    paymentMethod: order.paymentMethod || order.payment_method || 'RAZORPAY',
    payment: order.payment || {
      status: order.status === 'APPROVED' || order.status === 'SHIPPED' || order.status === 'DELIVERED' ? 'SUCCESS' : 'PENDING',
      paymentMethod: order.paymentMethod || order.payment_method || 'RAZORPAY',
    },
    items,
  };
};

export const orderService = {
  getMyOrders: async () => {
    // 1. Try Supabase
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('orders')
          .select('order_id, total_amount, shipping_amount, status, payment_method, created_at, order_items(*)')
          .order('created_at', { ascending: false })
          .limit(50);

        if (!error && Array.isArray(data) && data.length > 0) {
          return data.map(normalizeOrder);
        }
      } catch (e) {}
    }

    // 2. Try Backend API (only when reachable)
    if (shouldTryBackendApi()) {
      try {
        const response = await api.get('/orders');
        if (Array.isArray(response.data)) {
          return response.data.map(normalizeOrder);
        }
      } catch (e) {}
    }

    // 3. Fallback to localStorage
    try {
      const saved = localStorage.getItem(ORDERS_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.map(normalizeOrder) : [];
    } catch (e) {
      return [];
    }
  },

  getOrderById: async (id) => {
    // 1. Try Supabase first
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('orders')
          .select('order_id, total_amount, shipping_amount, status, payment_method, created_at, order_items(*)')
          .eq('order_id', Number(id))
          .single();

        if (!error && data) {
          return normalizeOrder(data);
        }
      } catch (e) {}
    }

    // 2. Try Backend API (only when reachable)
    if (shouldTryBackendApi()) {
      try {
        const response = await api.get(`/orders/${id}`);
        return normalizeOrder(response.data);
      } catch (e) {}
    }

    const orders = await orderService.getMyOrders();
    const found = orders.find((o) => String(o.orderId || o.id) === String(id));
    if (found) return found;
    throw new Error('Order not found');
  },
};

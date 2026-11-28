import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type CanteenItem = {
  id: string;
  name: string;
  price: number | string;
  category: string;
  description?: string | null;
  dietaryTags?: string[];
  allergens?: string[];
};
type CanteenOrder = {
  id: string;
  studentId: string;
  status: string;
  total: number | string;
  paymentStatus: string;
  items?: { itemName: string; quantity: number }[];
};
type ApiResponse<T> = { data?: T; error?: string };

export function ParentCanteenScreen({
  api,
  organizationId,
  schoolId,
  token,
  studentId,
}: {
  api: string;
  organizationId: string;
  schoolId: string;
  token: string;
  studentId: string;
}) {
  const [menu, setMenu] = useState<CanteenItem[]>([]);
  const [orders, setOrders] = useState<CanteenOrder[]>([]);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [ordering, setOrdering] = useState<string | null>(null);
  const root = `${api.replace(/\/$/, '')}/api/v1/parents/me/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/canteen`;
  const contextKey = `${root}|${studentId}|${token}`;
  const currentContext = useRef(contextKey);
  currentContext.current = contextKey;

  const load = useCallback(async () => {
    const captured = contextKey;
    setLoading(true);
    setError('');
    try {
      const [menuResponse, orderResponse] = await Promise.all([
        fetch(`${root}/menu`, { headers: { authorization: `Bearer ${token}` } }),
        fetch(`${root}/orders`, { headers: { authorization: `Bearer ${token}` } }),
      ]);
      const [menuBody, orderBody] = (await Promise.all([
        menuResponse.json(),
        orderResponse.json(),
      ])) as [ApiResponse<CanteenItem[]>, ApiResponse<CanteenOrder[]>];
      if (currentContext.current !== captured) return;
      if (!menuResponse.ok)
        throw new Error(menuBody.error || 'Menu unavailable');
      if (!orderResponse.ok)
        throw new Error(orderBody.error || 'Order history unavailable');
      setMenu(Array.isArray(menuBody.data) ? menuBody.data : []);
      setOrders(
        Array.isArray(orderBody.data)
          ? orderBody.data.filter((order) => order.studentId === studentId)
          : [],
      );
    } catch (caught: unknown) {
      if (currentContext.current === contextKey) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'Unable to load canteen data',
        );
        setMenu([]);
        setOrders([]);
      }
    } finally {
      if (currentContext.current === contextKey) setLoading(false);
    }
  }, [contextKey, root, studentId, token]);

  useEffect(() => {
    setMenu([]);
    setOrders([]);
    setQty({});
    setNotice('');
    setError('');
    setOrdering(null);
    let active = true;
    const refresh = async () => {
      if (!active) return;
      await load();
    };
    void refresh();
    return () => {
      active = false;
    };
  }, [load]);

  async function order(item: CanteenItem) {
    if (ordering) return;
    try {
      setOrdering(item.id);
      setError('');
      const quantity = Math.max(1, Math.min(50, Number(qty[item.id] || 1)));
      if (!Number.isFinite(quantity))
        throw new Error('Enter a valid quantity');
      const response = await fetch(`${root}/orders`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          studentId,
          orderDate: new Date().toISOString(),
          items: [{ menuItemId: item.id, quantity }],
        }),
      });
      const body = (await response.json()) as ApiResponse<unknown>;
      if (currentContext.current !== contextKey) return;
      if (!response.ok) throw new Error(body.error || 'Order failed');
      setNotice(`Order placed for ${item.name} × ${quantity}.`);
      await load();
    } catch (caught: unknown) {
      if (currentContext.current === contextKey)
        setError(
          caught instanceof Error ? caught.message : 'Order failed',
        );
    } finally {
      setOrdering(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={s.box}>
      <Text style={s.title}>Canteen menu</Text>
      <TouchableOpacity
        style={s.secondary}
        disabled={loading}
        onPress={() => void load()}
      >
        <Text style={s.blue}>
          {loading ? 'Refreshing…' : 'Refresh menu & orders'}
        </Text>
      </TouchableOpacity>
      {loading && !menu.length && !orders.length ? (
        <ActivityIndicator accessibilityLabel="Loading canteen menu" />
      ) : null}
      {error ? (
        <View>
          <Text accessibilityRole="alert" style={s.error}>
            {error}
          </Text>
          <TouchableOpacity style={s.secondary} onPress={() => void load()}>
            <Text style={s.blue}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {notice ? <Text style={s.notice}>{notice}</Text> : null}
      {!loading && !error && !menu.length ? (
        <Text>No canteen items are available today.</Text>
      ) : null}
      {menu.map((item) => (
        <View key={item.id} style={s.card}>
          <Text style={s.heading}>
            {item.name} · ₹{Number(item.price).toFixed(2)}
          </Text>
          <Text>
            {item.category}
            {item.description ? ` · ${item.description}` : ''}
          </Text>
          {item.dietaryTags?.length ? (
            <Text>Dietary tags: {item.dietaryTags.join(', ')}</Text>
          ) : null}
          {item.allergens?.length ? (
            <Text style={s.error}>Contains: {item.allergens.join(', ')}</Text>
          ) : (
            <Text style={s.error}>
              Allergen labels not provided — confirm with school before
              ordering.
            </Text>
          )}
          <View style={s.row}>
            <TextInput
              accessibilityLabel={`Quantity for ${item.name}`}
              style={s.input}
              keyboardType="number-pad"
              value={qty[item.id] || '1'}
              onChangeText={(value) =>
                setQty((previous) => ({ ...previous, [item.id]: value }))
              }
            />
            <TouchableOpacity
              style={s.primary}
              disabled={ordering !== null}
              onPress={() => void order(item)}
            >
              <Text style={s.white}>
                {ordering === item.id ? 'Placing…' : 'Order for child'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
      <Text style={s.title}>My child’s canteen orders · {orders.length}</Text>
      {!loading && !error && !orders.length ? (
        <Text>No orders found for this child.</Text>
      ) : null}
      {orders.map((orderItem) => (
        <View key={orderItem.id} style={s.card}>
          <Text style={s.heading}>
            {orderItem.status} · ₹{Number(orderItem.total).toFixed(2)}
          </Text>
          <Text>Payment: {orderItem.paymentStatus}</Text>
          <Text>
            {(orderItem.items || [])
              .map((item) => `${item.itemName} × ${item.quantity}`)
              .join(', ')}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  box: { padding: 12, gap: 10 },
  title: { fontSize: 20, fontWeight: '700' },
  heading: { fontSize: 16, fontWeight: '700' },
  card: {
    borderWidth: 1,
    borderColor: '#dce1ea',
    borderRadius: 9,
    padding: 12,
    gap: 6,
  },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    width: 72,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 8,
  },
  primary: { backgroundColor: '#2457c5', padding: 10, borderRadius: 8 },
  white: { color: '#fff', fontWeight: '700' },
  secondary: {
    padding: 8,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
  },
  blue: { color: '#2457c5', fontWeight: '700' },
  notice: { color: '#16703b' },
  error: { color: '#b42318' },
});

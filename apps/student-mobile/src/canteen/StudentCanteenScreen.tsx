import React, { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, TouchableOpacity, View, StyleSheet } from "react-native";

type StudentCanteenOrder = {
  id: string;
  status: string;
  total: number | string;
  paymentStatus: string;
  items?: Array<{ itemName: string; quantity: number }>;
};

type StudentCanteenMenuItem = {
  id: string;
  name: string;
  price: number | string;
  category: string;
  description?: string | null;
  dietaryTags?: string[];
  allergens?: string[];
};

type CanteenResponse<T> = {
  error?: string;
  data?: T;
};

type Props = {
  api: string;
  organizationId: string;
  schoolId: string;
  token: string;
};

export function StudentCanteenScreen({ api, organizationId, schoolId, token }: Props) {
  const [menu, setMenu] = useState<StudentCanteenMenuItem[]>([]);
  const [orders, setOrders] = useState<StudentCanteenOrder[]>([]);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const root = `${api.replace(/\/$/, "")}/api/v1/students/me/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/canteen`;

  async function load() {
    try {
      setError("");
      const [menuResponse, orderResponse] = await Promise.all([
        fetch(`${root}/menu`, { headers: { authorization: `Bearer ${token}` } }),
        fetch(`${root}/orders`, { headers: { authorization: `Bearer ${token}` } }),
      ]);
      const [menuBody, orderBody] = await Promise.all([
        menuResponse.json() as Promise<CanteenResponse<StudentCanteenMenuItem[]>>,
        orderResponse.json() as Promise<CanteenResponse<StudentCanteenOrder[]>>,
      ]);
      if (!menuResponse.ok) throw new Error(menuBody.error || "Menu unavailable");
      if (!orderResponse.ok) throw new Error(orderBody.error || "Order history unavailable");
      setMenu(menuBody.data || []);
      setOrders(orderBody.data || []);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Unable to load menu");
    }
  }

  useEffect(() => {
    void load();
  }, [root]);

  async function order(item: StudentCanteenMenuItem) {
    try {
      const quantity = Math.max(1, Math.min(50, Number(qty[item.id] || 1)));
      const response = await fetch(`${root}/orders`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ orderDate: new Date().toISOString(), items: [{ menuItemId: item.id, quantity }] }),
      });
      const body = await response.json() as CanteenResponse<unknown>;
      if (!response.ok) throw new Error(body.error || "Order failed");
      setNotice(`Order placed: ${item.name} × ${quantity}`);
      setError("");
      await load();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Order failed");
    }
  }

  return (
    <ScrollView contentContainerStyle={s.box}>
      <Text style={s.title}>Canteen &amp; meals</Text>
      <TouchableOpacity style={s.secondary} onPress={() => void load()}>
        <Text style={s.blue}>Refresh menu</Text>
      </TouchableOpacity>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {notice ? <Text style={s.notice}>{notice}</Text> : null}
      {menu.map(item => (
        <View key={item.id} style={s.card}>
          <Text style={s.heading}>{item.name} · ₹{Number(item.price).toFixed(2)}</Text>
          <Text>{item.category}{item.description ? ` · ${item.description}` : ""}</Text>
          {item.dietaryTags?.length ? <Text>Dietary tags: {item.dietaryTags.join(", ")}</Text> : null}
          {item.allergens?.length
            ? <Text style={s.error}>Contains: {item.allergens.join(", ")}</Text>
            : <Text style={s.error}>Allergen labels not provided — confirm with school before ordering.</Text>}
          <View style={s.row}>
            <TextInput
              style={s.input}
              keyboardType="number-pad"
              value={qty[item.id] || "1"}
              onChangeText={value => setQty(previous => ({ ...previous, [item.id]: value }))}
            />
            <TouchableOpacity style={s.primary} onPress={() => void order(item)}>
              <Text style={s.white}>Order</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
      <Text style={s.title}>My canteen orders · {orders.length}</Text>
      {orders.map(orderItem => (
        <View key={orderItem.id} style={s.card}>
          <Text style={s.heading}>{orderItem.status} · ₹{Number(orderItem.total).toFixed(2)}</Text>
          <Text>Payment: {orderItem.paymentStatus}</Text>
          <Text>{(orderItem.items || []).map(item => `${item.itemName} × ${item.quantity}`).join(", ")}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  box: { padding: 12, gap: 10 },
  title: { fontSize: 20, fontWeight: "700" },
  heading: { fontSize: 16, fontWeight: "700" },
  card: { borderWidth: 1, borderColor: "#dce1ea", borderRadius: 9, padding: 12, gap: 6 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: { width: 72, borderWidth: 1, borderColor: "#ccc", borderRadius: 8, padding: 8 },
  primary: { backgroundColor: "#2457c5", padding: 10, borderRadius: 8 },
  white: { color: "#fff", fontWeight: "700" },
  secondary: { padding: 8, borderWidth: 1, borderColor: "#ddd", borderRadius: 8 },
  blue: { color: "#2457c5", fontWeight: "700" },
  notice: { color: "#16703b" },
  error: { color: "#b42318" },
});

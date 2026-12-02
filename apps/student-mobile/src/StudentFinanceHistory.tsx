import React from "react";
import { Text, View } from "react-native";

type Payment = { id: string; amount: string | number; method: string; reference: string; paidAt: string; feeReceipt?: { receiptNumber: string; invoiceNumber?: string | null } | null };
export type StudentFee = {
  id: string; title: string; category: string; currency: string; amount: string | number; amountPaid: string | number; status: string; dueAt?: string | null;
  invoice?: { invoiceNumber: string; status: string; total: string | number; amountDue: string | number } | null;
  installmentSchedule?: { installments: Array<{ id: string; sequence: number; amount: string | number; amountPaid: string | number; dueAt: string; status: string }> } | null;
  payments: Payment[];
};

const amount = (value: string | number) => {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
};

export function StudentFinanceHistory({ fees }: { fees: StudentFee[] }) {
  const totals = new Map<string, { due: number; paid: number }>();
  for (const fee of fees) {
    const value = totals.get(fee.currency) || { due: 0, paid: 0 };
    value.due += Math.max(0, Number(fee.amount) - Number(fee.amountPaid));
    value.paid += Number(fee.amountPaid);
    totals.set(fee.currency, value);
  }
  return <View accessibilityLabel="My fees and receipts" style={{ gap: 10 }}>
    <Text style={{ fontWeight: "800", fontSize: 18 }}>My fees & receipts</Text>
    {!fees.length ? <Text style={{ color: "#667085" }}>No published fee statements are available.</Text> : null}
    {[...totals].map(([currency, total]) => <Text key={currency} style={{ color: "#475467" }}>{currency} · Outstanding {total.due.toFixed(2)} · Paid {total.paid.toFixed(2)}</Text>)}
    {fees.map(fee => <View key={fee.id} style={{ borderWidth: 1, borderColor: "#d0d5dd", borderRadius: 10, padding: 12, gap: 4 }}>
      <Text style={{ fontWeight: "700" }}>{fee.title} · {fee.status.replaceAll("_", " ")}</Text>
      <Text>{fee.category} · Due {fee.dueAt?.slice(0, 10) || "—"}</Text>
      <Text>{fee.currency} {amount(fee.amountPaid)} paid of {amount(fee.amount)}</Text>
      {fee.invoice ? <Text>Invoice {fee.invoice.invoiceNumber} · {fee.invoice.status.replaceAll("_", " ")} · Due {fee.currency} {amount(fee.invoice.amountDue)}</Text> : <Text>Invoice not yet issued</Text>}
      {fee.installmentSchedule?.installments.map(item => <Text key={item.id} style={{ color: "#667085" }}>Installment {item.sequence} · {item.dueAt.slice(0, 10)} · {fee.currency} {amount(item.amount)} · Paid {amount(item.amountPaid)}</Text>)}
      {fee.payments.map(payment => <View key={payment.id} style={{ marginTop: 4 }}>
        <Text>{payment.method} · {payment.reference} · {payment.paidAt.slice(0, 10)} · {fee.currency} {amount(payment.amount)}</Text>
        <Text style={{ color: "#344054" }}>{payment.feeReceipt ? `Receipt ${payment.feeReceipt.receiptNumber}${payment.feeReceipt.invoiceNumber ? ` · Invoice ${payment.feeReceipt.invoiceNumber}` : ""}` : "Receipt pending"}</Text>
      </View>)}
    </View>)}
  </View>;
}

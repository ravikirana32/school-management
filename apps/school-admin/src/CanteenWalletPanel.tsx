import React, { useState } from "react";

type Props = { apiBase: string; organizationId: string; schoolId: string; token: string };
type WalletDiscrepancy = { walletId: string; studentId: string; balance: number; ledgerBalance: number; variance: number };
type WalletReconciliation = { data?: { walletCount: number; discrepancies: WalletDiscrepancy[] } };
type WalletRequest =
  | { studentId: string; amount: number; idempotencyKey: string; note: string }
  | { studentId: string; totalMeals: number; entitlementName: string; validFrom: string; validTo: string | null };

export function CanteenWalletPanel({ apiBase, organizationId, schoolId, token }: Props) {
  const [student, setStudent] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [entName, setEntName] = useState("");
  const [meals, setMeals] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [recon, setRecon] = useState<WalletReconciliation | null>(null);
  const [message, setMessage] = useState("");
  const root = `${apiBase.replace(/\/$/, "")}/api/v1/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/canteen`;

  async function call<T = unknown>(path: string, body?: WalletRequest): Promise<T> {
    const response = await fetch(root + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
    return payload.data as T;
  }

  async function topup() {
    try {
      await call("/wallet/topups", {
        studentId: student,
        amount: Number(amount),
        idempotencyKey: `topup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        note,
      });
      setMessage("Wallet top-up recorded.");
      setAmount("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to record wallet top-up");
    }
  }

  async function grant() {
    try {
      await call("/meal-entitlements", {
        studentId: student,
        entitlementName: entName || "Meal entitlement",
        totalMeals: Number(meals),
        validFrom: new Date(`${from}T00:00:00.000Z`).toISOString(),
        validTo: to ? new Date(`${to}T23:59:59.000Z`).toISOString() : null,
      });
      setMessage("Meal entitlement created.");
      setMeals("");
      setEntName("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create meal entitlement");
    }
  }

  async function reconcile() {
    try {
      setRecon(await call<WalletReconciliation>("/wallet/reconciliation"));
      setMessage("Wallet reconciliation loaded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to load wallet reconciliation");
    }
  }

  return (
    <section style={{ border: "1px solid #d0d5dd", borderRadius: 10, padding: 14, display: "grid", gap: 10 }}>
      <h3>Wallet &amp; meal entitlements</h3>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input placeholder="Student ID" value={student} onChange={event => setStudent(event.target.value)} />
        <input type="number" min="0.01" step="0.01" placeholder="Top-up amount (₹)" value={amount} onChange={event => setAmount(event.target.value)} />
        <input placeholder="Top-up note" value={note} onChange={event => setNote(event.target.value)} />
        <button disabled={!student.trim() || !amount || Number(amount) <= 0} onClick={() => void topup()}>Record wallet top-up</button>
      </div>
      <hr />
      <h4>Grant meal entitlement</h4>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input placeholder="Entitlement name" value={entName} onChange={event => setEntName(event.target.value)} />
        <input type="number" min="1" placeholder="Meal count" value={meals} onChange={event => setMeals(event.target.value)} />
        <input type="date" value={from} onChange={event => setFrom(event.target.value)} aria-label="Valid from" />
        <input type="date" value={to} onChange={event => setTo(event.target.value)} aria-label="Valid until" />
        <button disabled={!student.trim() || !meals || Number(meals) <= 0 || !from} onClick={() => void grant()}>Grant meals</button>
      </div>
      <div>
        <button onClick={() => void reconcile()}>Run wallet reconciliation</button>
        {message && <p role="status">{message}</p>}
      </div>
      {recon && <div>
        <strong>Wallets: {recon.data?.walletCount ?? 0} · Discrepancies: {recon.data?.discrepancies?.length ?? 0}</strong>
        {(recon.data?.discrepancies ?? []).map(discrepancy => (
          <div key={discrepancy.walletId} style={{ color: "#b42318" }}>
            Student {discrepancy.studentId}: wallet ₹{discrepancy.balance.toFixed(2)} vs ledger ₹{discrepancy.ledgerBalance.toFixed(2)} · difference ₹{discrepancy.variance.toFixed(2)}
          </div>
        ))}
      </div>}
    </section>
  );
}

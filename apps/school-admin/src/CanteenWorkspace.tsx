import { CanteenDietarySafetyPanel } from './CanteenDietarySafetyPanel';
import React, { useEffect, useState } from 'react';
import { CanteenProductionPanel } from './CanteenProductionPanel';
import { CanteenPreorderPanel } from './CanteenPreorderPanel';
import { CanteenWalletPanel } from './CanteenWalletPanel';
type CanteenMenuItem = {
  id: string;
  name: string;
  category: string;
  price: number;
  allergens?: string[];
  isAvailable: boolean;
};
type CanteenOrderItem = { itemName: string; quantity: number };
type CanteenOrder = {
  id: string;
  studentId: string;
  orderDate: string;
  status: string;
  total: number;
  items?: CanteenOrderItem[];
  paymentStatus?: string;
  paymentMethod?: string;
};
type CanteenStockItem = {
  id: string;
  name: string;
  quantity?: number;
  currentQuantity?: number;
  reorderLevel?: number;
  unit?: string;
  ingredientId?: string;
};
type CanteenLedgerEntry = {
  id: string;
  createdAt: string;
  stockItemId: string;
  stockItem?: { name?: string };
  movementType?: string;
  quantityDelta?: number;
  balanceAfter?: number;
  unit?: string;
  reason?: string;
};
type CanteenReconciliationItem = {
  stockItemId: string;
  name: string;
  currentQuantity: number;
  ledgerQuantity: number;
  difference: number;
  unit?: string;
  reconciled: boolean;
};
type CanteenReconciliation = {
  items: CanteenReconciliationItem[];
  discrepancyCount: number;
};
type CanteenIngredient = {
  id: string;
  name: string;
  unit: string;
  allergens?: string[];
};
type CanteenRecipeIngredient = {
  ingredientId: string;
  ingredient?: CanteenIngredient;
  quantity: number;
  unit: string;
};
type CanteenRecipe = {
  id: string;
  name: string;
  yieldQuantity: number;
  yieldUnit: string;
  nutrition?: { calories?: number };
  allergens?: string[];
  ingredients?: CanteenRecipeIngredient[];
};
type CanteenMealPlan = { id: string; name: string; price: number };
type CanteenAllocation = {
  id: string;
  studentId: string;
  mealPlanId?: string;
  status: string;
};
type CanteenVendor = { id: string; name: string; isActive: boolean };
type CanteenPurchaseOrderLine = {
  id: string;
  stockItemId: string;
  orderedQuantity: number;
  receivedQuantity: number;
  unitCost: number;
};
type CanteenPurchaseOrder = {
  id: string;
  orderNumber: string;
  supplier?: { name?: string };
  status: string;
  lines?: CanteenPurchaseOrderLine[];
};
type CanteenStockLot = {
  id: string;
  stockItemId: string;
  stockItem?: { name?: string };
  lotCode: string;
  remainingQuantity: number;
  unit?: string;
  expiryDate?: string;
  supplierName?: string;
};
function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
type Props = {
  apiBase: string;
  organizationId: string;
  schoolId: string;
  token: string;
};
export function CanteenWorkspace({
  apiBase,
  organizationId,
  schoolId,
  token,
}: Props) {
  const [menu, setMenu] = useState<CanteenMenuItem[]>([]),
    [orders, setOrders] = useState<CanteenOrder[]>([]),
    [stock, setStock] = useState<CanteenStockItem[]>([]),
    [ledger, setLedger] = useState<CanteenLedgerEntry[]>([]),
    [reconciliation, setReconciliation] = useState<CanteenReconciliation>({
      items: [],
      discrepancyCount: 0,
    }),
    [dashboard, setDashboard] = useState<Record<string, string | number>>({}),
    [name, setName] = useState(''),
    [category, setCategory] = useState('MEAL'),
    [price, setPrice] = useState(''),
    [menuAllergens, setMenuAllergens] = useState(''),
    [studentId, setStudentId] = useState(''),
    [quantity, setQuantity] = useState('1'),
    [stockName, setStockName] = useState(''),
    [stockQty, setStockQty] = useState(''),
    [stockIngredientId, setStockIngredientId] = useState(''),
    [receiptStockId, setReceiptStockId] = useState(''),
    [receiptQty, setReceiptQty] = useState(''),
    [adjustStockId, setAdjustStockId] = useState(''),
    [adjustDelta, setAdjustDelta] = useState(''),
    [adjustReason, setAdjustReason] = useState(''),
    [consumeRecipeId, setConsumeRecipeId] = useState(''),
    [consumeProductionQty, setConsumeProductionQty] = useState(''),
    [mealPlanName, setMealPlanName] = useState(''),
    [mealPlanPrice, setMealPlanPrice] = useState(''),
    [mealPlans, setMealPlans] = useState<CanteenMealPlan[]>([]),
    [allocations, setAllocations] = useState<CanteenAllocation[]>([]),
    [allocationStudent, setAllocationStudent] = useState(''),
    [allocationPlan, setAllocationPlan] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const root = `${apiBase.replace(/\/$/, '')}/api/v1/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/canteen`;
  async function call(path: string, init: RequestInit = {}) {
    const r = await fetch(root + path, {
      ...init,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        ...init.headers,
      },
    });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || `Request failed (${r.status})`);
    return b.data;
  }
  async function refresh() {
    setBusy(true);
    setError('');
    try {
      const [m, o, s, d, mp, al, ig, rc, lg, recon] = await Promise.all([
        call('/menu'),
        call('/orders'),
        call('/stock'),
        call('/dashboard'),
        call('/meal-plans'),
        call('/allocations'),
        call('/ingredients'),
        call('/recipes'),
        call('/stock/ledger'),
        call('/stock/reconciliation'),
      ]);
      setMenu(m || []);
      setOrders(o || []);
      setStock(s || []);
      setDashboard(d || {});
      setMealPlans(mp || []);
      setAllocations(al || []);
      setIngredients(ig || []);
      setRecipes(rc || []);
      setLedger(lg || []);
      setReconciliation(recon || { items: [], discrepancyCount: 0 });
    } catch (e: unknown) {
      setError(getErrorMessage(e) || 'Unable to load canteen data');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [root]);
  async function toggleMenuAvailability(item: CanteenMenuItem) {
    try {
      await call(`/menu/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function addMenu() {
    if (!name.trim() || !price) return;
    try {
      await call('/menu', {
        method: 'POST',
        body: JSON.stringify({
          name,
          category,
          price: Number(price),
          allergens: menuAllergens
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
          isAvailable: true,
        }),
      });
      setName('');
      setPrice('');
      setMenuAllergens('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function placeOrder() {
    if (!studentId || !menu.length) return;
    try {
      await call('/orders', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          orderDate: new Date().toISOString(),
          items: [{ menuItemId: menu[0].id, quantity: Number(quantity) }],
        }),
      });
      setStudentId('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function addMealPlan() {
    if (!mealPlanName.trim() || !mealPlanPrice) return;
    try {
      await call('/meal-plans', {
        method: 'POST',
        body: JSON.stringify({
          name: mealPlanName,
          price: Number(mealPlanPrice),
        }),
      });
      setMealPlanName('');
      setMealPlanPrice('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function allocate() {
    if (!allocationStudent || !allocationPlan) return;
    try {
      await call('/allocations', {
        method: 'POST',
        body: JSON.stringify({
          studentId: allocationStudent,
          mealPlanId: allocationPlan,
          validFrom: new Date().toISOString(),
        }),
      });
      setAllocationStudent('');
      setAllocationPlan('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function addStock() {
    if (!stockName.trim() || stockQty === '') return;
    try {
      await call('/stock', {
        method: 'POST',
        body: JSON.stringify({
          name: stockName,
          ingredientId: stockIngredientId || undefined,
          quantity: Number(stockQty),
          unit: stockIngredientId
            ? ingredients.find((i) => i.id === stockIngredientId)?.unit ||
              'unit'
            : 'unit',
        }),
      });
      setStockName('');
      setStockQty('');
      setStockIngredientId('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function receiveStock() {
    if (!receiptStockId || !receiptQty || Number(receiptQty) <= 0) return;
    try {
      await call(`/stock/${receiptStockId}/receipts`, {
        method: 'POST',
        body: JSON.stringify({
          quantity: Number(receiptQty),
          reason: 'Admin stock receipt',
        }),
      });
      setReceiptQty('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function adjustStock() {
    if (!adjustStockId || adjustDelta === '' || !adjustReason.trim()) return;
    try {
      await call(`/stock/${adjustStockId}/adjustments`, {
        method: 'POST',
        body: JSON.stringify({
          delta: Number(adjustDelta),
          reason: adjustReason,
        }),
      });
      setAdjustDelta('');
      setAdjustReason('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function consumeRecipe() {
    if (
      !consumeRecipeId ||
      !consumeProductionQty ||
      Number(consumeProductionQty) <= 0
    )
      return;
    try {
      await call(`/recipes/${consumeRecipeId}/consume`, {
        method: 'POST',
        body: JSON.stringify({
          productionQuantity: Number(consumeProductionQty),
          reason: 'Admin production consumption',
        }),
      });
      setConsumeProductionQty('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function markPaid(id: string) {
    try {
      await call(`/orders/${id}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentMethod: 'CASH' }),
      });
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function serve(id: string) {
    try {
      await call(`/orders/${id}/serve`, { method: 'POST' });
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  const [ingredients, setIngredients] = useState<CanteenIngredient[]>([]),
    [recipes, setRecipes] = useState<CanteenRecipe[]>([]),
    [ingredientName, setIngredientName] = useState(''),
    [ingredientUnit, setIngredientUnit] = useState('g'),
    [ingredientAllergens, setIngredientAllergens] = useState(''),
    [recipeName, setRecipeName] = useState(''),
    [recipeYield, setRecipeYield] = useState('1'),
    [recipeYieldUnit, setRecipeYieldUnit] = useState('serving'),
    [recipeIngredientId, setRecipeIngredientId] = useState(''),
    [recipeIngredientQty, setRecipeIngredientQty] = useState('100'),
    [recipeIngredientUnit, setRecipeIngredientUnit] = useState('g'),
    [recipeCalories, setRecipeCalories] = useState('');
  async function addIngredient() {
    if (!ingredientName.trim()) return;
    try {
      await call('/ingredients', {
        method: 'POST',
        body: JSON.stringify({
          name: ingredientName,
          unit: ingredientUnit,
          allergens: ingredientAllergens
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        }),
      });
      setIngredientName('');
      setIngredientAllergens('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function addRecipe() {
    if (!recipeName.trim() || !recipeIngredientId || !recipeIngredientQty)
      return;
    try {
      await call('/recipes', {
        method: 'POST',
        body: JSON.stringify({
          name: recipeName,
          yieldQuantity: Number(recipeYield) || 1,
          yieldUnit: recipeYieldUnit,
          nutrition: recipeCalories
            ? { calories: Number(recipeCalories) }
            : undefined,
          ingredients: [
            {
              ingredientId: recipeIngredientId,
              quantity: Number(recipeIngredientQty),
              unit: recipeIngredientUnit,
            },
          ],
        }),
      });
      setRecipeName('');
      setRecipeCalories('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  return (
    <main style={{ display: 'grid', gap: 14, maxWidth: 1100 }}>
      <h2>Canteen & Meals</h2>
      <p>Menu, orders, meal serving and basic stock management.</p>
      {error && (
        <p role="alert" style={{ color: '#b42318' }}>
          {error}
        </p>
      )}
      <button onClick={() => void refresh()} disabled={busy}>
        Refresh workspace
      </button>
      <section style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {Object.entries(dashboard).map(([k, v]) => (
          <div
            key={k}
            style={{
              border: '1px solid #ddd',
              borderRadius: 8,
              padding: 12,
              minWidth: 130,
            }}
          >
            <strong>{String(v)}</strong>
            <div>{k.replace(/[A-Z]/g, (m) => ' ' + m.toLowerCase())}</div>
          </div>
        ))}
      </section>
      <fieldset>
        <legend>Add menu item</legend>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            placeholder="Item name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option>MEAL</option>
            <option>SNACK</option>
            <option>DRINK</option>
            <option>OTHER</option>
          </select>
          <input
            placeholder="Price"
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          <input
            placeholder="Allergens comma-separated"
            value={menuAllergens}
            onChange={(e) => setMenuAllergens(e.target.value)}
          />
          <button
            disabled={busy || !name.trim() || !price}
            onClick={() => void addMenu()}
          >
            Add item
          </button>
        </div>
      </fieldset>
      <section>
        <h3>Menu ({menu.length})</h3>
        {menu.map((i) => (
          <div
            key={i.id}
            style={{ padding: 8, borderBottom: '1px solid #ddd' }}
          >
            {i.name} · {i.category} · ₹{Number(i.price).toFixed(2)} · Allergens:{' '}
            {(i.allergens || []).join(', ') || 'NOT LABELLED'}{' '}
            <span>{i.isAvailable ? 'Available' : 'Unavailable'}</span>{' '}
            <button onClick={() => void toggleMenuAvailability(i)}>
              {i.isAvailable ? 'Disable' : 'Enable'}
            </button>
          </div>
        ))}
      </section>
      <fieldset>
        <legend>Meal plans & student allocation</legend>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            placeholder="Meal plan name"
            value={mealPlanName}
            onChange={(e) => setMealPlanName(e.target.value)}
          />
          <input
            type="number"
            placeholder="Plan price"
            value={mealPlanPrice}
            onChange={(e) => setMealPlanPrice(e.target.value)}
          />
          <button
            disabled={!mealPlanName.trim() || !mealPlanPrice || busy}
            onClick={() => void addMealPlan()}
          >
            Create plan
          </button>
        </div>
        <div
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}
        >
          <input
            placeholder="Student ID"
            value={allocationStudent}
            onChange={(e) => setAllocationStudent(e.target.value)}
          />
          <select
            value={allocationPlan}
            onChange={(e) => setAllocationPlan(e.target.value)}
          >
            <option value="">Select meal plan</option>
            {mealPlans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · ₹{Number(p.price).toFixed(2)}
              </option>
            ))}
          </select>
          <button
            disabled={!allocationStudent || !allocationPlan || busy}
            onClick={() => void allocate()}
          >
            Allocate plan
          </button>
        </div>
        <div>
          {mealPlans.map((p) => (
            <div key={p.id}>
              {p.name} · ₹{Number(p.price).toFixed(2)}
            </div>
          ))}
        </div>
        <h4>Allocations ({allocations.length})</h4>
        {allocations.map((a) => (
          <div key={a.id}>
            Student {a.studentId} · Plan {a.mealPlanId || '—'} · {a.status}
          </div>
        ))}
      </fieldset>
      <fieldset>
        <legend>Create basic order (first menu item)</legend>
        <input
          placeholder="Student ID"
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
        />
        <input
          type="number"
          min="1"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          style={{ width: 90 }}
        />
        <button
          disabled={!studentId || !menu.length || busy}
          onClick={() => void placeOrder()}
        >
          Place order
        </button>
      </fieldset>
      <section>
        <h3>Orders ({orders.length})</h3>
        {orders.map((o) => (
          <div
            key={o.id}
            style={{
              border: '1px solid #ddd',
              borderRadius: 8,
              padding: 10,
              marginBottom: 8,
            }}
          >
            <strong>
              {o.id.slice(-8)} · {o.status} · ₹{Number(o.total).toFixed(2)}
            </strong>
            <div>
              Student: {o.studentId} ·{' '}
              {new Date(o.orderDate).toLocaleDateString()}
            </div>
            <div>
              {o.items
                ?.map((i) => `${i.itemName} × ${i.quantity}`)
                .join(', ')}
            </div>
            <div>
              Payment: {o.paymentStatus} {o.paymentMethod || ''}
            </div>
            {o.paymentStatus !== 'PAID' && (
              <button onClick={() => void markPaid(o.id)}>
                Record cash payment
              </button>
            )}
            {!['SERVED', 'CANCELLED'].includes(o.status) && (
              <button onClick={() => void serve(o.id)}>Mark served</button>
            )}
          </div>
        ))}
      </section>
      <fieldset>
        <legend>Stock item & opening balance</legend>
        <input
          placeholder="Stock item"
          value={stockName}
          onChange={(e) => setStockName(e.target.value)}
        />
        <select
          value={stockIngredientId}
          onChange={(e) => setStockIngredientId(e.target.value)}
        >
          <option value="">Unlinked ingredient</option>
          {ingredients.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} · {i.unit}
            </option>
          ))}
        </select>
        <input
          type="number"
          min="0"
          placeholder="Opening quantity"
          value={stockQty}
          onChange={(e) => setStockQty(e.target.value)}
        />
        <button
          onClick={() => void addStock()}
          disabled={!stockName.trim() || stockQty === '' || busy}
        >
          Add stock item
        </button>
      </fieldset>
      <section>
        <h3>Stock ({stock.length})</h3>
        {stock.map((i) => (
          <div
            key={i.id}
            style={{ padding: 8, borderBottom: '1px solid #ddd' }}
          >
            {i.name}: {i.quantity} {i.unit} · reorder at {i.reorderLevel} ·
            linked ingredient{' '}
            {i.ingredientId
              ? ingredients.find((x) => x.id === i.ingredientId)?.name ||
                i.ingredientId
              : '—'}
          </div>
        ))}
      </section>
      <fieldset>
        <legend>Stock receipts</legend>
        <select
          value={receiptStockId}
          onChange={(e) => setReceiptStockId(e.target.value)}
        >
          <option value="">Select stock item</option>
          {stock.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} · current {i.quantity} {i.unit}
            </option>
          ))}
        </select>
        <input
          type="number"
          min="0.001"
          step="0.001"
          placeholder="Receipt quantity"
          value={receiptQty}
          onChange={(e) => setReceiptQty(e.target.value)}
        />
        <button
          disabled={
            !receiptStockId || !receiptQty || Number(receiptQty) <= 0 || busy
          }
          onClick={() => void receiveStock()}
        >
          Record receipt
        </button>
      </fieldset>
      <fieldset>
        <legend>Stock adjustments</legend>
        <select
          value={adjustStockId}
          onChange={(e) => setAdjustStockId(e.target.value)}
        >
          <option value="">Select stock item</option>
          {stock.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} · current {i.quantity} {i.unit}
            </option>
          ))}
        </select>
        <input
          type="number"
          step="0.001"
          placeholder="Delta (+/-)"
          value={adjustDelta}
          onChange={(e) => setAdjustDelta(e.target.value)}
        />
        <input
          placeholder="Adjustment reason"
          value={adjustReason}
          onChange={(e) => setAdjustReason(e.target.value)}
        />
        <button
          disabled={
            !adjustStockId ||
            adjustDelta === '' ||
            Number(adjustDelta) === 0 ||
            !adjustReason.trim() ||
            busy
          }
          onClick={() => void adjustStock()}
        >
          Apply adjustment
        </button>
      </fieldset>
      <fieldset>
        <legend>Recipe production consumption</legend>
        <select
          value={consumeRecipeId}
          onChange={(e) => setConsumeRecipeId(e.target.value)}
        >
          <option value="">Select recipe</option>
          {recipes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · yield {r.yieldQuantity} {r.yieldUnit}
            </option>
          ))}
        </select>
        <input
          type="number"
          min="0.001"
          step="0.001"
          placeholder="Production quantity"
          value={consumeProductionQty}
          onChange={(e) => setConsumeProductionQty(e.target.value)}
        />
        <button
          disabled={
            !consumeRecipeId ||
            !consumeProductionQty ||
            Number(consumeProductionQty) <= 0 ||
            busy
          }
          onClick={() => void consumeRecipe()}
        >
          Consume ingredients
        </button>
      </fieldset>
      <section>
        <h3>Stock reconciliation</h3>
        <p>
          {reconciliation.discrepancyCount || 0} item(s) with balance
          differences
        </p>
        {(reconciliation.items || [])
          .filter((x) => !x.reconciled)
          .map((x) => (
            <div key={x.stockItemId} style={{ color: '#b42318' }}>
              {x.name}: current {x.currentQuantity} {x.unit} vs ledger{' '}
              {x.ledgerQuantity} {x.unit} (difference {x.difference})
            </div>
          ))}
      </section>
      <section>
        <h3>Recent stock ledger ({ledger.length})</h3>
        {ledger.slice(0, 50).map((e) => (
          <div
            key={e.id}
            style={{ padding: 6, borderBottom: '1px solid #ddd' }}
          >
            {new Date(e.createdAt).toLocaleString()} ·{' '}
            {e.stockItem?.name || e.stockItemId} · {e.movementType} ·{' '}
            {Number(e.quantityDelta) > 0 ? '+' : ''}
            {Number(e.quantityDelta).toFixed(3)} {e.unit} · balance{' '}
            {Number(e.balanceAfter).toFixed(3)} {e.reason || ''}
          </div>
        ))}
      </section>
      <fieldset>
        <legend>Recipe & ingredient foundation</legend>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            placeholder="Ingredient name"
            value={ingredientName}
            onChange={(e) => setIngredientName(e.target.value)}
          />
          <input
            placeholder="Unit (g, ml, piece)"
            value={ingredientUnit}
            onChange={(e) => setIngredientUnit(e.target.value)}
            style={{ width: 120 }}
          />
          <input
            placeholder="Allergens, comma-separated"
            value={ingredientAllergens}
            onChange={(e) => setIngredientAllergens(e.target.value)}
          />
          <button
            disabled={!ingredientName.trim() || busy}
            onClick={() => void addIngredient()}
          >
            Add ingredient
          </button>
        </div>
        <h4>Ingredients ({ingredients.length})</h4>
        {ingredients.map((i) => (
          <div key={i.id}>
            {i.name} · unit {i.unit} · allergens:{' '}
            {(i.allergens || []).join(', ') || 'none listed'}
          </div>
        ))}
        <hr />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            placeholder="Recipe name"
            value={recipeName}
            onChange={(e) => setRecipeName(e.target.value)}
          />
          <input
            type="number"
            min="0.001"
            step="0.001"
            placeholder="Yield"
            value={recipeYield}
            onChange={(e) => setRecipeYield(e.target.value)}
            style={{ width: 100 }}
          />
          <input
            placeholder="Yield unit"
            value={recipeYieldUnit}
            onChange={(e) => setRecipeYieldUnit(e.target.value)}
            style={{ width: 120 }}
          />
          <input
            type="number"
            min="0"
            placeholder="Calories per yield (optional)"
            value={recipeCalories}
            onChange={(e) => setRecipeCalories(e.target.value)}
            style={{ width: 160 }}
          />
          <select
            value={recipeIngredientId}
            onChange={(e) => setRecipeIngredientId(e.target.value)}
          >
            <option value="">Select ingredient</option>
            {ingredients.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0.001"
            step="0.001"
            value={recipeIngredientQty}
            onChange={(e) => setRecipeIngredientQty(e.target.value)}
            style={{ width: 100 }}
          />
          <input
            placeholder="Ingredient unit"
            value={recipeIngredientUnit}
            onChange={(e) => setRecipeIngredientUnit(e.target.value)}
            style={{ width: 100 }}
          />
          <button
            disabled={!recipeName.trim() || !recipeIngredientId || busy}
            onClick={() => void addRecipe()}
          >
            Create recipe
          </button>
        </div>
        <h4>Recipes ({recipes.length})</h4>
        {recipes.map((r) => (
          <div
            key={r.id}
            style={{ padding: 8, borderBottom: '1px solid #ddd' }}
          >
            <strong>{r.name}</strong> · yield {r.yieldQuantity} {r.yieldUnit} ·{' '}
            {r.nutrition?.calories != null
              ? `${r.nutrition.calories} kcal`
              : 'nutrition not entered'}{' '}
            · allergens: {(r.allergens || []).join(', ') || 'not specified'}
            <div>
              {(r.ingredients || [])
                .map(
                  (ri) =>
                    `${ri.ingredient?.name || ri.ingredientId}: ${ri.quantity} ${ri.unit}`,
                )
                .join(' · ')}
            </div>
          </div>
        ))}
      </fieldset>
      <CanteenDietarySafetyPanel
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
      <CanteenProductionPanel
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
      <CanteenPreorderPanel
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
      <CanteenWalletPanel
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
      <CanteenProcurementPanel
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
    </main>
  );
}

function CanteenProcurementPanel({
  apiBase,
  organizationId,
  schoolId,
  token,
}: {
  apiBase: string;
  organizationId: string;
  schoolId: string;
  token: string;
}) {
  const [vendors, setVendors] = useState<CanteenVendor[]>([]),
    [orders, setOrders] = useState<CanteenPurchaseOrder[]>([]),
    [stock, setStock] = useState<CanteenStockItem[]>([]),
    [lots, setLots] = useState<CanteenStockLot[]>([]),
    [vendorName, setVendorName] = useState(''),
    [poNumber, setPoNumber] = useState(''),
    [selectedVendor, setSelectedVendor] = useState(''),
    [stockId, setStockId] = useState(''),
    [orderedQty, setOrderedQty] = useState(''),
    [unitCost, setUnitCost] = useState('0'),
    [orderId, setOrderId] = useState(''),
    [lineId, setLineId] = useState(''),
    [receiveQty, setReceiveQty] = useState(''),
    [lotCode, setLotCode] = useState(''),
    [expiry, setExpiry] = useState(''),
    [error, setError] = useState('');
  const root = `${apiBase.replace(/\/$/, '')}/api/v1/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/canteen`;
  async function call(path: string, init: RequestInit = {}) {
    const res = await fetch(root + path, {
      ...init,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        ...init.headers,
      },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(body.error || `Request failed (${res.status})`);
    return body.data;
  }
  async function refresh() {
    try {
      const [v, o, s, l] = await Promise.all([
        call('/suppliers'),
        call('/purchase-orders'),
        call('/stock'),
        call('/stock/lots'),
      ]);
      setVendors(v || []);
      setOrders(o || []);
      setStock(s || []);
      setLots(l || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  useEffect(() => {
    void refresh();
  }, [root]);
  async function addVendor() {
    if (!vendorName.trim()) return;
    try {
      await call('/suppliers', {
        method: 'POST',
        body: JSON.stringify({ name: vendorName }),
      });
      setVendorName('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function createPO() {
    if (!selectedVendor || !poNumber.trim() || !stockId || !orderedQty) return;
    try {
      await call('/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: selectedVendor,
          orderNumber: poNumber,
          lines: [
            {
              stockItemId: stockId,
              orderedQuantity: Number(orderedQty),
              unitCost: Number(unitCost || 0),
            },
          ],
        }),
      });
      setPoNumber('');
      setOrderedQty('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function receive() {
    if (!orderId || !lineId || !receiveQty || !lotCode.trim()) return;
    try {
      await call(`/purchase-orders/${orderId}/receive`, {
        method: 'POST',
        body: JSON.stringify({
          lineId,
          quantity: Number(receiveQty),
          lotCode,
          expiryDate: expiry
            ? new Date(expiry + 'T00:00:00.000Z').toISOString()
            : undefined,
        }),
      });
      setReceiveQty('');
      setLotCode('');
      setExpiry('');
      await refresh();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  return (
    <fieldset style={{ display: 'grid', gap: 10 }}>
      <legend>
        Procurement · Suppliers · Purchase Orders · Lots & Expiry (P547)
      </legend>
      {error && (
        <p role="alert" style={{ color: '#b42318' }}>
          {error}
        </p>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          placeholder="Supplier name"
          value={vendorName}
          onChange={(e) => setVendorName(e.target.value)}
        />
        <button disabled={!vendorName.trim()} onClick={() => void addVendor()}>
          Add supplier
        </button>
        <button onClick={() => void refresh()}>Refresh procurement</button>
      </div>
      <div>
        <h4>Suppliers ({vendors.length})</h4>
        {vendors.map((v) => (
          <div key={v.id}>
            {v.name} {v.isActive ? '· Active' : '· Inactive'}
          </div>
        ))}
      </div>
      <div>
        <h4>Create purchase order</h4>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            value={selectedVendor}
            onChange={(e) => setSelectedVendor(e.target.value)}
          >
            <option value="">Supplier</option>
            {vendors
              .filter((v) => v.isActive)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
          </select>
          <input
            placeholder="PO number"
            value={poNumber}
            onChange={(e) => setPoNumber(e.target.value)}
          />
          <select value={stockId} onChange={(e) => setStockId(e.target.value)}>
            <option value="">Stock item</option>
            {stock.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · {i.unit}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0.001"
            step="0.001"
            placeholder="Qty"
            value={orderedQty}
            onChange={(e) => setOrderedQty(e.target.value)}
          />
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="Unit cost"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
          />
          <button
            disabled={
              !selectedVendor ||
              !poNumber.trim() ||
              !stockId ||
              !orderedQty ||
              Number(orderedQty) <= 0
            }
            onClick={() => void createPO()}
          >
            Create PO
          </button>
        </div>
      </div>
      <div>
        <h4>Purchase orders ({orders.length})</h4>
        {orders.map((o) => (
          <div
            key={o.id}
            style={{ padding: 6, borderBottom: '1px solid #ddd' }}
          >
            <strong>{o.orderNumber}</strong> · {o.supplier?.name} · {o.status}
            {o.lines?.map((ln) => (
              <div key={ln.id}>
                {stock.find((x) => x.id === ln.stockItemId)?.name ||
                  ln.stockItemId}
                : {ln.receivedQuantity}/{ln.orderedQuantity} received · ₹
                {ln.unitCost}/unit
              </div>
            ))}
          </div>
        ))}
      </div>
      <div>
        <h4>Receive against PO (partial receiving supported)</h4>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            value={orderId}
            onChange={(e) => {
              setOrderId(e.target.value);
              setLineId('');
            }}
          >
            <option value="">Select PO</option>
            {orders
              .filter(
                (o) => !['CLOSED', 'CANCELLED', 'RECEIVED'].includes(o.status),
              )
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {o.supplier?.name}
                </option>
              ))}
          </select>
          <select value={lineId} onChange={(e) => setLineId(e.target.value)}>
            <option value="">PO line</option>
            {orders
              .find((o) => o.id === orderId)
              ?.lines?.filter(
                (l) =>
                  Number(l.receivedQuantity) < Number(l.orderedQuantity),
              )
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {stock.find((i) => i.id === l.stockItemId)?.name ||
                    l.stockItemId}{' '}
                  · outstanding{' '}
                  {Number(l.orderedQuantity) - Number(l.receivedQuantity)}
                </option>
              ))}
          </select>
          <input
            type="number"
            min="0.001"
            step="0.001"
            placeholder="Received qty"
            value={receiveQty}
            onChange={(e) => setReceiveQty(e.target.value)}
          />
          <input
            placeholder="Lot / batch code"
            value={lotCode}
            onChange={(e) => setLotCode(e.target.value)}
          />
          <input
            type="date"
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
          />
          <button
            disabled={
              !orderId ||
              !lineId ||
              !receiveQty ||
              Number(receiveQty) <= 0 ||
              !lotCode.trim()
            }
            onClick={() => void receive()}
          >
            Record receiving
          </button>
        </div>
      </div>
      <div>
        <h4>Stock lots / expiry</h4>
        {lots.map((l) => (
          <div
            key={l.id}
            style={{ padding: 5, borderBottom: '1px solid #ddd' }}
          >
            {l.stockItem?.name || l.stockItemId} · Lot {l.lotCode} · remaining{' '}
            {l.remainingQuantity} {l.unit} · expiry{' '}
            {l.expiryDate
              ? new Date(l.expiryDate).toLocaleDateString()
              : 'not set'}{' '}
            · supplier {l.supplierName || '—'}
          </div>
        ))}
      </div>
    </fieldset>
  );
}

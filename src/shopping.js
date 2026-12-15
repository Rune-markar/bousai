import { getLoadout } from './loadouts.js';
import { redistributeProductTargets, uid, stockpileBudgetProjection, portableToiletUnitUses, portableToiletItemKind, isDrinkingCookingWater } from './domain.js';
import { createTransaction, normalizeInventoryItem } from './state.js';
import { sharedProductFields } from './inventoryReview.js';

const purchaseKey = (name) => name.normalize('NFKC').trim().toLocaleLowerCase('ja');

export function shoppingCandidates(state, summary) {
  const entries = new Map();
  const namedProducts = new Map();
  for (const lot of state.inventory) {
    const key = purchaseKey(lot.name);
    const products = namedProducts.get(key) || new Map();
    products.set(lot.productId, lot);
    namedProducts.set(key, products);
  }
  function add(key, name, lot, unit) {
    if (!entries.has(key)) entries.set(key, { key, name, lot, unit, shortage: 0, requests: [], reasons: new Set() });
    return entries.get(key);
  }
  const latestMovements = new Map();
  for (const tx of state.transactions || []) {
    if (tx.quantityDelta && !latestMovements.has(tx.productId)) latestMovements.set(tx.productId, tx.type);
  }
  for (const lot of summary.replenishmentPlan) {
    const row = add('stock:' + lot.productId, lot.name, lot, lot.unit);
    row.shortage += lot.shortage;
    row.reasons.add('在庫目標の不足');
    if (['consume', 'rotate', 'discard'].includes(latestMovements.get(lot.productId))) row.reasons.add('消費・廃棄後の買い足し');
  }
  function request(name, source, reason) {
    const key = purchaseKey(name);
    const matches = namedProducts.get(key);
    const lot = matches?.size === 1 ? matches.values().next().value : null;
    const row = add(lot ? 'stock:' + lot.productId : 'request:' + key, name, lot, lot?.unit || '個');
    row.requests.push(source);
    row.reasons.add(reason);
  }
  for (const entry of state.preparedness?.bagPurchasePlan || []) {
    const loadout = getLoadout(entry.taskId);
    const item = loadout?.items.find(({ id }) => id === entry.itemId);
    if (item) request(item.name, { taskId: entry.taskId, itemId: item.id }, loadout.title);
  }
  for (const item of state.preparedness?.familyItems || []) {
    if (item.needsPurchase) request(item.name, { familyItemId: item.id }, '家族の必需品');
  }
  return [...entries.values()].map((row) => ({
    ...row, reasons: [...row.reasons], quantity: Math.max(row.shortage, row.requests.length),
  }));
}

// Receiving an item is one update: inventory, lot targets, history and the
// explicitly fulfilled shopping requests change together.
export function receiveLot(state, values, { sourceLot, shoppingKey, requests = [], today, note, purchased = false }) {
  const sameBarcode = sourceLot && String(values.barcode || '') === String(sourceLot.barcode || '');
  const productId = sameBarcode && sourceLot.productId ? sourceLot.productId : values.barcode ? 'gtin:' + values.barcode : 'manual:' + uid();
  const created = normalizeInventoryItem({ ...values, productId, id: uid() }, state.inventory.length);
  if (purchased && !(created.quantity > 0)) throw new Error('購入した数量を入力してください');
  const matches = state.inventory.filter((entry) => entry.productId === productId);
  const fields = sharedProductFields(created);
  const added = [...state.inventory.map((entry, index) => entry.productId === productId
    ? normalizeInventoryItem({ ...entry, ...fields }, index) : entry), created];
  const previousTarget = matches.reduce((total, lot) => total + lot.target, 0);
  const inventory = matches.length ? redistributeProductTargets(added, productId, Math.max(previousTarget, created.target), today) : added;
  const settled = purchased ? requests.slice(0, Math.floor(created.quantity)) : [];
  const bagKeys = new Set(settled.filter((r) => r.taskId).map((r) => r.taskId + ':' + r.itemId));
  const familyIds = new Set(settled.filter((r) => r.familyItemId).map((r) => r.familyItemId));
  const preparedness = settled.length ? {
    ...state.preparedness,
    bagPurchasePlan: state.preparedness.bagPurchasePlan.filter((r) => !bagKeys.has(r.taskId + ':' + r.itemId)),
    familyItems: (state.preparedness.familyItems || []).map((r) => familyIds.has(r.id) ? { ...r, needsPurchase: false } : r),
  } : state.preparedness;
  const transaction = createTransaction('add', created, created.quantity, note, purchased ? { source: 'shopping', purchaseTotal: created.quantity * created.price } : {});
  const householdTools = purchased && shoppingKey && state.householdTools?.shopping
    ? { ...state.householdTools, shopping: state.householdTools.shopping.map((entry) =>
      entry.key === shoppingKey ? { ...entry, count: Math.max(0, entry.count - created.quantity) } : entry) }
    : state.householdTools;
  return { ...state, householdTools, preparedness, inventory, transactions: [transaction, ...state.transactions].slice(0, 500) };
}

// Start with explicit requests and product minimums. Project their replacement
// packages only in memory, then top up the remaining household gap once.
export function householdShopping(state, summary, projection, today) {
  const rows = shoppingCandidates(state, summary);
  const products = new Map(rows.map((row) => [row.key, row]));
  const pending = rows.filter(({ lot }) => lot && !lot.needsVerification && lot.verificationStatus !== 'needs-review')
    .map(({ lot, quantity }) => ({ ...lot, quantity, expiry: today }));
  const remaining = pending.length
    ? stockpileBudgetProjection([...state.inventory, ...pending], state.household, projection.targetDays, 0, today)
    : projection;
  const lots = new Map(summary.rows.map((lot) => [lot.id, lot]));
  const unmatched = [];
  for (const resource of remaining.purchasePlan) {
    const { key, missing, recommendation } = resource;
    let parts = recommendation?.components || (recommendation ? [recommendation] : []);
    if (!parts.length) {
      // Unknown prices do not prevent counting packages. Never assume a
      // partial toilet component by itself is a complete kit.
      const amount = (r) => key === 'water' ? (isDrinkingCookingWater(r) ? r.volumeMl : 0)
        : key === 'food' ? (r.category === 'food' ? r.foodWeightG : 0)
          : portableToiletItemKind(r) === 'kit' ? portableToiletUnitUses(r) : 0;
      const template = summary.rows.find((r) => !r.needsVerification && !r.isExpired && amount(r) > 0);
      if (template) parts = [{ itemId: template.id, quantity: Math.ceil(missing / amount(template)) }];
    }
    if (!parts.length) unmatched.push(resource);
    for (const part of parts) {
      const lot = lots.get(part.itemId);
      if (!lot) continue;
      const product = 'stock:' + lot.productId;
      const row = products.get(product) || { key: product, lot, name: lot.name, unit: lot.unit, quantity: 0, reasons: [], requests: [] };
      row.lot = lot;
      row.quantity += part.quantity;
      row.reasons.push(projection.targetDays + '日目標の不足');
      products.set(product, row);
    }
  }
  return { rows: [...products.values()], unmatched };
}

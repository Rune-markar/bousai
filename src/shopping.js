import { examples, exampleRow } from './planProducts.js';
import { getLoadout } from './loadouts.js';
import {
  redistributeProductTargets,
  uid,
  stockpileBudgetProjection,
  portableToiletUnitUses,
  portableToiletItemKind,
  isDrinkingCookingWater,
} from './domain.js';
import { createTransaction, normalizeInventoryItem } from './state.js';
import { sharedProductFields } from './inventoryReview.js';

import { mealDrill } from './householdTools.js';
import { fits } from './operations.js';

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
    if (!entries.has(key))
      entries.set(key, { key, name, lot, unit, shortage: 0, requests: [], reasons: new Set() });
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
    if (['consume', 'rotate', 'discard'].includes(latestMovements.get(lot.productId)))
      row.reasons.add('消費・廃棄後の買い足し');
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
    ...row,
    reasons: [...row.reasons],
    quantity: Math.max(row.shortage, row.requests.length),
  }));
}

// Receiving an item is one update: inventory, lot targets, history and the
// explicitly fulfilled shopping requests change together.
export function receiveLot(
  state,
  values,
  { sourceLot, shoppingKey, requests = [], today, note, purchased = false },
) {
  const sameBarcode = sourceLot && String(values.barcode || '') === String(sourceLot.barcode || '');
  const productId =
    sameBarcode && sourceLot.productId
      ? sourceLot.productId
      : values.barcode
        ? 'gtin:' + values.barcode
        : 'manual:' + uid();
  const created = normalizeInventoryItem({ ...values, productId, id: uid() }, state.inventory.length);
  if (purchased && !(created.quantity > 0)) throw new Error('購入した数量を入力してください');
  const matches = state.inventory.filter((entry) => entry.productId === productId);
  const fields = sharedProductFields(created);
  const added = [
    ...state.inventory.map((entry, index) =>
      entry.productId === productId ? normalizeInventoryItem({ ...entry, ...fields }, index) : entry,
    ),
    created,
  ];
  const previousTarget = matches.reduce((total, lot) => total + lot.target, 0);
  const inventory = matches.length
    ? redistributeProductTargets(added, productId, Math.max(previousTarget, created.target), today)
    : added;
  const settled = purchased ? requests.slice(0, Math.floor(created.quantity)) : [];
  const bagKeys = new Set(settled.filter((r) => r.taskId).map((r) => r.taskId + ':' + r.itemId));
  const familyIds = new Set(settled.filter((r) => r.familyItemId).map((r) => r.familyItemId));
  const preparedness = settled.length
    ? {
        ...state.preparedness,
        bagPurchasePlan: state.preparedness.bagPurchasePlan.filter(
          (r) => !bagKeys.has(r.taskId + ':' + r.itemId),
        ),
        familyItems: (state.preparedness.familyItems || []).map((r) =>
          familyIds.has(r.id) ? { ...r, needsPurchase: false } : r,
        ),
      }
    : state.preparedness;
  const transaction = createTransaction(
    'add',
    created,
    created.quantity,
    note,
    purchased
      ? { source: 'shopping', purchaseTotal: created.quantity * created.price, store: created.purchaseFrom }
      : {},
  );
  let householdTools = state.householdTools;
  if (purchased && shoppingKey && householdTools?.shopping) {
    const shopping = new Map(householdTools.shopping.map((row) => [row.key, row]));
    const entry = shopping.get(shoppingKey);
    if (entry) {
      shopping.delete(shoppingKey);
      const { nextCount = 0, nextPrice, ...meta } = entry;
      const unreceived = entry.checked ? Math.max(0, Math.ceil(entry.count - created.quantity)) : 0;
      const count = Math.max(0, Math.ceil(entry.count + nextCount - created.quantity));
      // Only link the template actually received, and never combine different package sizes.
      const template = examples.find((p) => 'plan:' + p.key === shoppingKey);
      const samePack =
        template &&
        template.category === created.category &&
        template.unit === created.unit &&
        (template.key === 'water'
          ? isDrinkingCookingWater(created) && created.volumeMl === template.volumeMl
          : template.key === 'food'
            ? created.foodWeightG === template.foodWeightG
            : portableToiletItemKind(created) === 'kit' &&
              portableToiletUnitUses(created) === template.toiletUsesPerUnit);
      const key = samePack && !shopping.has('stock:' + productId) ? 'stock:' + productId : shoppingKey;
      if (unreceived) shopping.set(key, { ...entry, key, count: unreceived });
      else if (count) {
        // Store and expiry describe the received batch only.
        const { store, expiry, ...plan } = meta;
        shopping.set(key, { ...plan, key, checked: false, count, price: nextPrice ?? entry.price });
      }
    }
    householdTools = { ...householdTools, shopping: [...shopping.values()] };
  }
  return {
    ...state,
    householdTools,
    preparedness,
    inventory,
    transactions: [transaction, ...state.transactions].slice(0, 500),
  };
}

// Start with explicit requests and product minimums. Project their replacement
// packages only in memory, then top up the remaining household gap once.
export function householdShopping(state, summary, projection, today) {
  if (state.ops?.scenario?.days > projection.targetDays) {
    projection = stockpileBudgetProjection(
      state.inventory,
      state.household,
      state.ops.scenario.days,
      0,
      today,
    );
  }
  const rows = shoppingCandidates(state, summary);
  const products = new Map(rows.map((row) => [row.key, row]));
  const pending = rows
    .filter(({ lot }) => lot && !lot.needsVerification && lot.verificationStatus !== 'needs-review')
    .map(({ lot, quantity }) => ({ ...lot, quantity, expiry: today }));
  const remaining = pending.length
    ? stockpileBudgetProjection(
        [...state.inventory, ...pending],
        state.household,
        projection.targetDays,
        0,
        today,
      )
    : projection;
  const lots = new Map(summary.rows.map((lot) => [lot.id, lot]));
  const unmatched = [];
  for (const resource of remaining.purchasePlan) {
    const { key, missing, recommendation } = resource;
    let parts = recommendation?.components || (recommendation ? [recommendation] : []);
    if (!parts.length) {
      // Unknown prices do not prevent counting packages. Never assume a
      // partial toilet component by itself is a complete kit.
      const amount = (r) =>
        key === 'water'
          ? isDrinkingCookingWater(r)
            ? r.volumeMl
            : 0
          : key === 'food'
            ? r.category === 'food'
              ? r.foodWeightG
              : 0
            : portableToiletItemKind(r) === 'kit'
              ? portableToiletUnitUses(r)
              : 0;
      const template = summary.rows.find((r) => !r.needsVerification && !r.isExpired && amount(r) > 0);
      if (template) parts = [{ itemId: template.id, quantity: Math.ceil(missing / amount(template)) }];
    }
    if (!parts.length) unmatched.push({ ...resource });
    for (const part of parts) {
      const lot = lots.get(part.itemId);
      if (!lot) continue;
      const product = 'stock:' + lot.productId;
      const row = products.get(product) || {
        key: product,
        lot,
        name: lot.name,
        unit: lot.unit,
        quantity: 0,
        reasons: [],
        requests: [],
      };
      row.lot = lot;
      row.quantity += part.quantity;
      row.reasons.push(projection.targetDays + '日目標の不足');
      products.set(product, row);
    }
  }
  if (state.ops?.scenario) {
    const scenario = { ...state.ops.scenario, profiles: state.ops.profiles };
    // Simulate unopened packages already proposed. A large package used at
    // breakfast cannot also cover dinner just because its weight is high.
    const planned = [...products.values()]
      .filter(({ lot }) => lot?.category === 'food' && !lot.needsVerification)
      .map(({ lot, quantity }) => ({ ...lot, usableQuantity: Math.ceil(quantity), expiry: '' }));
    const result = mealDrill(
      { ...summary, rows: [...summary.rows, ...planned] },
      state.household,
      today,
      scenario,
    );
    const gap = result.meals.reduce((sum, m) => sum + m.missing, 0);
    if (gap > 0) {
      const lot = summary.rows.find(
        (r) =>
          r.category === 'food' &&
          fits(r, scenario) &&
          r.foodWeightG > 0 &&
          !r.needsVerification &&
          !r.isExpired,
      );
      if (lot) {
        const key = 'stock:' + lot.productId;
        const row = products.get(key) || {
          key,
          lot,
          name: lot.name,
          unit: lot.unit,
          quantity: 0,
          reasons: [],
          requests: [],
        };
        row.quantity += result.meals.reduce((sum, m) => sum + Math.ceil(m.missing / lot.foodWeightG), 0);
        row.reasons.push('訓練条件で不足');
        products.set(key, row);
      } else {
        const other = unmatched.find((r) => r.key === 'food');
        if (other) {
          other.label = '食料（訓練条件を確認）';
          other.missing = Math.max(other.missing, gap);
        } else unmatched.push({ key: 'food', label: '訓練用の食料（調理条件を確認）', missing: gap });
      }
    }
  }
  for (const product of examples) {
    const key = 'plan:' + product.key;
    const entry = state.householdTools?.shopping?.find((row) => row.key === key);
    if (entry?.count)
      products.set(
        key,
        exampleRow(
          { ...product, price: entry.price ?? product.price },
          entry.count + (entry.nextCount || 0),
        ),
      );
  }
  return { rows: [...products.values()], unmatched };
}


// A receipt is a record of what was bought. A new stocktake, a different
// recommendation or a shorter target must never reduce it to today's gap.
export function receiptRows(rows, lots, shopping) {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const templates = new Map(lots.map((lot) => ['stock:' + lot.productId, lot]));
  for (const entry of shopping) {
    if (!entry.checked || !entry.count || !entry.key.startsWith('stock:')) continue;
    const row = byKey.get(entry.key);
    const lot = row?.lot || templates.get(entry.key);
    if (!lot) continue;
    byKey.set(entry.key, {
      ...(row || { key: entry.key, lot, name: lot.name, unit: lot.unit, quantity: 0, requests: [], reasons: [] }),
      waiting: entry.count,
    });
  }
  return [...byKey.values()];
}

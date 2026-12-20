import { inventorySummary, localDateKey, portableToiletUnitUses, portableToiletItemKind } from './domain.js';
import { shift } from './operations.js';

export function monthReport(state, month) {
  const stores = new Map(),
    waste = new Map(),
    used = new Map();
  let spent = 0,
    loss = 0,
    unknown = 0;
  for (const t of state.transactions) {
    if (t.voided || !localDateKey(t.at).startsWith(month)) continue;
    if (t.source === 'shopping') {
      spent += t.purchaseTotal || 0;
      if (!t.purchaseTotal) unknown++;
      if (t.quantityDelta > 0 && t.purchaseTotal > 0) {
        const k = t.name + '／' + t.unit + '・' + (t.store || '店名未登録');
        const prices = stores.get(k) || [];
        prices.push({ day: localDateKey(t.at), price: t.purchaseTotal / t.quantityDelta });
        stores.set(k, prices);
      }
    }
    if (['consume', 'rotate', 'discard'].includes(t.type)) {
      const discarded = t.type === 'discard',
        map = discarded ? waste : used;
      const k = t.name + '（' + t.unit + '）' + (discarded ? t.note || t.reason || '理由未登録' : '');
      map.set(k, (map.get(k) || 0) - t.quantityDelta);
      if (discarded) {
        loss += t.cost || 0;
        if (!t.cost) unknown++;
      }
    }
  }
  const history = state.householdTools.history.filter((r) => r.date.startsWith(month));
  const budget = Math.floor(state.preparedness.annualBudget / 12);
  return {
    spent,
    budget,
    left: budget - spent,
    used,
    loss,
    waste,
    unknown,
    stores,
    first: history[0],
    last: history.at(-1),
  };
}
export function withinBudget(rows, limit, price = (r) => r.lot?.price) {
  let left = Math.max(0, limit);
  const counts = new Map();
  for (const row of [...rows].sort(
    (a, b) => (a.lot?.tier || 4) - (b.lot?.tier || 4) || price(a) - price(b),
  )) {
    const p = price(row),
      n = p > 0 ? Math.min(Math.ceil(row.quantity), Math.floor(left / p)) : 0;
    counts.set(row.key, n);
    if (n) left -= p * n;
  }
  return counts;
}
export function alternatives(r, rows) {
  const a = r.lot;
  if (!a) return [];
  return [
    ...new Map(
      rows
        .filter((b) => {
          if (b.productId === a.productId || b.category !== a.category || b.needsVerification || b.isExpired)
            return false;
          if (a.category === 'water')
            return a.volumeMl > 0 && a.volumeMl === b.volumeMl && a.waterPurpose === b.waterPurpose;
          if (a.category === 'food')
            return (
              a.foodWeightG > 0 && a.foodWeightG === b.foodWeightG && a.foodPreparation === b.foodPreparation
            );
          if (portableToiletItemKind(a))
            return (
              portableToiletItemKind(a) === portableToiletItemKind(b) &&
              portableToiletUnitUses(a) === portableToiletUnitUses(b)
            );
          return a.name === b.name && a.unit === b.unit && a.packageSize && a.packageSize === b.packageSize;
        })
        .map((b) => [b.productId, b]),
    ).values(),
  ];
}
// Historical usage is an estimate. Consume the nearest dated usable lots first.
export function forecast(state, today) {
  const rates = new Map(),
    start = shift(today, -29),
    qty = new Map();
  for (const t of state.transactions) {
    const date = localDateKey(t.at);
    if (t.voided || !['rotate', 'consume'].includes(t.type) || date < start || date > today) continue;
    rates.set(t.productId, (rates.get(t.productId) || 0) - t.quantityDelta / 30);
  }
  const rows = inventorySummary(state.inventory, state.household, today)
    .rows.filter((r) => r.usableQuantity > 0)
    .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
  for (const r of rows)
    qty.set(r.productId, { name: r.name, n: (qty.get(r.productId)?.n || 0) + r.usableQuantity });
  const outs = [...qty]
    .filter(([id]) => rates.get(id) > 0)
    .map(([id, { name, n }]) => ({ name, date: shift(today, Math.ceil(n / rates.get(id))) }));
  const future = [30, 90, 180].map((days) => {
    const date = shift(today, days),
      left = rows.map((r) => ({ ...r, quantity: r.usableQuantity }));
    const byProduct = new Map();
    for (const r of left) {
      const id = r.productId,
        rate = rates.get(id) || 0;
      const before = byProduct.get(id) || 0;
      const elapsed = r.expiry
        ? Math.min(days, Math.max(0, 1 + Math.round((Date.parse(r.expiry) - Date.parse(today)) / 86400000)))
        : days;
      const used = Math.min(r.quantity, Math.max(0, rate * elapsed - before));
      byProduct.set(id, before + used);
      r.quantity -= used;
    }
    return { days, summary: inventorySummary(left, state.household, date) };
  });
  return { outs, future };
}
export function replacement(rows, today) {
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(today.slice(0, 7) + '-01T12:00:00');
    d.setMonth(d.getMonth() + i);
    return { month: localDateKey(d).slice(0, 7), cost: 0, unknown: 0, names: [] };
  });
  for (const r of rows) {
    if (!r.quantity || !r.expiry || r.expiry < today) continue;
    const m = months.find((m) => r.expiry.startsWith(m.month));
    if (m) {
      m.cost += r.quantity * r.price;
      m.names.push(r.name);
      if (!r.price) m.unknown++;
    }
  }
  return months;
}
export function seasonTasks(rows, today) {
  const i = Math.floor((Number(today.slice(5, 7)) % 12) / 3);
  const [title, types] = [
    ['冬・防寒用品と電池の残量', ['light', 'heat', 'comfort']],
    ['春・持出品の入れ替え', ['hygiene', 'food']],
    ['夏・水と食品の保管温度', ['water', 'food']],
    ['秋・照明と雨具の動作', ['light', 'comfort']],
  ][i];
  const names = rows
    .filter((r) => r.quantity && types.includes(r.category))
    .map((r) => r.name + '（' + (r.location || '場所未登録') + '）');
  return title + '　' + (names.slice(0, 5).join('、') || '該当する備蓄の登録を確認');
}

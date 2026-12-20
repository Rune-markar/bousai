import { autoPackInventory, packingVolumeForItem, PACKING_EFFICIENCY, bagSettings } from './packing.js';
import { loadoutStatus, getLoadout } from './loadouts.js';
import { examples } from './planProducts.js';

export const practiceGear = [
  { ...examples[0], name: '飲料水 500ml', volumeMl: 500 },
  { ...examples[1], foodPreparation: 'ready' },
  { ...examples[2] },
  { name: '小型ライト', category: 'light', unit: '個' },
  { name: '防寒シート', category: 'comfort', unit: '枚' },
].map((p, i) => ({
  ...p,
  id: 'practice' + i,
  quantity: [6, 4, 1, 1, 1][i],
  grams: [525, 170, 400, 125, 75][i],
}));
export function newBag(state, member) {
  return {
    member,
    name: '家族' + member,
    capacity: bagSettings(state, 'bag-primary').capacityL,
    maxKg: 0,
    empty: 0,
    items: [],
  };
}
export function bagStock(state, summary, member) {
  const reserved = new Map();
  for (const b of state.plans.bags)
    if (b.member !== member && b.member <= state.household)
      for (const i of b.items) reserved.set(i.id, (reserved.get(i.id) || 0) + i.count);
  return summary.rows
    .filter(
      (r) =>
        r.usableQuantity >= 1 &&
        !r.needsVerification &&
        !r.isExpired &&
        !state.ops.profiles.some((p) => p.productId === r.productId),
    )
    .map((r) => ({
      ...r,
      quantity: Math.max(0, Math.floor(r.usableQuantity) - (reserved.get(r.id) || 0)),
      reserved: reserved.get(r.id) || 0,
    }));
}
export function bagResult(bag, stock) {
  const lots = new Map(stock.map((r) => [r.id, r]));
  let used = 0,
    weight = bag.empty,
    missingWeight = !bag.empty;
  const items = bag.items
    .filter((i) => i.count)
    .map((i) => {
      const r = lots.get(i.id);
      const ml = r ? packingVolumeForItem(r).ml * i.count : 0;
      used += ml;
      weight += i.grams * i.count;
      missingWeight ||= !i.grams;
      return { ...i, ml, conflict: !r || r.quantity < i.count || r.name !== i.name };
    });
  const capacity = Math.floor(bag.capacity * 1000 * PACKING_EFFICIENCY);
  return {
    items,
    capacity,
    used,
    weight,
    missingWeight,
    canSave:
      items.length <= 200 &&
      capacity > 0 &&
      used <= capacity &&
      !items.some((i) => i.conflict) &&
      (!bag.maxKg || weight <= bag.maxKg * 1000),
  };
}
export function suggestBag(stock, bag, today) {
  const items = autoPackInventory(stock, 'bag-primary', bag.capacity, 1, { today }).items;
  let left = bag.maxKg ? Math.max(0, bag.maxKg * 1000 - bag.empty) : Infinity;
  const chosen = [],
    skipped = [];
  for (const r of items) {
    const grams =
      bag.items.find((i) => i.id === r.id)?.grams || stock.find((i) => i.id === r.id)?.grams || 0;
    const count =
      bag.maxKg && !grams ? 0 : grams ? Math.min(r.quantity, Math.floor(left / grams)) : r.quantity;
    if (count) chosen.push({ id: r.id, name: r.name, count, grams });
    if (count < r.quantity)
      skipped.push(r.name + ' ×' + (r.quantity - count) + (grams ? '（重量制限）' : '（未計量）'));
    left -= count * grams;
  }
  return { chosen, skipped };
}
export function autoBag(stock, bag, today) {
  return suggestBag(stock, bag, today).chosen;
}
export function pendingEssentials(state) {
  const { packed, exempt } = loadoutStatus(state, 'bag-primary');
  return getLoadout('bag-primary').items.filter(
    (i) => i.required && !packed.has(i.id) && !exempt.has(i.id),
  );
}

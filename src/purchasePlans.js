import { replacement } from './insights.js';
import {
  inventorySummary,
  stockpileBudgetProjection,
  FOOD_GRAMS_PER_PERSON_DAY,
  WATER_ML_PER_PERSON_DAY,
  TOILET_USES_PER_PERSON_DAY,
  isDrinkingCookingWater,
  portableToiletItemKind,
  portableToiletUnitUses,
} from './domain.js';
import { householdShopping } from './shopping.js';
import { packingVolumeForItem } from './packing.js';
import { examples, exampleRow } from './planProducts.js';

export function offersFor(state, summary, today) {
  const { annualBudget, targetDays } = state.preparedness;
  const projection = stockpileBudgetProjection(
    state.inventory,
    state.household,
    targetDays,
    annualBudget,
    today,
  );
  const { rows, unmatched } = householdShopping(state, summary, projection, today);
  const saved = new Map(state.householdTools.shopping.map((r) => [r.key, r]));
  for (const product of examples) {
    const gap = unmatched.find((r) => r.key === product.key);
    if (!gap) continue;
    const row = exampleRow(
      product,
      Math.ceil(gap.missing / (product.volumeMl || product.foodWeightG || product.toiletUsesPerUnit)),
    );
    const prior = rows.find((r) => r.key === row.key);
    if (!prior) rows.push(row);
    else prior.quantity = Math.max(prior.quantity, row.quantity);
  }
  return rows.map((r) => ({
    ...r,
    max: Math.min(10000, Math.ceil(r.quantity)),
    price: saved.get(r.key)?.price ?? r.lot?.price ?? 0,
    ml: r.lot ? packingVolumeForItem(r.lot).ml : 0,
    checked: !!saved.get(r.key)?.checked,
  }));
}
export function pricePlan(state, offers, draft, today) {
  const lookup = new Map(offers.map((r) => [r.key, r]));
  let total = 0,
    volume = 0,
    unknown = false,
    noSize = false,
    stale = false;
  const extra = [];
  for (const l of draft.lines) {
    if (!l.count) continue;
    const r = lookup.get(l.key);
    if (!r || l.count > r.max || r.checked) {
      stale = true;
      continue;
    }
    total += l.price * l.count;
    volume += r.ml * l.count;
    unknown ||= !l.price;
    noSize ||= !r.ml;
    if (r.lot && !r.lot.needsVerification)
      extra.push({ ...r.lot, id: 'estimate-' + r.key, quantity: l.count, expiry: today, target: 0 });
  }
  const after = inventorySummary([...state.inventory, ...extra], state.household, today);
  const problems = [];
  if (draft.lines.filter((l) => l.count).length > 500) problems.push('1案につき500品まで選択できます。');
  if (stale) problems.push('在庫または購入状況が変わりました。現在の候補で再調整してください。');
  if (unknown) problems.push('単価を入力してください。');
  if (total > draft.limit)
    problems.push('予算を' + (total - draft.limit).toLocaleString() + '円超えています。');
  if (draft.space && noSize) problems.push('容量不明の商品があります。');
  if (draft.space && volume > draft.space * 1000) problems.push('収納の空きを超えています。');
  return { total, volume, after, problems, noSize, stale };
}

// Add one pack to the least supplied category in each round, without
// exceeding the requested quantities. Stop when every remaining pack is too expensive.
export function propose(offers, limit, space, summary, people) {
  let ml = space ? space * 1000 : Infinity;
  const lines = [];
  const days = { water: summary.waterDays, food: summary.foodDays, hygiene: summary.toiletDays };
  const queues = new Map();
  for (const r of offers) {
    if (r.checked || !(r.price > 0) || (space && !r.ml) || r.lot?.needsVerification) continue;
    const p = r.lot;
    const amount = !p
      ? 0
      : isDrinkingCookingWater(p)
        ? p.volumeMl / WATER_ML_PER_PERSON_DAY
        : p.category === 'food'
          ? p.foodWeightG / FOOD_GRAMS_PER_PERSON_DAY
          : portableToiletItemKind(p) === 'kit'
            ? portableToiletUnitUses(p) / TOILET_USES_PER_PERSON_DAY
            : 0;
    const category = amount ? p.category : 'other';
    if (!queues.has(category)) queues.set(category, []);
    queues.get(category).push({ ...r, count: 0, days: amount / people || 0 });
  }
  for (const q of queues.values())
    q.sort((a, b) => b.days / b.price - a.days / a.price || a.price - b.price);
  for (let step = 0; step < 10000; step++) {
    let best,
      rank = Infinity;
    for (const [category, q] of queues) {
      while (q.length && (q[0].price > limit || q[0].ml > ml || q[0].count >= q[0].max)) q.shift();
      const score = days[category] ?? Number.MAX_VALUE;
      if (q.length && score < rank) {
        best = q[0];
        rank = score;
      }
    }
    if (!best) break;
    if (!best.count) {
      if (lines.length >= 500) break;
      lines.push(best);
    }
    best.count++;
    limit -= best.price;
    ml -= best.ml;
    if (best.days) days[best.lot.category] += best.days;
  }
  return lines.map(({ key, count, price }) => ({ key, count, price }));
}
export function commitShopping(state, offers, draft, today) {
  if (!draft.lines.some((l) => l.count) || pricePlan(state, offers, draft, today).problems.length)
    return state;
  const entries = new Map(state.householdTools.shopping.map((s) => [s.key, s]));
  const chosen = new Map(draft.lines.map((l) => [l.key, l]));
  for (const r of offers) {
    if (entries.get(r.key)?.checked) continue;
    const line = chosen.get(r.key);
    if (r.example && !line?.count) {
      entries.delete(r.key);
      continue;
    }
    entries.set(r.key, {
      ...entries.get(r.key),
      key: r.key,
      date: today,
      count: line?.count || 0,
      ...(line?.count ? { price: line.price } : {}),
    });
  }
  return { ...state, householdTools: { ...state.householdTools, shopping: [...entries.values()] } };
}

// Reserve the cost of replacing expiring stock before allocating new packages.
// The first month's budget is the remainder, subsequent months use the full limit.
export function yearPlan(summary, today, offers, draft, monthly) {
  const selected = new Map(draft.lines.map((l) => [l.key, l]));
  const pending = offers
    .filter((r) => !r.checked && selected.get(r.key)?.count)
    .map((r) => ({ ...selected.get(r.key), name: r.name, unit: r.unit }));
  const months = replacement(summary.rows, today).map((m, index) => {
    const available = index ? monthly : draft.limit;
    let left = Math.max(0, available - m.cost);
    const purchases = [];
    for (const r of pending) {
      if (!r.price || !r.count) continue;
      const count = Math.min(r.count, Math.floor(left / r.price));
      if (count) {
        purchases.push({ ...r, count });
        r.count -= count;
        left -= count * r.price;
      }
    }
    return {
      ...m,
      purchases,
      available,
      planned: purchases.reduce((sum, r) => sum + r.count * r.price, 0),
    };
  });
  return { months, remaining: pending.filter((r) => r.count) };
}
export function purchaseEvents(months, today) {
  return months.flatMap((m) => {
    const date = m.month === today.slice(0, 7) ? today : m.month + '-01';
    const items = [...m.purchases.map((r) => r.name + ' ×' + r.count + r.unit)];
    if (m.names.length) items.push('期限の確認・更新');
    return items.length
      ? [
          {
            date,
            name: ('購入計画 ' + (m.cost + m.planned).toLocaleString() + '円 ' + items.join('、')).slice(
              0,
              160,
            ),
            kind: '購入',
            owner: '',
            done: false,
          },
        ]
      : [];
  });
}

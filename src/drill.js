import { mealDrill } from './householdTools.js';
import {
  WATER_ML_PER_PERSON_DAY,
  TOILET_USES_PER_PERSON_DAY,
  inventorySummary,
  portableToiletItemKind,
  portableToiletUnitUses,
  isDrinkingCookingWater,
} from './domain.js';
import { drillKey, fits, shift } from './operations.js';
import { simulateRun } from './powerRun.js';
import { normalizeRun } from './planState.js';
import { examples } from './planProducts.js';

export const scenarios = [
  ['地震', true, true, true, '家具や避難経路を点検'],
  ['台風', true, false, false, '避難先と連絡方法を確認'],
  ['長期停電', true, false, true, '充電手段を確認'],
  ['断水', false, true, false, '給水容器と保管場所を確認'],
  ['夏の停電', true, false, false, '暑さ対策の準備を点検'],
  ['冬の停電', true, false, true, '防寒用品を点検'],
  ['物流停止', false, false, false, '買い足しの時期を確認'],
  ['避難所生活', true, true, false, '家族別の持出品を点検'],
  ['複合災害', true, true, true, '家族との連絡手段を再確認'],
];
export function drillSetup(index, days, model = false) {
  const [, powerOff, waterOff, gasOff] = scenarios[index];
  return { index, days, model, powerOff, waterOff, gasOff, step: 0, choices: [] };
}
export function drillSummary(state, summary, d, today) {
  if (!d.model) return summary;
  return inventorySummary(
    [
      ...examples.map((r, i) => ({
        ...r,
        id: r.key,
        productId: r.key,
        quantity: [5, 9, 2][i],
        foodPreparation: 'ready',
        expiry: shift(today, 30),
        target: 0,
      })),
      {
        id: 'f2',
        productId: 'f2',
        category: 'food',
        name: '保存パン',
        quantity: 5,
        unit: '袋',
        foodWeightG: 250,
        foodPreparation: 'ready',
        expiry: shift(today, 1),
        target: 0,
      },
    ],
    state.household,
    today,
  );
}
export function runDrill(state, summary, today, d) {
  const { household: n } = state,
    stock = drillSummary(state, summary, d, today);
  const profiles = d.model ? [] : state.ops.profiles;
  const settings = { ...d, profiles };
  const menu = mealDrill(stock, n, today, settings);
  const config = state.plans.run || normalizeRun({ plan: state.powerPlan });
  const run = simulateRun({ ...config, plan: { ...config.plan, autonomyDays: d.days } }, d.choices);
  const days = Array.from({ length: d.days }, (_, i) => {
    const meals = menu.meals.slice(i * 3, i * 3 + 3);
    return {
      meals,
      missing: meals.reduce((s, m) => s + m.missing, 0),
      water: stock.waterMl - WATER_ML_PER_PERSON_DAY * n * (i + 1),
      toilet: stock.toiletUnits - TOILET_USES_PER_PERSON_DAY * n * (i + 1),
      power: d.powerOff ? run.days[i] : null,
    };
  });
  const totals = {
    food: days.reduce((s, r) => s + r.missing, 0),
    water: menu.waterGap,
    toilet: menu.toiletGap,
    energy: Math.ceil(days.reduce((s, r) => s + (r.power?.gap || 0), 0)),
  };
  const key = JSON.stringify([
    d.index,
    d.model,
    d.powerOff ? config : null,
    drillKey(d, n, profiles),
    d.choices.map((c) => [!!c.small, !!c.economy]),
  ]);
  return { days, totals, key, run, settings };
}
// Allocate only unplanned units. The shopping view retains the existing lines.
export function topUps(offers, state, settings, totals) {
  const need = { ...totals },
    result = [];
  const saved = new Map(state.householdTools.shopping.map((s) => [s.key, s]));
  const candidates = [];
  for (const r of offers) {
    const p = r.lot;
    if (!p || p.needsVerification) continue;
    const [key, unit] = isDrinkingCookingWater(p)
      ? ['water', p.volumeMl]
      : p.category === 'food' && (r.example || fits(p, settings))
        ? ['food', p.foodWeightG]
        : portableToiletItemKind(p) === 'kit'
          ? ['toilet', portableToiletUnitUses(p)]
          : [];
    if (!unit || !need[key]) continue;
    const entry = saved.get(r.key);
    const prior = Math.min(r.max, entry?.checked ? entry.nextCount || 0 : entry?.count || 0);
    need[key] = Math.max(0, need[key] - unit * (prior + (r.waiting || 0)));
    candidates.push({ r, key, unit, prior });
  }
  // Deduct existing orders for all products before suggesting a competing pack.
  for (const { r, key, unit, prior } of candidates) {
    const count = Math.min(r.max, prior + Math.ceil(need[key] / unit));
    need[key] = Math.max(0, need[key] - unit * (count - prior));
    if (count > prior)
      result.push({
        key: r.key,
        prior,
        count,
        price: r.price,
        name: r.name,
        unit: r.unit,
        example: r.example,
      });
  }
  return { result, need };
}

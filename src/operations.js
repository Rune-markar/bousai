import { isValidLocalDate, localDateKey, FOOD_GRAMS_PER_PERSON_DAY } from './domain.js';

const text = (v) => (typeof v === 'string' ? v.slice(0, 160) : '');
const date = (v) => (isValidLocalDate(text(v)) ? v : '');
const number = (v) =>
  ['number', 'string'].includes(typeof v) && Number.isFinite(+v) ? Math.max(0, Math.min(+v, 1e9)) : 0;
const list = (v, n = 200) =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, n) : [];
export const conditions = (v = {}) => ({
  days: Math.max(1, Math.min(7, Math.floor(number(v.days)))),
  powerOff: !!v.powerOff,
  waterOff: !!v.waterOff,
  gasOff: !!v.gasOff,
});
export function normalizeOperations(o = {}) {
  return {
    drafts: list(o?.drafts, 5000).map((d) => ({
      id: text(d.id),
      location: text(d.location),
      productId: text(d.productId),
      previous: number(d.previous),
      value: text(d.value),
    })),
    scenario: o?.scenario ? conditions(o.scenario) : null,
    drills: list(o?.drills, 50).map((d) => ({
      ...conditions(d),
      date: date(d.date),
      ...(typeof d.comparison === 'string' && d.comparison.length <= 50000
        ? { comparison: d.comparison }
        : {}),
      gap: number(d.gap),
      water: number(d.water),
      toilet: number(d.toilet),
      issue: text(d.issue),
      resolved: !!d.resolved,
    })),
    packs: list(o?.packs).map((p) => ({ name: text(p.name), place: text(p.place), done: !!p.done })),
    profiles: list(o?.profiles).map((p) => ({
      name: text(p.name),
      condition: text(p.condition),
      productId: text(p.productId),
    })),
    pets: list(o?.pets).map((p) => ({
      name: text(p.name),
      kind: text(p.kind),
      unit: text(p.unit),
      stock: number(p.stock),
      daily: number(p.daily),
    })),
    devices: list(o?.devices).map((p) => ({
      name: text(p.name),
      watts: number(p.watts),
      hours: number(p.hours),
    })),
    energy: number(o?.energy),
    events: list(o?.events)
      .map((p) => ({
        name: text(p.name),
        date: date(p.date),
        kind: text(p.kind),
        ...(p.taskId ? { taskId: text(p.taskId) } : {}),
        ...(p.purchase && Array.isArray(p.purchase.lines)
          ? {
              purchase: {
                cost: number(p.purchase.cost),
                renewals: Array.isArray(p.purchase.renewals)
                  ? p.purchase.renewals.slice(0, 5000).map(text)
                  : [],
                lines: list(p.purchase.lines, 500).map((r) => ({
                  name: text(r.name),
                  count: number(r.count),
                  unit: text(r.unit),
                  price: number(r.price),
                })),
              },
            }
          : {}),
        owner: text(p.owner),
        done: !!p.done,
      }))
      .filter((p) => p.date),
  };
}
export function updateOps(setState, patch) {
  setState((s) => ({ ...s, ops: { ...s.ops, ...patch } }));
}
export function fits(r, { powerOff, waterOff, gasOff, profiles = [] }) {
  if (profiles.some((p) => p.productId === r.productId)) return false;
  if (waterOff && r.cookWater) return false;
  if (powerOff && r.cookWh) return false;
  if (gasOff && r.cookFuel) return false;
  return (
    r.foodPreparation === 'ready' ||
    (r.foodPreparation === 'heat' && !powerOff && !gasOff) ||
    (r.foodPreparation === 'water' && !waterOff)
  );
}
export function availableDays(summary, people, scenario) {
  return (
    summary.rows.reduce(
      (g, r) =>
        g +
        (r.category === 'food' && fits(r, scenario)
          ? Math.floor(r.usableQuantity || 0) * r.foodWeightG
          : 0),
      0,
    ) /
    (people * FOOD_GRAMS_PER_PERSON_DAY)
  );
}
export function shift(day, n) {
  const d = new Date(day + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return localDateKey(d);
}
export function parseExpiry(str) {
  const m = str
    .normalize('NFKC')
    .match(/(?:^|[^0-9])((?:20)?\d{2})\s*[年.\/-]\s*(\d{1,2})\s*[月.\/-]\s*(\d{1,2})(?!\d)/);
  return m ? date([m[1].padStart(4, '20'), m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-')) : '';
}
export function parseReceipt(raw) {
  return raw
    .normalize('NFKC')
    .split(/\r?\n/)
    .flatMap((line) => {
      const m = line
        .trim()
        .replace(/([一-龠ぁ-んァ-ンー々])\s+(?=[一-龠ぁ-んァ-ンー々])/g, '$1')
        .replace(/(\d)\s+(?=\d\s*円?$)/g, '$1')
        .match(/^(.+?)\s+(?:(\d+)\s*[個本点×x*]\s*)?[¥￥]?([\d,]+)\s*円?\s*[*軽]?$/);
      if (!m || /小?合?計|総額|消費税|対象|預[りか]|釣|値引/.test(m[1])) return [];
      const quantity = Number(m[2] || 1),
        total = Number(m[3].replaceAll(',', ''));
      return Number.isSafeInteger(quantity) && Number.isSafeInteger(total) && quantity > 0 && total > 0
        ? [{ name: m[1], quantity, total }]
        : [];
    })
    .slice(0, 100);
}

export function drillKey(scenario, people, profiles = []) {
  return JSON.stringify([
    people,
    scenario.days,
    scenario.powerOff,
    scenario.waterOff,
    scenario.gasOff,
    [...new Set(profiles.map((r) => r.productId).filter(Boolean))].sort(),
  ]);
}

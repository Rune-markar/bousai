import { isValidLocalDate } from './domain.js';
import { normalizePowerPlan } from './power.js';

const list = (value) => (Array.isArray(value) ? value.filter((x) => x && typeof x === 'object') : []);
const label = (v, n = 120) => (typeof v === 'string' ? v.slice(0, n) : '');
const date = (v) => (typeof v === 'string' && isValidLocalDate(v) ? v : '');
const num = (v, max, fallback = 0) => (Number.isFinite(v) && v >= 0 ? Math.min(v, max) : fallback);
const unique = (values, key, max) => [...new Map(values.map((v) => [v[key], v])).values()].slice(0, max);
export const skies = { sun: '晴れ', cloud: '曇り', rain: '雨', off: '発電なし' };
export function normalizeRun(input = {}) {
  const v = input || {};
  return {
    capacity: num(v.capacity, 1000000, 1000),
    charge: num(v.charge, 100, 100),
    solar: num(v.solar, 100000),
    output: num(v.output, 100000),
    surge: num(v.surge, 100000),
    weather: Array.from({ length: 7 }, (_, i) =>
      typeof v.weather?.[i] === 'string' && Object.hasOwn(skies, v.weather[i]) ? v.weather[i] : 'sun',
    ),
    plan: normalizePowerPlan(v.plan || {}),
  };
}
export function normalizePlans(raw) {
  const v = raw || {};
  return {
    budgets: unique(
      list(v.budgets)
        .filter((b) => ['A', 'B', 'C'].includes(b.slot))
        .map((b) => ({
          slot: b.slot,
          date: date(b.date),
          limit: num(b.limit, 1e9),
          space: num(b.space, 1e5),
          lines: unique(
            list(b.lines)
              .map((l) => ({
                key: label(l.key, 512),
                count: Math.floor(num(l.count, 10000)),
                price: num(l.price, 1e8),
              }))
              .filter((l) => l.key && l.count),
            'key',
            500,
          ),
        })),
      'slot',
      3,
    ),
    bags: unique(
      list(v.bags)
        .filter((b) => Number.isInteger(b.member) && b.member >= 1 && b.member <= 12)
        .map((b) => ({
          member: b.member,
          name: label(b.name, 30),
          capacity: num(b.capacity, 100),
          maxKg: num(b.maxKg, 100),
          empty: num(b.empty, 20000),
          items: unique(
            list(b.items)
              .map((i) => ({
                id: label(i.id, 256),
                name: label(i.name),
                count: Math.floor(num(i.count, 1000)),
                grams: num(i.grams, 1e5),
              }))
              .filter((i) => i.id && i.count),
            'id',
            200,
          ),
        })),
      'member',
      12,
    ),
    run: v.run ? normalizeRun(v.run) : null,
    rooms: unique(
      list(v.rooms).map((r) => ({ id: label(r.id), name: label(r.name, 30), place: label(r.place, 200) })),
      'id',
      8,
    ),
    focus: label(v.focus),
    later: unique(
      list(v.later)
        .map((t) => ({ id: label(t.id), until: date(t.until) }))
        .filter((t) => t.id && t.until),
      'id',
      50,
    ),
    reviews: unique(
      list(v.reviews)
        .map((t) => ({ id: label(t.id), date: date(t.date) }))
        .filter((t) => t.id && t.date),
      'id',
      50,
    ),
  };
}
export const replaceBy = (rows, key, value) => [...rows.filter((r) => r[key] !== value[key]), value];
export function savePlans(setState, modify) {
  setState((s) => ({ ...s, plans: normalizePlans({ ...s.plans, ...modify(s.plans) }) }));
}

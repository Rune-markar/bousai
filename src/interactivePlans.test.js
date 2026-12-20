import { expect, it } from 'vitest';
import { createDefaultState, normalizeInventoryItem, parseStateData, SCHEMA_VERSION } from './state.js';
import { inventorySummary, stockpileBudgetProjection } from './domain.js';
import { householdShopping, receiveLot } from './shopping.js';
import {
  offersFor,
  pricePlan,
  propose,
  commitShopping,
  yearPlan,
  purchaseEvents,
} from './purchasePlans.js';
import { newBag, bagStock, bagResult, practiceGear, autoBag } from './bagPlans.js';
import { simulateRun } from './powerRun.js';
import { normalizePlans } from './planState.js';
import { missions, paths, schedule, defer } from './missions.js';
import { ALL_PREPAREDNESS_TASKS } from './preparedness.js';
const today = '2026-12-20';
const read = (state) => parseStateData(JSON.stringify(state));
const summary = (state) => inventorySummary(state.inventory, state.household, today);
const water = () =>
  normalizeInventoryItem(
    {
      id: 'w1',
      name: '飲料水',
      category: 'water',
      unit: '本',
      volumeMl: 500,
      waterPurpose: 'drinking-cooking',
      price: 100,
      expiry: '2027-02-05',
      quantity: 5,
      target: 8,
    },
    0,
  );
const fresh = () => {
  const state = createDefaultState(),
    s = summary(state),
    offers = offersFor(state, s, today);
  return {
    state,
    s,
    offers,
    draft: { limit: 5000, space: 0, lines: propose(offers, 5000, 0, s, state.household) },
  };
};

it('upgrades version 20 without inserting any sample stock', () => {
  const s = createDefaultState();
  s.schemaVersion = 20;
  delete s.plans;
  s.inventory = [water()];
  const restored = read(s);
  expect(restored.schemaVersion).toBe(SCHEMA_VERSION);
  expect(restored.inventory.map((r) => r.quantity)).toEqual([5]);
  expect(restored.plans).toEqual(normalizePlans());
  expect(read(restored)).toEqual(restored);
});
it('rejects duplicate plan rows and clamps malformed backup data', () => {
  const restored = normalizePlans({
    budgets: [
      null,
      {
        slot: 'A',
        lines: [{ key: 'a', count: 99 }, { key: 'a', count: 7 }, { key: 'b', count: -1 }, null],
      },
    ],
    run: { charge: 900, weather: ['__proto__'] },
    bags: [{ member: 13 }, null],
  });
  expect(restored.budgets[0].lines).toEqual([{ key: 'a', count: 7, price: 0 }]);
  expect(restored.bags).toHaveLength(0);
  expect(restored.run.charge).toBe(100);
  expect(restored.run.weather[0]).toBe('sun');
});
it('calculates a balanced proposal with no changes to stock, transactions or progress', () => {
  const { state, offers, draft } = fresh();
  const before = structuredClone(state);
  const result = pricePlan(state, offers, draft, today);
  expect(result.problems).toEqual([]);
  expect(result.total).toBeLessThanOrEqual(5000);
  expect(Math.min(result.after.waterDays, result.after.foodDays, result.after.toiletDays)).toBeGreaterThan(
    1,
  );
  expect(state).toEqual(before);
});
it('respects space and budget caps and never buys zero-priced offers', () => {
  const { state, s, offers, draft } = fresh();
  const lines = propose(offers, 800, 1, s, state.household);
  expect(lines.length).toBeGreaterThan(0);
  expect(pricePlan(state, offers, { ...draft, lines }, today).volume).toBeLessThanOrEqual(1000);
  expect(
    propose(
      offers.map((r) => ({ ...r, price: 0 })),
      5000,
      0,
      s,
      2,
    ),
  ).toEqual([]);
  expect(commitShopping(state, offers, { ...draft, limit: 10 }, today)).toBe(state);
  expect(commitShopping(state, offers, { ...draft, space: 1 }, today)).toBe(state);
  expect(commitShopping(state, [], draft, today)).toBe(state);
});
it('persists placeholders only in the shopping list and removes the requested amount on receipt', () => {
  const { state, s, offers, draft } = fresh();
  const next = read(commitShopping(state, offers, draft, today));
  expect(next.inventory).toEqual([]);
  const { rows } = householdShopping(next, s, stockpileBudgetProjection([], 2, 7, 0, today), today);
  const r = rows.find((r) => r.lot?.category === 'water');
  expect(r.quantity).toBeGreaterThan(0);
  const purchased = receiveLot(
    next,
    { ...r.lot, quantity: r.quantity, expiry: '2027-10-01' },
    { sourceLot: r.lot, shoppingKey: r.key, purchased: true, today },
  );
  expect(purchased.householdTools.shopping.some((x) => x.key === r.key)).toBe(false);
  expect(purchased.inventory[0].quantity).toBe(r.quantity);
  expect(purchased.transactions[0].purchaseTotal).toBe(r.quantity * r.lot.price);
});
it('reserves existing checked purchases, assignments and expiry data', () => {
  const { state, offers, draft } = fresh();
  const checked = {
    key: offers[0].key,
    count: 1,
    checked: true,
    expiry: '2028-05-12',
    owner: 'A',
    date: today,
  };
  state.householdTools.shopping = [checked];
  const next = commitShopping(
    state,
    offers.map((r, i) => ({ ...r, checked: i === 0 })),
    { ...draft, lines: draft.lines.filter((l) => l.key !== checked.key) },
    today,
  );
  expect(next.householdTools.shopping).toContainEqual(checked);
});
it('plans package purchases across the year, accounting for replacement costs first', () => {
  const { s, offers } = fresh();
  const row = offers.find((r) => r.lot.category === 'water');
  const draft = { limit: 0, lines: [{ key: row.key, price: 100, count: 10 }] };
  const { months, remaining } = yearPlan({ ...s, rows: [water()] }, today, offers, draft, 100);
  expect(months).toHaveLength(12);
  expect(months[2]).toMatchObject({ month: '2027-02', cost: 500, planned: 0 });
  expect(remaining).toEqual([]);
  expect(purchaseEvents(months, today)[0].date).toBe('2027-01-01');
});
it('subtracts allocations from each family member and flags stock loss on reload', () => {
  const state = createDefaultState();
  state.inventory = [water()];
  const bag = { ...newBag(state, 1), items: [{ id: 'w1', name: '飲料水', count: 4, grams: 530 }] };
  state.plans.bags = [bag];
  expect(bagStock(state, summary(state), 2)[0].quantity).toBe(1);
  expect(bagResult(bag, bagStock(state, summary(state), 1)).canSave).toBe(true);
  state.inventory[0].quantity = 2;
  const restored = read(state);
  expect(bagResult(restored.plans.bags[0], bagStock(restored, summary(restored), 1)).canSave).toBe(false);
  expect(bagStock(state, summary(state), 2)[0].quantity).toBe(0);
});
it('excludes expired, unverified and family-excluded lots', () => {
  const state = createDefaultState();
  state.inventory = [
    { ...water(), expiry: '2026-01-01' },
    { ...water(), id: '2', expiry: '' },
    { ...water(), id: '3', productId: 'excluded' },
  ];
  state.ops.profiles = [{ productId: 'excluded' }];
  expect(bagStock(state, summary(state), 1)).toEqual([]);
});
it('requires known weights for a definite total and flags both bag constraints', () => {
  const bag = { ...newBag(createDefaultState(), 1), capacity: 5, empty: 350, maxKg: 3 };
  bag.items = autoBag(practiceGear, bag, today);
  expect(bagResult(bag, practiceGear)).toMatchObject({ canSave: true, missingWeight: false });
  expect(bagResult({ ...bag, maxKg: 1 }, practiceGear).canSave).toBe(false);
  expect(bagResult({ ...bag, capacity: 1 }, practiceGear).canSave).toBe(false);
  expect(bagResult({ ...bag, empty: 0 }, practiceGear).missingWeight).toBe(true);
});
it('preserves the energy reserve, accounts for weather and caps charge', () => {
  const low = simulateRun({ capacity: 1000, solar: 0 });
  expect(low.days[0].gap).toBe(0);
  expect(low.days[1].gap).toBeGreaterThan(0);
  expect(low.days.at(-1).end).toBeCloseTo(low.reserve);
  const sun = simulateRun({ capacity: 1000, solar: 1000, weather: ['off', 'sun', 'rain'] });
  expect(sun.days[1].end).toBe(sun.ceiling);
  expect(sun.days[2].supply).toBeCloseTo(sun.days[1].supply / 10);
  expect(sun.days[0].end).toBeLessThan(sun.ceiling);
});
it('warns independently about output and unknown startup demand', () => {
  const run = simulateRun({ output: 5, surge: 2000, solar: 10000 });
  expect(run.errors.join(' ')).toContain('定格出力');
  expect(run.errors.join(' ')).toContain('起動電力');
  expect(run.days.every((d) => !d.gap)).toBe(true);
});
it('covers every roadmap task exactly once and honors focus, deferral and reappearance', () => {
  const state = createDefaultState();
  expect(paths.flatMap((p) => p[2]).sort()).toEqual(ALL_PREPAREDNESS_TASKS.map((t) => t.id).sort());
  const get = (day) => missions(state, summary(state), day).picks;
  state.plans.focus = 'escape';
  expect(get(today)[0].id).toBe('hazard-map');
  state.plans.later = defer(state.plans, 'hazard-map', today);
  expect(get('2026-12-26')[0].id).not.toBe('hazard-map');
  expect(get('2026-12-27')[0].id).toBe('hazard-map');
});
it('does not award XP for scheduling and prevents duplicate events', () => {
  const state = createDefaultState(),
    s = summary(state),
    m = missions(state, s, today);
  const next = schedule(state, m.picks[0], today, '担当者');
  expect(next.ops.events).toHaveLength(1);
  expect(schedule(next, m.picks[0], today, '')).toBe(next);
  expect(missions(next, s, today).progress.xp).toBe(m.progress.xp);
});

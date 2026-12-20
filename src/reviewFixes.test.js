import { expect, it } from 'vitest';
import { createDefaultState, parseStateData, normalizeInventoryItem } from './state.js';
import { inventorySummary } from './domain.js';
import { offersFor, commitShopping, yearPlan, purchaseEvents } from './purchasePlans.js';
import { receiveLot } from './shopping.js';
import { monthlyPurchases } from './householdTools.js';
import { simulateRun } from './powerRun.js';
import { drillKey } from './operations.js';
import { autoBag, bagResult, practiceGear, suggestBag } from './bagPlans.js';
import { schedule } from './missions.js';
import { runDrill, drillSetup, topUps } from './drill.js';
import { yearOverview, projection } from './annual.js';
import { roomLayout, previewMove } from './roomLayout.js';
import { moveStock } from './stockOperations.js';

const today = '2026-12-20';
const read = (s) => parseStateData(JSON.stringify(s));
const summary = (s) => inventorySummary(s.inventory, s.household, today);
const offers = (s) => offersFor(s, summary(s), today);
const water = (s) => offers(s).find((r) => r.lot?.category === 'water');
function buy(s, count) {
  const item = water(s);
  return commitShopping(
    s,
    offers(s),
    { limit: 10000, space: 0, lines: [{ key: item.key, count, price: 150 }] },
    today,
  );
}
function receive(s, quantity) {
  const { lot, key } = water(s);
  return receiveLot(
    s,
    { ...lot, quantity, expiry: '2028-01-01' },
    { sourceLot: lot, shoppingKey: key, today, purchased: true },
  );
}
it('switches a partially received example to the actual product without a second water row', () => {
  const s = read(receive(buy(createDefaultState(), 5), 2));
  expect(offers(s).filter((r) => r.lot?.category === 'water')).toHaveLength(1);
  expect(water(s)).toMatchObject({ key: 'stock:' + s.inventory[0].productId, max: 19 });
  expect(s.householdTools.shopping).toContainEqual(
    expect.objectContaining({ count: 3, key: water(s).key }),
  );
});
it('keeps the checked quantity, price and future order through a reload and receipt', () => {
  const s = receive(buy(createDefaultState(), 2), 1);
  s.householdTools.shopping[0].checked = true;
  s.householdTools.shopping[0].price = 90;
  expect(water(s)).toMatchObject({ max: 19, waiting: 1, checked: false });
  const next = read(buy(s, 5));
  expect(next.householdTools.shopping[0]).toMatchObject({
    count: 1,
    checked: true,
    nextCount: 5,
    price: 90,
    nextPrice: 150,
  });
  expect(read(receive(next, 1)).householdTools.shopping[0]).toMatchObject({ count: 5, price: 150 });
});
it('enforces cumulative space even when each monthly order fits individually', () => {
  const s = createDefaultState(),
    r = water(s);
  const { months } = yearPlan(
    summary(s),
    today,
    offers(s),
    { limit: 150, space: 3, lines: [{ key: r.key, count: 5, price: 150 }] },
    150,
  );
  expect(months[0].storageProblem).toBe(false);
  expect(months[1].storageProblem).toBe(true);
  expect(months[11].used).toBe(5 * r.ml);
});
it('matches comparisons by household, outages and the set of excluded foods', () => {
  const options = drillSetup(0, 2);
  const profiles = [{ productId: '1' }, { productId: '2' }];
  const id = drillKey(options, 2, profiles);
  expect(drillKey(options, 2, profiles.reverse())).toBe(id);
  expect(drillKey(options, 2, [])).not.toBe(id);
  expect(drillKey(options, 3, profiles)).not.toBe(id);
  expect(drillKey({ ...options, gasOff: false }, 2, profiles)).not.toBe(id);
});
it('does not give daytime generation credit at night without a battery', () => {
  const input = { capacity: 0, solar: 5000, plan: { sunHours: 4 } };
  expect(simulateRun(input).nightPercent).toBe(null);
  const d = simulateRun({ ...input, nightPercent: 50 }).days[0];
  expect(d.dayGap).toBe(0);
  expect(d.nightGap).toBeGreaterThan(0);
  expect(d.end).toBe(0);
});
it('carries the same surplus between months in both purchasing tools', () => {
  const s = createDefaultState(),
    r = water(s);
  const items = monthlyPurchases(
    { purchasePlan: [{ recommendation: { quantity: 1, unitPrice: 1500, name: '水' } }] },
    1000,
  );
  const plan = yearPlan(
    summary(s),
    today,
    offers(s),
    { limit: 1000, lines: [{ key: r.key, count: 1, price: 1500 }] },
    1000,
  );
  expect(items.map((r) => r.spent)).toEqual([0, 1500]);
  expect(plan.months.slice(0, 2).map((m) => m.planned)).toEqual([0, 1500]);
});
it('retains every purchase line and counts the actual renewal once', () => {
  const s = createDefaultState();
  s.inventory = [
    normalizeInventoryItem(
      { id: 't', name: '水', category: 'water', price: 200, quantity: 3, expiry: '2026-12-30' },
      0,
    ),
  ];
  const purchases = Array.from({ length: 45 }, (_, i) => ({
    name: '備蓄品' + i,
    price: 100,
    count: 1,
    unit: '本',
  }));
  s.ops.events = purchaseEvents(
    [{ month: today.slice(0, 7), names: ['水'], purchases, cost: 600, planned: 4500 }],
    today,
  );
  const restored = read(s);
  expect(restored.ops.events[0].purchase.lines).toEqual(purchases);
  expect(yearOverview(restored, summary(restored), today)[0]).toMatchObject({ cost: 600, planned: 4500 });
});
it('includes bag tare and skips unweighed items under a weight limit', () => {
  const bag = { capacity: 5, empty: 350, maxKg: 1, items: [] };
  bag.items = autoBag(practiceGear, bag, today);
  expect(bag.items.length).toBeGreaterThan(0);
  expect(bagResult(bag, practiceGear).weight).toBeLessThanOrEqual(1000);
  expect(
    suggestBag(
      practiceGear.map((r) => ({ ...r, grams: 0 })),
      { ...bag, items: [] },
      today,
    ).chosen,
  ).toEqual([]);
});
it('distinguishes two calendar tasks even with the same title and date', () => {
  const s = schedule(createDefaultState(), { id: 'a', title: '扉' }, today, 'A');
  const next = read(schedule(s, { id: 'b', title: '扉' }, today, 'A'));
  expect(next.ops.events.map((e) => e.taskId)).toEqual(['a', 'b']);
  expect(schedule(next, { id: 'b', title: '扉' }, today, 'A')).toBe(next);
});
it('resumes a seven day drill and keeps real, practice and choice histories separate', () => {
  const s = createDefaultState();
  s.plans.drill = { ...drillSetup(0, 7), step: 4, choices: [{ economy: true }] };
  const d = read(s).plans.drill;
  const result = runDrill(s, summary(s), today, d);
  const second = runDrill(s, summary(s), today, { ...d, model: true });
  expect(result.days).toHaveLength(7);
  expect(d.step).toBe(4);
  expect(result.days[0].power.load).toBeLessThan(result.days[1].power.load);
  expect(second.key).not.toEqual(result.key);
  expect(second.totals.food).toBeLessThan(result.totals.food);
  expect(s.inventory).toEqual([]);
});
it('does not top up the same shortage twice', () => {
  const s = createDefaultState();
  const { settings, totals } = runDrill(s, summary(s), today, drillSetup(0, 3));
  const { result } = topUps(offers(s), s, settings, totals);
  expect(result.map((r) => r.count)).toEqual([9, 18, 3]);
  s.householdTools.shopping = result.map(({ key, count }) => ({ key, count, date: today }));
  expect(topUps(offers(s), s, settings, totals).result).toEqual([]);
});
it('projects only explicit purchases over half-open 5 and 10 year intervals', () => {
  const goal = { amount: 30000, saved: 10000, monthly: 3000, first: today, cycle: 5 };
  expect(projection(goal, today)).toEqual({ remaining: 20000, months: 7, five: 30000, ten: 60000 });
  expect(projection({ ...goal, first: '' }, today).ten).toBeNull();
  expect(projection({ ...goal, cycle: 0 }, today).ten).toBe(30000);
});
it('migrates the old room assignment and previews a split lot without mutating quantities', () => {
  const s = createDefaultState();
  s.plans.rooms = [
    { id: 'kitchen', place: '棚A' },
    { id: 'custom-1', name: '物置', capacity: 1, places: ['棚B', '棚C'] },
  ];
  s.inventory = [
    normalizeInventoryItem(
      { id: 'x', name: '水', category: 'water', packingVolumeMl: 750, quantity: 2, location: '棚A' },
      0,
    ),
  ];
  const old = read(s);
  const { layout } = roomLayout(old, summary(old).rows);
  const room = layout.find((r) => r.id === 'custom-1');
  expect(layout[0].stock.length).toBe(1);
  expect(previewMove(room, old.inventory[0], 2).allowed).toBe(false);
  expect(previewMove(room, old.inventory[0], 1).remaining).toBe(250);
  const next = moveStock(old, old.inventory[0], 1, '棚B', today);
  expect(old.inventory[0].quantity).toBe(2);
  expect(next.inventory.map((r) => r.quantity)).toEqual([1, 1]);
  expect(next.transactions[0].quantityDelta).toBe(0);
});
it('can plan the full drill even with a shorter household goal', () => {
  const s = createDefaultState();
  s.preparedness.targetDays = 3;
  s.ops.scenario = drillSetup(0, 7);
  expect(water(s).max).toBe(21);
  expect(s.preparedness.targetDays).toBe(3);
});
it('subtracts a later product already on the list before ordering another size', () => {
  const s = createDefaultState(),
    row = water(s);
  s.householdTools.shopping = [{ key: 'stock:paid', count: 4, date: today, checked: true }];
  const paid = { ...row, key: 'stock:paid', waiting: 4, max: 0 };
  const { result } = topUps([row, paid], s, {}, { water: 8000 });
  expect(result).toEqual([]);
});
it('keeps the checked remainder separate when receiving only part of a paid order', () => {
  const s = receive(buy(createDefaultState(), 5), 1);
  s.householdTools.shopping[0].checked = true;
  const next = read(receive(buy(s, 3), 2));
  expect(next.householdTools.shopping[0]).toMatchObject({ checked: true, count: 2, nextCount: 3 });
});

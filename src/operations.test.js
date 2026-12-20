import { describe, it, expect } from 'vitest';
import {
  createDefaultState,
  normalizeInventoryItem as lot,
  parseStateData,
  createTransaction,
} from './state.js';
import { inventorySummary, stockpileBudgetProjection } from './domain.js';
import { mealDrill } from './householdTools.js';
import { householdShopping, receiveLot } from './shopping.js';
import { availableDays, parseReceipt, parseExpiry } from './operations.js';
import { cancelUse, moveStock, mergeStock, compatible } from './stockOperations.js';
import { withinBudget, alternatives, monthReport, replacement, forecast, seasonTasks } from './insights.js';
import { calendarText, agenda } from './calendar.js';

const today = '2026-12-20';
const scenario = { days: 3, powerOff: true, waterOff: true, gasOff: false };
const food = (patch = {}) =>
  lot({
    id: 'f',
    productId: 'f',
    category: 'food',
    name: 'カレー',
    quantity: 42,
    foodWeightG: 150,
    foodPreparation: 'heat',
    expiry: '2027-01-10',
    price: 180,
    location: '玄関',
    ...patch,
  });
const state = (...inventory) => ({ ...createDefaultState(), inventory });
const summary = (s) => inventorySummary(s.inventory, 2, today);
const shopping = (s) =>
  householdShopping(s, summary(s), stockpileBudgetProjection(s.inventory, 2, 7, 0, today), today);
const restore = (s) => parseStateData(JSON.stringify(s));

describe('訓練と購入計画', () => {
  it('加熱のみ7日分の家庭で停電時は0日・訓練3日分2700g不足', () => {
    const s = state(food());
    s.ops.scenario = scenario;
    expect(summary(s).foodDays).toBe(7);
    expect(availableDays(summary(s), 2, scenario)).toBe(0);
    expect(shopping(restore(s)).unmatched.find((r) => r.key === 'food').missing).toBe(2700);
  });
  it('訓練に使える商品の入庫で訓練分だけが減る', () => {
    const ready = food({ id: 'r', productId: 'r', foodPreparation: 'ready', quantity: 0 });
    const s = state(food(), ready);
    s.ops.scenario = scenario;
    expect(shopping(s).rows[0].quantity).toBe(18);
    const after = receiveLot(s, { ...ready, quantity: 4 }, { today, sourceLot: ready, purchased: true });
    expect(shopping(after).rows[0].quantity).toBe(14);
  });
  it('調理資源を献立分で計算し、家族条件やガス停止を反映', () => {
    const s = summary(state(food({ cookWater: 20, cookWh: 5, cookFuel: 3 })));
    expect(mealDrill(s, 2, today, { days: 1 })).toMatchObject({ cookWater: 120, cookWh: 30, cookFuel: 18 });
    expect(availableDays(s, 2, { gasOff: true })).toBe(0);
    expect(availableDays(s, 2, { profiles: [{ productId: 'f' }] })).toBe(0);
  });
  it('翌日に下書き・購入チェック・家庭の個別設定を引き継ぐ', () => {
    const s = state(food());
    s.ops.drafts = [{ id: 'f', location: '玄関', productId: 'f', previous: 42, value: '2' }];
    s.householdTools.shopping = [
      { date: today, key: 'stock:f', owner: '担当', count: 2, checked: true, price: 220, store: '店' },
    ];
    s.ops.pets = [{ name: 'ねこ', stock: 2, unit: '袋', daily: 1, kind: 'フード' }];
    expect(restore(s).ops).toEqual(s.ops);
    expect(restore(s).householdTools.shopping).toEqual(s.householdTools.shopping);
  });
});
describe('ロット操作と集計', () => {
  it('部分移動・再統合で数量と目標を保ち開封状態を混ぜない', () => {
    const a = food({ target: 50 });
    const s = state(a);
    const moved = moveStock(s, a, 3, '車', today);
    expect(moved.inventory.map((r) => r.quantity)).toEqual([39, 3]);
    expect(compatible(...moved.inventory)).toBe(false);
    const back = moveStock(moved, moved.inventory[1], 3, '玄関', today);
    expect(compatible(...back.inventory)).toBe(true);
    expect(compatible(a, { ...a, id: 'b', opened: true })).toBe(false);
    expect(mergeStock(back, ...back.inventory, today).inventory[0]).toMatchObject({
      quantity: 42,
      target: 50,
    });
  });
  it('廃棄の取消を重複できず月次集計からも除外する', () => {
    const a = food({ quantity: 41 });
    const s = state(a),
      tx = createTransaction('discard', a, -1, '破損');
    s.transactions = [tx];
    const month = tx.at.slice(0, 7);
    expect(monthReport(s, month).loss).toBe(180);
    const after = restore(cancelUse(s, tx, today));
    expect(after.inventory[0].quantity).toBe(42);
    expect(monthReport(after, month).loss).toBe(0);
    expect(() => cancelUse(after, tx, today)).toThrow();
  });
  it('予算に収め、同用途・同容量の代替に限定', () => {
    const a = food(),
      b = food({ id: 'b', productId: 'b' }),
      c = food({ id: 'c', productId: 'c', foodWeightG: 90 });
    const row = { key: 'f', quantity: 3, lot: a };
    expect(withinBudget([row], 400).get('f')).toBe(2);
    expect(alternatives(row, [a, b, c])).toEqual([b]);
  });
  it('期限集中・消費ペースと季節別の点検', () => {
    const s = state(food());
    s.transactions = [{ productId: 'f', type: 'consume', quantityDelta: -30, at: today }];
    expect(forecast(s, today).outs[0].date).toBe('2027-01-31');
    expect(forecast(s, today).future[0].summary.foodDays).toBe(0);
    expect(replacement(s.inventory, today)[1].cost).toBe(7560);
    expect(seasonTasks([lot({ name: 'ライト', category: 'light', quantity: 2 })], today)).toContain('ライト');
  });
  it('レシートの合計を重複加算せず、有効な期限だけを候補にする', () => {
    expect(parseReceipt('カレー ３個 600円\n合計 600円')).toEqual([
      { name: 'カレー', quantity: 3, total: 600 },
    ]);
    expect(parseExpiry('賞味期限 ２８年２月２９日')).toBe('2028-02-29');
    expect(parseExpiry('2027/02/29')).toBe('');
  });
  it('通知には名前を含めず週次と期限7日前の予定を出力', () => {
    const s = state(food());
    const ics = calendarText(agenda(s, summary(s), today), today);
    expect(ics).toContain('RRULE:FREQ=WEEKLY');
    expect(ics).toContain('20270103T090000');
    expect(ics).not.toContain('カレー');
  });
});
it('一袋の重量が一食を超えても次の食事に回さない', () => {
  const s = state(
    food(),
    food({ id: 'p', productId: 'p', name: '大袋', foodPreparation: 'ready', foodWeightG: 500, quantity: 0 }),
  );
  s.ops.scenario = scenario;
  expect(shopping(s).rows[0].quantity).toBe(9);
});
it('同じ品名の手入力を統合しても家族が除外した食品が戻らない', () => {
  const a = food(),
    b = food({ id: 'b', productId: 'b' });
  const s = state(a, b);
  s.ops.profiles = [{ productId: b.productId, name: '家族', condition: '除外' }];
  const merged = mergeStock(s, a, b, today);
  expect(availableDays(summary(merged), 2, { profiles: merged.ops.profiles })).toBe(0);
});

it('画像から得た商品名と数量の余分な空白を除き、合計行を無視する', () => {
  expect(parseReceipt('カレ ー 3 個 600 円\n合計 600 円\n')).toEqual([
    { name: 'カレー', quantity: 3, total: 600 },
  ]);
});

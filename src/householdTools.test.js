import { describe, it, expect } from 'vitest';
import { createDefaultState, normalizeInventoryItem, parseStateData, SCHEMA_VERSION } from './state.js';
import { inventorySummary, stockpileBudgetProjection } from './domain.js';
import { placeSummary, emergencyNoteText } from './householdPlan.js';
import { generateEmergencyPlan } from './emergency.js';
import { householdShopping, receiveLot } from './shopping.js';
import {
  mealDrill,
  monthlyChecks,
  monthlyPurchases,
  normalizeHouseholdTools,
  recordDay,
  storageGroups,
} from './householdTools.js';

const today = '2026-12-16';
const water = (values = {}) =>
  normalizeInventoryItem({
    id: 'w',
    name: '飲料水 2L',
    productId: 'manual:w',
    quantity: 6,
    unit: '本',
    target: 3,
    volumeMl: 2000,
    price: 100,
    category: 'water',
    waterPurpose: 'drinking-cooking',
    expiry: '2027-01-10',
    ...values,
  });
const summary = (state) => inventorySummary(state.inventory, state.household, today);
const budget = (state) => stockpileBudgetProjection(state.inventory, state.household, 7, 0, today);
const shopping = (state) => householdShopping(state, summary(state), budget(state), today);
const household = (...inventory) => ({ ...createDefaultState(), inventory });

describe('家庭の目標から買い物まで', () => {
  it('商品目標3本を満たしても、7日までの15本を表示し、6本の入庫後は9本に更新する', () => {
    const state = household(water());
    const { rows } = shopping(state);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ quantity: 15, unit: '本' });
    expect(rows[0].quantity * rows[0].lot.price).toBe(1500);
    const after = receiveLot(
      state,
      { ...rows[0].lot, quantity: 6, expiry: '2028-01-01' },
      { today, sourceLot: rows[0].lot, purchased: true },
    );
    expect(shopping(after).rows[0].quantity).toBe(9);
    expect(after.transactions[0].purchaseTotal).toBe(600);
    expect(shopping(household(water({ quantity: 5 }))).rows[0].quantity).toBe(16);
    expect(state.inventory).toHaveLength(1);
  });
  it('単価なしでも数量を出し、商品目標・家族依頼・日数目標の重複を除く', () => {
    const state = household(water({ target: 10, price: 0 }));
    state.preparedness.familyItems = [{ id: '1', name: '飲料水 2L', needsPurchase: true }];
    expect(shopping(state).rows).toMatchObject([{ quantity: 15, requests: [{ familyItemId: '1' }] }]);
    expect(shopping(household(water({ target: 30 }))).rows[0].quantity).toBe(24);
  });
  it('別容量の補充を先に差し引き、生活用水を飲料に数えない', () => {
    const state = household(
      water(),
      water({ id: 'small', productId: 'manual:b', name: '500ml', volumeMl: 500, quantity: 0, target: 4 }),
      water({ id: 'utility', productId: 'manual:c', name: '掃除用', waterPurpose: 'utility', quantity: 200 }),
    );
    expect(shopping(state).rows.map((r) => [r.name, r.quantity])).toEqual([
      ['500ml', 4],
      ['飲料水 2L', 14],
    ]);
  });
  it('携帯トイレの便袋と凝固剤を組単位から購入商品へ展開する', () => {
    const items = ['便袋', '凝固剤'].map((name, i) =>
      water({
        name,
        id: String(i),
        productId: 'manual:' + i,
        category: 'hygiene',
        quantity: 1,
        target: 0,
        toiletUsesPerUnit: 10,
        unit: '箱',
      }),
    );
    expect(shopping(household(...items)).rows.map((r) => r.quantity)).toEqual([6, 6]);
  });
  it('月予算を繰り越し、未入力の価格を0円購入として扱わない', () => {
    const plan = budget(household(water()));
    const months = monthlyPurchases(plan, 150);
    expect(months.map((m) => m.spent)).toEqual([100, 200, 100, 200, 100, 200, 100, 200, 100, 200]);
    expect(plan.purchasePlan.find((r) => r.key === 'water').recommendation.quantity).toBe(15);
    expect(monthlyPurchases(budget(household()), 200)).toEqual([]);
  });
});

describe('家族の記録と試算', () => {
  it('集合場所・共通欄と災害別の候補を混同せずに出力する', () => {
    const state = household();
    state.contact.meetingPlace = 'テスト公園';
    state.contact.destinations = { earthquake: [{ name: 'テスト学校', checkedAt: today }] };
    const plan = generateEmergencyPlan(state, summary(state));
    const text = emergencyNoteText(state.contact, plan, today);
    expect(text).toContain('家族の集合場所：テスト公園');
    expect(text).toContain('地震の避難候補：テスト学校');
    expect(text).not.toMatch(/(候補|場所)：未登録/);
    expect(placeSummary(state.contact, { id: 'tsunami', name: '津波' }).description).toBe(
      '津波の登録候補：未登録',
    );
    expect(placeSummary({ shelter: '旧情報' }).brief).toBe('旧情報');
    expect(placeSummary({ meetingPlace: '公園' }).brief).toBe('家族の集合場所：公園');
    expect(placeSummary({}).brief).toBe('');
  });
  it('旧形式からの移行と個別必需品・点検の保存、月替わりの担当引き継ぎ', () => {
    const old = parseStateData(JSON.stringify({ schemaVersion: 18, inventory: [water()] }));
    expect(old.schemaVersion).toBe(SCHEMA_VERSION);
    expect(old.householdTools.history).toEqual([]);
    old.householdTools.checks.inventory = { owner: 'A', date: today };
    old.preparedness.familyItems = [{ id: 'f', name: '眼鏡', member: '祖父' }];
    const state = parseStateData(JSON.stringify(old));
    expect(state.preparedness.familyItems[0].member).toBe('祖父');
    expect(monthlyChecks(state, summary(state), today)[0].done).toBe(true);
    const next = monthlyChecks(state, summary(state), '2027-06-02');
    expect(next[0]).toMatchObject({ owner: 'A', done: false });
    expect(next.at(-1).title).toMatch(/^夏/);
  });
  it('日別の最新値を最大90日保ち、同日2件にしない', () => {
    let history = [];
    const current = summary(household(water()));
    for (let i = 0; i < 100; i++)
      history = recordDay(history, current, 2, new Date(2026, 0, 1 + i, 12).toISOString().slice(0, 10));
    expect(history).toHaveLength(90);
    const date = history.at(-1).date;
    expect(recordDay(history, current, 2, date)).toBe(history);
    const changed = recordDay(history, { ...current, waterDays: 4 }, 2, date);
    expect(changed.at(-1).water).toBe(4);
    expect(changed).toHaveLength(90);
  });
  it('外部画像・不正形式を復元せず、写真が残った旧保管場所も表示する', () => {
    const photos = [
      { place: '玄関', image: 'data:image/jpeg;base64,/9j/AAAA' },
      { place: '旧', image: 'https://example.org/photo.jpg' },
    ];
    const tools = normalizeHouseholdTools({ photos });
    expect(tools.photos).toHaveLength(1);
    expect(storageGroups([water({ location: '台所' })], tools.photos).map((g) => g.place)).toEqual([
      '台所',
      '玄関',
    ]);
  });
  it('訓練では期限を日ごとに確認し、加熱・加水・未確認を区別して実在庫を維持する', () => {
    const food = ['ready', 'heat', 'water', 'unknown'].map((kind, i) =>
      water({
        id: String(i),
        productId: 'manual:' + i,
        name: kind,
        category: 'food',
        foodPreparation: kind,
        foodWeightG: 300,
        quantity: 4,
        expiry: i ? '2027-01-01' : today,
      }),
    );
    const state = household(...food);
    const inputs = summary(state);
    const result = mealDrill(inputs, 2, today, { days: 2, powerOff: true, waterOff: true });
    expect(result.meals.map((m) => m.missing)).toEqual([0, 0, 0, 300, 300, 300]);
    const full = mealDrill(inputs, 2, today, { days: 2, powerOff: false, waterOff: false });
    expect(full.meals[3].parts[0]).toMatch(/^heat/);
    expect(inputs.rows[0].quantity).toBe(4);
    expect(state.transactions).toEqual([]);
  });
});

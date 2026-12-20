import { installments } from './installments.js';
import {
  isValidLocalDate,
  localDateKey,
  FOOD_GRAMS_PER_MEAL,
  WATER_ML_PER_PERSON_DAY,
  TOILET_USES_PER_PERSON_DAY,
} from './domain.js';

import { fits } from './operations.js';
export const MAX_PHOTOS = 6;
export const PHOTO_LENGTH = 64000;
const taskKeys = ['inventory', 'bag', 'contact', 'season'];
const list = (items) => (Array.isArray(items) ? items : []);
const label = (s) => (typeof s === 'string' ? s.slice(0, 40) : '');
const dayValue = (n) => Number.isFinite(n) && n >= 0;
export function normalizeHouseholdTools(input) {
  const history = list(input?.history)
    .filter(
      (r) =>
        typeof r?.date === 'string' &&
        isValidLocalDate(r.date) &&
        [r.water, r.food, r.toilet].every(dayValue) &&
        Number.isInteger(r.people) &&
        r.people >= 1 &&
        r.people <= 12,
    )
    .map(({ date, water, food, toilet, people }) => ({ date, water, food, toilet, people }));
  const checks = {};
  for (const key of taskKeys) {
    const row = input?.checks?.[key];
    if (row)
      checks[key] = {
        owner: label(row.owner),
        date: typeof row.date === 'string' && isValidLocalDate(row.date) ? row.date : '',
      };
  }
  const photos = list(input?.photos)
    .filter(
      (p) =>
        typeof p?.place === 'string' &&
        typeof p.image === 'string' &&
        p.image.length <= PHOTO_LENGTH &&
        /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(p.image),
    )
    .slice(0, MAX_PHOTOS)
    .map(({ place, image }) => ({ place, image }));
  const shopping = list(input?.shopping)
    .filter(
      (r) =>
        typeof r?.key === 'string' &&
        /^(stock|request|plan):/.test(r.key) &&
        Number.isSafeInteger(r.count) &&
        r.count >= 0 &&
        typeof r.date === 'string' &&
        isValidLocalDate(r.date),
    )
    .map(({ key, count, date, owner, checked, expiry, store, price, nextCount, nextPrice }) => ({
      key,
      count,
      date,
      owner: label(owner),
      ...(checked ? { checked: true } : {}),
      ...(checked && Number.isSafeInteger(nextCount) && nextCount > 0
        ? { nextCount, nextPrice: Number.isFinite(nextPrice) && nextPrice >= 0 ? nextPrice : price }
        : {}),
      ...(isValidLocalDate(expiry) ? { expiry } : {}),
      ...(store ? { store: label(store) } : {}),
      ...(Number.isFinite(price) && price >= 0 ? { price } : {}),
    }));
  return {
    checks,
    photos,
    shopping,
    history: [...new Map(history.map((r) => [r.date, r])).values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-90),
  };
}

export function recordDay(history, summary, people, date) {
  const row = {
    date,
    water: summary.waterDays,
    food: summary.foodDays,
    toilet: summary.toiletDays,
    people,
  };
  const last = history.at(-1);
  if (last && Object.keys(row).every((k) => last[k] === row[k])) return history;
  return [...history.filter((h) => h.date !== date), row]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-90);
}

export function monthlyChecks(state, summary, today) {
  const month = Number(today.slice(5, 7));
  const seasonal =
    month >= 3 && month <= 5
      ? '春・家族構成と連絡先を更新'
      : month >= 6 && month <= 8
        ? '夏・飲料水の置き場所と暑さ対策用品を点検'
        : month >= 9 && month <= 11
          ? '秋・雨具と照明を点検'
          : '冬・防寒用品と予備の電池を点検';
  const flagged = summary.rows.filter(
    (r) => r.quantity > 0 && (r.isExpiring || r.isCheckDue || r.needsVerification),
  );
  const family = state.preparedness.familyItems || [];
  const pending = family.filter((i) => !i.checkedAt?.startsWith(today.slice(0, 7)));
  const tasks = [
    [
      'inventory',
      '期限・数量を確認',
      flagged.length
        ? flagged.length +
          '件を確認　' +
          flagged
            .slice(0, 3)
            .map((r) => r.name)
            .join('、')
        : '保管場所ごとに実物を棚卸し',
      'inventory',
    ],
    [
      'bag',
      '持ち出す物を点検',
      pending.length ? '今月未確認の必需品 ' + pending.length + '件' : 'バッグの中身と保管場所を確認',
      'bags',
    ],
    [
      'contact',
      '緊急メモを見直す',
      state.contact.phone ? '家族の連絡先と保存済みカードを照合' : '緊急連絡先が未登録',
      'plan',
    ],
    ['season', seasonal, '季節が変わる前に家族で実物を確認', 'disasters'],
  ];
  return tasks.map(([key, title, detail, page]) => {
    const entry = state.householdTools?.checks?.[key];
    const done = !!entry?.date && entry.date <= today && entry.date.slice(0, 7) === today.slice(0, 7);
    return { key, title, detail, page, done, owner: entry?.owner || '', date: entry?.date || '' };
  });
}

export function storageGroups(rows, photos) {
  const groups = new Map();
  function group(place) {
    if (!groups.has(place)) groups.set(place, { place, items: [], photo: null });
    return groups.get(place);
  }
  for (const item of rows) group(item.location || '').items.push(item);
  for (const p of photos) group(p.place).photo = p.image;
  return [...groups.values()];
}

// A practice run has its own quantities. It never writes stock or transactions.
export function mealDrill(summary, people, today, options) {
  const { days } = options;
  let cookWater = 0,
    cookWh = 0,
    cookFuel = 0;
  const food = summary.rows
    .filter((r) => r.category === 'food' && r.usableQuantity > 0 && r.foodWeightG > 0 && fits(r, options))
    .map((r) => ({ ...r, left: Math.floor(r.usableQuantity) }))
    .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
  const meals = [];
  for (let n = 0; n < days * 3; n++) {
    if (options.choices && n % 3 === 0) {
      const small = options.choices[n / 3]?.small;
      food.sort((a, b) =>
        small ? a.foodWeightG - b.foodWeightG : (a.expiry || '9999').localeCompare(b.expiry || '9999'),
      );
    }
    const date = new Date(today + 'T12:00:00');
    date.setDate(date.getDate() + Math.floor(n / 3));
    const key = localDateKey(date);
    let grams = people * FOOD_GRAMS_PER_MEAL;
    const parts = [];
    for (const lot of food) {
      if (lot.left < 1 || (lot.expiry && lot.expiry < key)) continue;
      const used = Math.min(lot.left, Math.ceil(grams / lot.foodWeightG));
      parts.push(lot.name + ' × ' + used + lot.unit);
      cookWater += used * (lot.cookWater || 0);
      cookWh += used * (lot.cookWh || 0);
      cookFuel += used * (lot.cookFuel || 0);
      lot.left -= used;
      grams -= used * lot.foodWeightG;
      if (grams <= 0) break;
    }
    meals.push({ date: key, time: ['朝', '昼', '夕'][n % 3], parts, missing: Math.max(0, grams) });
  }
  return {
    meals,
    cookWater,
    cookWh,
    cookFuel,
    waterGap: Math.max(0, days * people * WATER_ML_PER_PERSON_DAY - summary.waterMl),
    toiletGap: Math.max(0, days * people * TOILET_USES_PER_PERSON_DAY - summary.toiletUnits),
  };
}

// Allocate a fixed monthly allowance, carrying unused funds to later months.
export function monthlyPurchases(plan, allowance) {
  const queue = plan.purchasePlan
    .flatMap(({ recommendation: r }) =>
      !r ? [] : r.purchaseSteps || [{ quantity: r.quantity, unitPrice: r.unitPrice, items: [r] }],
    )
    .map(({ quantity, unitPrice, items }) => ({ quantity, unitPrice, items }));
  const { months } = installments(
    queue.map((r) => ({ count: r.quantity, price: r.unitPrice, items: r.items })),
    Array.from({ length: 12 }, () => ({ allowance, cost: 0 })),
  );
  const output = [];
  let count = queue.reduce((sum, r) => sum + r.quantity, 0);
  for (const m of months) {
    if (!count) break;
    const lines = m.purchases.flatMap((r) => r.items.map((i) => i.name + ' ' + r.count + (i.unit || '個')));
    count -= m.purchases.reduce((n, r) => n + r.count, 0);
    output.push({ month: output.length + 1, spent: m.planned, lines });
  }
  return output;
}

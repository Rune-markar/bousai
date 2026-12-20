export const CATEGORY_META = {
  water: { label: '水分', icon: 'drop', color: '#4b9ed7' },
  food: { label: '食料', icon: 'food', color: '#e49a43' },
  heat: { label: '燃料', icon: 'flame', color: '#e26e55' },
  hygiene: { label: '衛生', icon: 'sparkle', color: '#63a983' },
  light: { label: '灯り・電源', icon: 'bolt', color: '#b18a33' },
  comfort: { label: '快適', icon: 'heart', color: '#a87cb9' },
};

export const FOOD_GRAMS_PER_MEAL = 150;
export const MEALS_PER_PERSON_PER_DAY = 3;
export const FOOD_GRAMS_PER_PERSON_DAY = FOOD_GRAMS_PER_MEAL * MEALS_PER_PERSON_PER_DAY;
export const WATER_ML_PER_PERSON_DAY = 3000;
export const TOILET_USES_PER_PERSON_DAY = 5;
export const GAS_CANISTERS_PER_PERSON_WEEK = 6;
export const WATER_BOTTLE_REFERENCE_ML = 2000;
export const STOCKPILE_TARGET_DAYS = 3;
export const MAX_STOCKPILE_TARGET_DAYS = 30;
export const FIRST_GOAL_CATEGORY_PRIORITY = Object.freeze({ water: 0, food: 1, hygiene: 2, light: 3, heat: 4, comfort: 5 });

export function normalizeStockpileTargetDays(value, fallback = 7) {
  const parsed = Number(value);
  const fallbackValue = Number(fallback);
  const safeFallback = Number.isFinite(fallbackValue) && fallbackValue > 0 ? fallbackValue : 7;
  const selected = Number.isFinite(parsed) && parsed > 0 ? parsed : safeFallback;
  return Math.round(Math.min(MAX_STOCKPILE_TARGET_DAYS, Math.max(1, selected)));
}

export function isValidLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function localDateKey(value = new Date()) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return isValidLocalDate(value) ? value : '';
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const part = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}`;
}

export function isDrinkingCookingWater(item = {}) {
  if (item.category !== 'water') return false;
  if (item.waterPurpose === 'utility' || item.waterPurpose === 'needs-review') return false;
  if (item.waterPurpose === 'drinking-cooking') return true;
  const text = `${item.name || ''} ${item.note || ''}`;
  if (/(生活用水|雑用水|浴槽|風呂|トイレ用|洗濯用)/.test(text)) return false;
  return /(飲料|飲み水|保存水|ミネラルウォーター|ペットボトル|drinking|potable)/i.test(text);
}

function isCoreExpiryVerified(item) {
  const requiresExpiryVerification = item.category === 'food' || isDrinkingCookingWater(item);
  if (!requiresExpiryVerification) return true;
  if (isValidLocalDate(item.expiry)) return true;
  return item.category === 'food' && item.expiryMode === 'no-date-confirmed';
}

function isUnexpiredInventoryItem(item, today = new Date()) {
  if (item.verificationStatus === 'needs-review') return false;
  if (!isCoreExpiryVerified(item)) return false;
  const currentDate = localDateKey(today);
  return !item.expiry || (isValidLocalDate(item.expiry) && currentDate && String(item.expiry) >= currentDate);
}

const PORTABLE_TOILET_KIT_PATTERN = /(携帯|簡易|非常用|災害用).{0,8}トイレ|トイレ.{0,8}(携帯|簡易|非常用|災害用)/;
const PORTABLE_TOILET_ACCESSORY_PATTERN = /(掃除|清掃|洗剤|ブラシ|トイレットペーパー|衛生|消臭|防臭袋|ポリ袋|手袋|目隠し|ポンチョ|テント|便座|本体|収納|ケース|カバー)/;
const TOILET_CONTEXT_PATTERN = /(携帯|簡易|非常用|災害用).{0,8}トイレ|トイレ|排便|排泄|し尿/;
const TOILET_STRONG_BAG_PATTERN = /(便袋|排便袋|排泄袋)/;
const TOILET_CONTEXTUAL_BAG_PATTERN = /(汚物袋|処理袋|交換袋|トイレ(?:交換用|専用|用|の)?袋)/;
const TOILET_STRONG_COAGULANT_PATTERN = /(凝固剤|凝固材)/;
const TOILET_CONTEXTUAL_COAGULANT_PATTERN = /(吸水剤|吸水シート)/;
const NON_TOILET_COMPONENT_CONTEXT_PATTERN = /(ペット|犬|猫|おむつ|オムツ|生ごみ|食用油|天ぷら油|油用|油処理|油(?:を)?固|油凝固|廃油|清掃|掃除|嘔吐|血液)/;
const TOILET_COMPONENT_ACCESSORY_SUFFIX = '(?:消臭剤|消臭液|スプーン|ホルダー|ケース|カバー|収納|容器|ポーチ|スタンド|クリップ|留め具|ブラシ|洗剤|手袋)';
const TOILET_COMPONENT_ACCESSORY_CONNECTOR = '(?:(?:専用|用|の|向け)[\\s　]*){0,2}(?:計量[\\s　]*)?';
const TOILET_BAG_ACCESSORY_RELATION_PATTERN = new RegExp(`(?:便袋|排便袋|排泄袋|汚物袋|処理袋|交換袋|トイレ(?:交換用|専用|用|の)?袋)[\\s　]*${TOILET_COMPONENT_ACCESSORY_CONNECTOR}${TOILET_COMPONENT_ACCESSORY_SUFFIX}`);
const TOILET_COAGULANT_ACCESSORY_RELATION_PATTERN = new RegExp(`(?:凝固剤|凝固材|吸水剤|吸水シート)[\\s　]*${TOILET_COMPONENT_ACCESSORY_CONNECTOR}${TOILET_COMPONENT_ACCESSORY_SUFFIX}`);
const TOILET_COMPONENT_DEPENDENCY_CONNECTOR = '[\\s　]*(?:(?:専用|用|の|向け)[\\s　]*)+';
const TOILET_BAG_FOR_COAGULANT_PATTERN = new RegExp(`(?:便袋|排便袋|排泄袋|汚物袋|処理袋|交換袋|トイレ(?:交換用|専用|用|の)?袋)${TOILET_COMPONENT_DEPENDENCY_CONNECTOR}(?:凝固剤|凝固材|吸水剤|吸水シート)`);
const TOILET_COAGULANT_FOR_BAG_PATTERN = new RegExp(`(?:凝固剤|凝固材|吸水剤|吸水シート)${TOILET_COMPONENT_DEPENDENCY_CONNECTOR}(?:便袋|排便袋|排泄袋|汚物袋|処理袋|交換袋|トイレ(?:交換用|専用|用|の)?袋)`);
const TOILET_COMPONENT_ABSENCE_WORD = '(?:別売(?:り)?|(?:付属|同梱)(?:品)?(?:は)?(?:なし|無し|ありません)|(?:付属|同梱)(?:しない|しません|していない|していません|されない|されません)|含まれ(?:ない|ません)|なし|無し|不要|要(?:別途)?購入|別途(?:[\\s　]*(?:用意|準備|購入|必要))?)';
const TOILET_COMPONENT_ABSENCE_MARKER = `[\\s　]*[（(]?[\\s　]*(?:(?:は|を|が)[\\s　]*)?${TOILET_COMPONENT_ABSENCE_WORD}`;
const TOILET_BAG_ABSENT_PATTERN = new RegExp(`(?:便袋|排便袋|排泄袋|汚物袋|処理袋|交換袋|トイレ(?:交換用|専用|用|の)?袋)${TOILET_COMPONENT_ABSENCE_MARKER}`);
const TOILET_COAGULANT_ABSENT_PATTERN = new RegExp(`(?:凝固剤|凝固材|吸水剤|吸水シート)${TOILET_COMPONENT_ABSENCE_MARKER}`);
const TOILET_COMPONENT_LIST_CONNECTOR = '[\\s　]*(?:と|・|\/|／|、|および|及び)[\\s　]*';
const TOILET_LISTED_COMPONENTS_ABSENT_PATTERN = new RegExp(`(?:(?:便袋|排便袋|排泄袋|汚物袋|処理袋|交換袋)${TOILET_COMPONENT_LIST_CONNECTOR}(?:凝固剤|凝固材|吸水剤|吸水シート)|(?:凝固剤|凝固材|吸水剤|吸水シート)${TOILET_COMPONENT_LIST_CONNECTOR}(?:便袋|排便袋|排泄袋|汚物袋|処理袋|交換袋))[\\s　]*(?:は|を|が|とも|はいずれも|は両方とも|両方とも)?[\\s　]*${TOILET_COMPONENT_ABSENCE_WORD}`);
const TOILET_EXPLICIT_NON_CONSUMABLE_PATTERN = /(?:掃除|清掃|洗剤|ブラシ|トイレットペーパー|防臭袋|ポリ袋|手袋|目隠し|ポンチョ|テント|便座|本体|収納|保管|ケース|カバー|ポーチ|ホルダー|説明書|手順書|マニュアル)/;
const TOILET_COMPONENT_COMPATIBILITY_PATTERN = new RegExp(`(?:(?:便袋|排便袋|排泄袋|汚物袋|処理袋|交換袋)${TOILET_COMPONENT_LIST_CONNECTOR}(?:凝固剤|凝固材|吸水剤|吸水シート)|(?:凝固剤|凝固材|吸水剤|吸水シート)${TOILET_COMPONENT_LIST_CONNECTOR}(?:便袋|排便袋|排泄袋|汚物袋|処理袋|交換袋))[\\s　]*(?:に)?対応`);
const TOILET_STANDALONE_KIT_PATTERN = /トイレ\s*$/;
const TOILET_DIRECT_COMPLETE_MARKER_PATTERN = /トイレ\s*(?:(?:セット|キット)(?:\s*[（(]?\s*\d+\s*回(?:分)?\s*[）)]?)?|[（(]?\s*\d+\s*回(?:分)?\s*[）)]?)\s*$/;

export function portableToiletItemKind(item) {
  if (item.category !== 'hygiene') return null;
  const name = String(item.name || '');
  if (NON_TOILET_COMPONENT_CONTEXT_PATTERN.test(name)) return null;
  if (TOILET_LISTED_COMPONENTS_ABSENT_PATTERN.test(name)) return null;
  if (TOILET_EXPLICIT_NON_CONSUMABLE_PATTERN.test(name) || TOILET_COMPONENT_COMPATIBILITY_PATTERN.test(name)) return null;
  const hasToiletContext = TOILET_CONTEXT_PATTERN.test(name);
  const hasBag = !TOILET_BAG_ACCESSORY_RELATION_PATTERN.test(name)
    && !TOILET_BAG_FOR_COAGULANT_PATTERN.test(name)
    && !TOILET_BAG_ABSENT_PATTERN.test(name)
    && (TOILET_STRONG_BAG_PATTERN.test(name) || (hasToiletContext && TOILET_CONTEXTUAL_BAG_PATTERN.test(name)));
  const hasCoagulant = !TOILET_COAGULANT_ACCESSORY_RELATION_PATTERN.test(name)
    && !TOILET_COAGULANT_FOR_BAG_PATTERN.test(name)
    && !TOILET_COAGULANT_ABSENT_PATTERN.test(name)
    && (TOILET_STRONG_COAGULANT_PATTERN.test(name) || (hasToiletContext && TOILET_CONTEXTUAL_COAGULANT_PATTERN.test(name)));
  if (hasBag && hasCoagulant) return 'kit';
  // An explicit single component is not a complete toilet, even when the name
  // also contains a broad product phrase such as "携帯トイレ" or "セット".
  if (hasBag) return 'bag';
  if (hasCoagulant) return 'coagulant';
  const hasKitName = PORTABLE_TOILET_KIT_PATTERN.test(name) && !PORTABLE_TOILET_ACCESSORY_PATTERN.test(name);
  // Broad words such as "portable toilet" are not enough when another noun
  // follows: it may be a mat, sheet, pouch, or an unknown accessory. Accept a
  // standalone toilet name or a completion marker directly after "toilet".
  const explicitlyIncomplete = TOILET_BAG_ABSENT_PATTERN.test(name) || TOILET_COAGULANT_ABSENT_PATTERN.test(name);
  if (!explicitlyIncomplete && hasKitName && (TOILET_STANDALONE_KIT_PATTERN.test(name) || TOILET_DIRECT_COMPLETE_MARKER_PATTERN.test(name))) return 'kit';
  return null;
}

export function usableInventory(items = [], today = new Date()) {
  return items.filter((item) => Number(item.quantity) > 0 && isUnexpiredInventoryItem(item, today));
}

export function portableToiletUnitUses(item) {
  if (/^回(?:分)?$/.test(String(item.unit || '').trim())) return 1;
  return Math.min(10000, Math.max(1, Math.floor(Number(item.toiletUsesPerUnit) || 1)));
}

export function portableToiletUses(items = [], today = new Date()) {
  return toiletCounts(usableInventory(items, today)).uses;
}

function toiletCounts(items) {
  const counts = { kit: 0, bag: 0, coagulant: 0 };
  for (const item of items) {
    const kind = portableToiletItemKind(item);
    if (kind) counts[kind] += Math.max(0, Number(item.quantity) || 0) * portableToiletUnitUses(item);
  }
  return { ...counts, uses: counts.kit + Math.min(counts.bag, counts.coagulant) };
}

export const daysFromNow = (amount) => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + amount);
  return localDateKey(date);
};

export const createInitialInventory = () => [
  { id: 'water', name: '飲料水 500ml', category: 'water', waterPurpose: 'drinking-cooking', tier: 1, unit: '本', quantity: 18, target: 24, price: 80, volumeMl: 500, expiry: daysFromNow(94), note: 'ケース単位で管理' },
  { id: 'rice', name: 'アルファ米', category: 'food', tier: 1, unit: '食', quantity: 9, target: 12, price: 360, foodWeightG: 150, expiry: daysFromNow(420), note: '味の違うものを混ぜる' },
  { id: 'gas', name: 'カセットボンベ', category: 'heat', tier: 2, unit: '本', quantity: 6, target: 9, price: 180, expiry: '', note: '高温を避けて保管' },
  { id: 'stove', name: 'カセットコンロ', category: 'heat', tier: 1, unit: '台', quantity: 0, target: 1, price: 5000, expiry: '', note: '製造から10年を目安に点検・交換' },
  { id: 'toilet', name: '携帯トイレ', category: 'hygiene', tier: 1, unit: '回分', quantity: 20, target: 35, price: 110, expiry: '', note: '1人1日5回、まず7日分を目安に家族人数で計算' },
  { id: 'battery', name: '乾電池（単3）', category: 'light', tier: 2, unit: '本', quantity: 8, target: 12, price: 90, expiry: daysFromNow(21), note: 'ライトとラジオ用' },
  { id: 'coffee', name: 'ドリップコーヒー', category: 'comfort', tier: 3, unit: '袋', quantity: 6, target: 6, price: 85, expiry: daysFromNow(180), note: '気持ちを落ち着けるもの' },
];

const calendarDayOrdinal = (value) => {
  if (!isValidLocalDate(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
};

const calendarDayDifference = (start, to) => {
  const end = calendarDayOrdinal(to);
  return start === null || end === null ? null : end - start;
};

export function itemStats(item, today = new Date()) {
  return itemStatsForDay(item, calendarDayOrdinal(localDateKey(today)));
}

function itemStatsForDay(item, currentDay) {
  const target = Math.max(Number(item.target) || 0, 0);
  const quantity = Math.max(Number(item.quantity) || 0, 0);
  const expiryDay = item.expiry ? calendarDayOrdinal(item.expiry) : null;
  const hasInvalidExpiry = Boolean(item.expiry) && expiryDay === null;
  const hasMissingCoreExpiry = !item.expiry && !isCoreExpiryVerified(item);
  const daysToExpiry = currentDay === null || expiryDay === null ? null : expiryDay - currentDay;
  const daysToCheck = item.nextCheck ? calendarDayDifference(currentDay, item.nextCheck) : null;
  const daysToRotationReminder = item.rotationReminderDate ? calendarDayDifference(currentDay, item.rotationReminderDate) : null;
  const isExpired = daysToExpiry !== null && daysToExpiry < 0;
  const needsVerification = item.verificationStatus === 'needs-review' || hasInvalidExpiry || hasMissingCoreExpiry;
  const usableQuantity = isExpired || needsVerification ? 0 : quantity;
  const shortage = Math.max(target - usableQuantity, 0);
  const ratio = target ? usableQuantity / target : usableQuantity ? 1 : 0;

  return {
    usableQuantity,
    needsVerification,
    shortage,
    ratio,
    replenishmentCost: needsVerification ? 0 : shortage * Math.max(Number(item.price) || 0, 0),
    daysToExpiry,
    isExpiring: quantity > 0 && !needsVerification && daysToExpiry !== null && daysToExpiry <= 30,
    isExpired,
    daysToCheck,
    isCheckDue: !needsVerification && daysToCheck !== null && daysToCheck <= 0,
    daysToRotationReminder,
    isRotationReminderDue: quantity > 0 && !needsVerification && daysToRotationReminder !== null && daysToRotationReminder <= 0,
    priority: needsVerification || isExpired || (usableQuantity === 0 && target > 0) ? 'high' : ratio < 0.5 || (daysToExpiry !== null && daysToExpiry <= 7) ? 'medium' : shortage > 0 || (daysToExpiry !== null && daysToExpiry <= 30) || (daysToCheck !== null && daysToCheck <= 0) || (daysToRotationReminder !== null && daysToRotationReminder <= 0) ? 'low' : 'ok',
  };
}

const productKey = (item) => item.productId || (item.barcode ? `gtin:${item.barcode}` : `name:${item.name}`);

export function buildRotationQueue(items, today = new Date()) {
  const currentDay = calendarDayOrdinal(localDateKey(today));
  return rotationQueueFromRows(items.map((item) => ({ ...item, ...itemStatsForDay(item, currentDay) })));
}

function rotationQueueFromRows(rows) {
  const groups = new Map();
  for (const item of rows) {
    if (item.needsVerification || Number(item.quantity) <= 0 || !item.expiry) continue;
    // Opting out of normal rotation must never hide an already expired lot
    // from the only disposal workflow.
    if (item.rotationEnabled === false && !item.isExpired) continue;
    const key = productKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.entries()].map(([key, lots]) => {
    lots.sort((a, b) => a.daysToExpiry - b.daysToExpiry);
    const nextLot = lots[0];
    const parsedLeadDays = Number(nextLot.rotationLeadDays);
    const leadDays = Number.isFinite(parsedLeadDays) ? Math.min(365, Math.max(0, parsedLeadDays)) : 30;
    const daysToRotate = nextLot.daysToExpiry - leadDays;
    return {
      key,
      nextLot,
      lots,
      totalQuantity: lots.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
      daysToRotate,
      status: nextLot.isExpired ? 'expired' : daysToRotate <= 0 ? 'due' : daysToRotate <= 30 ? 'upcoming' : 'scheduled',
    };
  }).sort((a, b) => a.daysToRotate - b.daysToRotate || a.nextLot.tier - b.nextLot.tier);
}

export function consumeByRotation(items, key, amount = 1, today = new Date()) {
  let remaining = Math.max(0, Number(amount) || 0);
  const candidates = items.filter((item) => isUnexpiredInventoryItem(item, today) && item.rotationEnabled !== false && productKey(item) === key && Number(item.quantity) > 0)
    .sort((a, b) => (a.expiry || '9999-12-31').localeCompare(b.expiry || '9999-12-31'));
  const consumed = new Map();
  for (const item of candidates) {
    if (!remaining) break;
    const quantity = Math.min(Number(item.quantity), remaining);
    consumed.set(item.id, quantity);
    remaining -= quantity;
  }
  const checked = localDateKey(today);
  const updatedInventory = items.map((item) => consumed.has(item.id) ? { ...item, quantity: Number(item.quantity) - consumed.get(item.id), lastChecked: checked } : item);
  const consumedLots = candidates.filter((item) => consumed.has(item.id));
  const affectedProductIds = new Set(consumedLots.map((item) => item.productId).filter(Boolean));
  return {
    inventory: allocateInventoryTargets(updatedInventory, today, affectedProductIds),
    consumed: consumedLots.map((item) => ({ item, quantity: consumed.get(item.id) })),
    unfulfilled: remaining,
  };
}

export function allocateInventoryTargets(items, today, productIds) {
  // A product goal belongs to all of its expiry lots together. Re-evaluate the
  // allocation for today's usable lots so consumption or midnight expiry does
  // not create a false shortage while another lot remains available.
  const groups = new Map();
  items.forEach((item, index) => {
    if (productIds ? !productIds.has(item.productId) : !item.productId) return;
    if (!groups.has(item.productId)) groups.set(item.productId, { lots: [], target: 0 });
    const group = groups.get(item.productId);
    group.lots.push({ item, index });
    group.target += Math.max(0, Number(item.target) || 0);
  });
  const effectiveItems = items.slice();
  for (const { lots, target } of groups.values()) allocateProductTargets(effectiveItems, lots, target, today);
  return effectiveItems;
}

export function inventorySummary(items, household = 2, today = new Date()) {
  const effectiveItems = allocateInventoryTargets(items, today);
  const currentDay = calendarDayOrdinal(localDateKey(today));
  const rows = effectiveItems.map((item) => ({ ...item, ...itemStatsForDay(item, currentDay) }));
  const usableRows = [];
  const categoryTotals = new Map(Object.keys(CATEGORY_META).map((key) => [key, { weight: 0, sum: 0 }]));
  const tierWeights = { 1: 3, 2: 2, 3: 1 };
  let notificationCount = 0;
  for (const item of rows) {
    // A dated lot requires a valid reference day to count as available.
    const usable = item.usableQuantity > 0 && (!item.expiry || item.daysToExpiry !== null);
    if (usable) usableRows.push(item);
    if (item.needsVerification || item.shortage > 0 || item.isExpiring || item.isCheckDue || item.isRotationReminderDue) {
      notificationCount += 1;
    }
    const totals = categoryTotals.get(item.category);
    if (!totals) continue;
    if (item.category === 'water' && !(isDrinkingCookingWater(item) && Number(item.volumeMl) > 0)) continue;
    if (item.category === 'food' && !(Number(item.foodWeightG) > 0)) continue;
    const weight = tierWeights[item.tier] || 1;
    totals.weight += weight;
    if (usable) totals.sum += Math.min(item.ratio, 1) * weight;
  }
  const categoryScores = Array.from(categoryTotals, ([key, { sum, weight }]) => ({
    key, score: weight ? Math.round((sum / weight) * 100) : 0,
  }));
  const categoryWeight = { water: 3, food: 3, hygiene: 2.5, heat: 2, light: 2, comfort: 0.5 };
  const totalCategoryWeight = categoryScores.reduce((sum, item) => sum + categoryWeight[item.key], 0);
  const score = totalCategoryWeight ? Math.round(categoryScores.reduce((sum, item) => sum + item.score * categoryWeight[item.key], 0) / totalCategoryWeight) : 0;
  const people = Math.max(1, Number(household) || 1);
  const foodRows = usableRows.filter((item) => item.category === 'food');
  const waterRows = usableRows.filter(isDrinkingCookingWater);
  const utilityWaterRows = usableRows.filter((item) => item.category === 'water' && item.waterPurpose === 'utility');
  const foodGrams = foodRows.reduce((sum, item) => sum + Number(item.quantity || 0) * Math.max(0, Number(item.foodWeightG) || 0), 0);
  const waterMl = waterRows.reduce((sum, item) => sum + Number(item.quantity || 0) * Math.max(0, Number(item.volumeMl) || 0), 0);
  const utilityWaterMl = utilityWaterRows.reduce((sum, item) => sum + Number(item.quantity || 0) * Math.max(0, Number(item.volumeMl) || 0), 0);
  const foodDays = foodGrams / (people * FOOD_GRAMS_PER_PERSON_DAY);
  const waterDays = waterMl / (people * WATER_ML_PER_PERSON_DAY);
  const toiletUnits = toiletCounts(usableRows).uses;
  const toiletDays = toiletUnits / (people * TOILET_USES_PER_PERSON_DAY);
  const foodTargetGrams = people * FOOD_GRAMS_PER_PERSON_DAY * STOCKPILE_TARGET_DAYS;
  const waterTargetMl = people * WATER_ML_PER_PERSON_DAY * STOCKPILE_TARGET_DAYS;
  const rotationQueue = rotationQueueFromRows(rows);
  const threeDayNeeds = new Map(essentialStockpileUnitNeeds({ waterMl, foodGrams, toiletUnits }, people, 3).map((need) => [need.key, need]));
  const essentialNotificationGaps = [
    { key: 'water', category: 'water', label: '飲料・調理用水', currentDays: waterDays },
    { key: 'food', category: 'food', label: '食料', currentDays: foodDays },
    { key: 'toilet', category: 'hygiene', label: '携帯トイレ', currentDays: toiletDays },
  ].filter((resource) => resource.currentDays < 3).map((resource) => ({
    ...resource,
    blockedByReview: rows.some((item) => item.needsVerification && (
      (resource.key === 'water' && item.category === 'water' && item.waterPurpose !== 'utility')
      || (resource.key === 'food' && item.category === 'food')
      || (resource.key === 'toilet' && Boolean(portableToiletItemKind(item)))
    )),
    missingDays: Math.max(0, 3 - resource.currentDays),
    shortage: threeDayNeeds.get(resource.key)?.shortage || 0,
    unit: threeDayNeeds.get(resource.key)?.unit || '回分',
    reference: threeDayNeeds.get(resource.key)?.reference || '',
  }));

  return {
    rows,
    score,
    categoryScores,
    foodGrams,
    foodDays,
    foodTargetGrams,
    foodItemsMissingWeight: foodRows.filter((item) => Number(item.quantity) > 0 && !(Number(item.foodWeightG) > 0)).length,
    waterMl,
    utilityWaterMl,
    waterDays,
    waterTargetMl,
    waterItemsMissingVolume: waterRows.filter((item) => Number(item.quantity) > 0 && !(Number(item.volumeMl) > 0)).length,
    survivalDays: Math.min(foodDays, waterDays),
    toiletUnits,
    toiletDays,
    householdStockpileDays: Math.min(foodDays, waterDays, toiletDays),
    shortageCount: rows.filter((item) => item.shortage > 0).length,
    expiringCount: rows.filter((item) => item.isExpiring).length,
    checkDueCount: rows.filter((item) => item.isCheckDue).length,
    rotationReminderDueCount: rows.filter((item) => item.isRotationReminderDue).length,
    itemNotificationCount: notificationCount,
    essentialNotificationGaps,
    notificationCount: notificationCount + essentialNotificationGaps.filter((gap) => !gap.blockedByReview).length,
    replenishmentCost: rows.reduce((sum, item) => sum + item.replenishmentCost, 0),
    replenishmentPlan: rows.filter((item) => item.shortage > 0 && !item.needsVerification).sort((a, b) => {
      const priority = { high: 0, medium: 1, low: 2 };
      return (FIRST_GOAL_CATEGORY_PRIORITY[a.category] ?? 3) - (FIRST_GOAL_CATEGORY_PRIORITY[b.category] ?? 3)
        || (priority[a.replenishmentPriority] ?? a.tier) - (priority[b.replenishmentPriority] ?? b.tier)
        || String(a.replenishBy || '9999-12-31').localeCompare(String(b.replenishBy || '9999-12-31'))
        || a.ratio - b.ratio;
    }),
    rotationQueue,
    rotationDueCount: rotationQueue.filter((item) => item.daysToRotate <= 0).length,
  };
}

export function redistributeProductTargets(items = [], productId, productTarget = 0, today = new Date()) {
  const lots = [];
  items.forEach((item, index) => {
    if (item.productId === productId) lots.push({ item, index });
  });
  if (!lots.length) return items;
  const inventory = items.slice();
  allocateProductTargets(inventory, lots, Math.max(0, Number(productTarget) || 0), today);
  return inventory;
}

function allocateProductTargets(inventory, lots, target, today) {
  const orderedLots = lots.length === 1 ? lots : lots.map((lot) => ({
    ...lot,
    usable: Number(isUnexpiredInventoryItem(lot.item, today)),
  })).sort((a, b) => b.usable - a.usable
    || String(a.item.expiry || '9999-12-31').localeCompare(String(b.item.expiry || '9999-12-31')));
  let remaining = target;
  for (const { item, index } of orderedLots) {
    const allocation = Math.min(remaining, Math.max(0, Number(item.quantity) || 0));
    inventory[index] = { ...item, target: allocation };
    remaining -= allocation;
  }
  if (remaining > 0) inventory[orderedLots[0].index].target += remaining;
}

function essentialStockpileUnitNeeds({ waterMl, foodGrams, toiletUnits }, household, days) {
  const people = Math.min(12, Math.max(1, Number(household) || 1));
  const waterTargetMl = people * WATER_ML_PER_PERSON_DAY * days;
  const foodTargetGrams = people * FOOD_GRAMS_PER_PERSON_DAY * days;
  const toiletTarget = people * TOILET_USES_PER_PERSON_DAY * days;
  return [
    { key: 'water', label: '飲料水', reference: '2Lペットボトル', shortage: Math.ceil(Math.max(0, waterTargetMl - waterMl) / WATER_BOTTLE_REFERENCE_ML), unit: '本', current: `${(waterMl / 1000).toFixed(1)}L`, target: `${(waterTargetMl / 1000).toFixed(1)}L` },
    { key: 'food', label: '主食・保存食', reference: '1食150g相当', shortage: Math.ceil(Math.max(0, foodTargetGrams - foodGrams) / FOOD_GRAMS_PER_MEAL), unit: '食', current: `${Math.floor(foodGrams / FOOD_GRAMS_PER_MEAL)}食相当`, target: `${Math.ceil(foodTargetGrams / FOOD_GRAMS_PER_MEAL)}食` },
    { key: 'toilet', label: '携帯トイレ', reference: '1回分', shortage: Math.ceil(Math.max(0, toiletTarget - toiletUnits)), unit: '回分', current: `${toiletUnits}回分`, target: `${toiletTarget}回分` },
  ];
}

export function stockpileUnitNeeds(items, household = 1, targetDays = 7, today = new Date()) {
  const people = Math.min(12, Math.max(1, Number(household) || 1));
  const days = normalizeStockpileTargetDays(targetDays, 7);
  const usable = usableInventory(items, today);
  const amount = (predicate, unitAmount = () => 1) => usable.filter(predicate).reduce((sum, item) => sum + Number(item.quantity || 0) * unitAmount(item), 0);
  const waterMl = amount(isDrinkingCookingWater, (item) => Math.max(0, Number(item.volumeMl) || 0));
  const foodGrams = amount((item) => item.category === 'food', (item) => Math.max(0, Number(item.foodWeightG) || 0));
  const toiletUnits = toiletCounts(usable).uses;
  const gasCanisters = amount((item) => item.category === 'heat' && /(カセット|ガス).*(ボンベ|ガス缶)|ボンベ/.test(String(item.name || '')));
  const stoves = amount((item) => item.category === 'heat' && /(カセット|ガス).*(コンロ|こんろ)/.test(String(item.name || '')));
  const gasTarget = Math.ceil(people * GAS_CANISTERS_PER_PERSON_WEEK * days / 7);
  const gasShortage = Math.ceil(Math.max(0, gasTarget - gasCanisters));
  return [
    ...essentialStockpileUnitNeeds({ waterMl, foodGrams, toiletUnits }, people, days),
    { key: 'gas', label: 'カセットボンベ', reference: '一般的なカセットボンベ', shortage: gasShortage, unit: '本', current: `${gasCanisters}本`, target: `${gasTarget}本` },
    { key: 'stove', label: 'カセットコンロ', reference: '家庭用1台', shortage: Math.ceil(Math.max(0, 1 - stoves)), unit: '台', current: `${stoves}台`, target: '1台' },
  ];
}

export function stockpileBudgetProjection(items, household = 1, targetDays = 7, annualBudget = 0, today = new Date()) {
  const people = Math.max(1, Number(household) || 1);
  const target = normalizeStockpileTargetDays(targetDays, 7);
  const available = items.filter((item) => isUnexpiredInventoryItem(item, today));
  const priced = available.filter((item) => Number(item.price) > 0);
  // A verified old package can supply a price, never current stock.
  const historical = items.filter((item) => item.verificationStatus !== 'needs-review'
    && Number(item.price) > 0 && (!item.expiry || isValidLocalDate(item.expiry)));
  const counts = toiletCounts(available);
  const definitions = [
    { key: 'water', label: '水', priority: 0, daily: people * WATER_ML_PER_PERSON_DAY, amount: (item) => isDrinkingCookingWater(item) ? Number(item.volumeMl) || 0 : 0 },
    { key: 'food', label: '食料', priority: 1, daily: people * FOOD_GRAMS_PER_PERSON_DAY, amount: (item) => item.category === 'food' ? Number(item.foodWeightG) || 0 : 0 },
    { key: 'toilet', label: '携帯トイレ', priority: 2, daily: people * TOILET_USES_PER_PERSON_DAY, amount: (item) => portableToiletItemKind(item) === 'kit' ? portableToiletUnitUses(item) : 0, stocked: counts.uses },
  ];
  const toiletPurchaseOption = (pool, missing, currentCounts) => {
    const quantity = missing > 0 ? Math.ceil(missing) : 0;
    if (!quantity) return null;
    const kits = [];
    const cheapest = {};
    for (const item of pool) {
      const kind = portableToiletItemKind(item);
      if (!kind) continue;
      const cost = Number(item.price);
      const uses = portableToiletUnitUses(item);
      if (kind === 'kit') {
        kits.push({ cost, items: [item], uses, bag: 0, coagulant: 0 });
        continue;
      }
      const previous = cheapest[kind];
      const unitCost = cost / uses;
      const tier = Number(item.tier) || 3;
      if (!previous || unitCost < previous.unitCost || (unitCost === previous.unitCost && tier < previous.tier)) {
        cheapest[kind] = { item, unitCost, tier };
      }
    }
    const bag = cheapest.bag?.item;
    const coagulant = cheapest.coagulant?.item;
    let bagCount = Math.max(0, Number(currentCounts.bag) || 0);
    let coagulantCount = Math.max(0, Number(currentCounts.coagulant) || 0);
    const purchaseSteps = [];
    const appendStep = (itemsToBuy) => {
      const unitPrice = itemsToBuy.reduce((sum, item) => sum + Number(item.price), 0);
      const key = itemsToBuy.map((item) => item.id).join('+');
      const previous = purchaseSteps.at(-1);
      if (previous?.key === key) previous.quantity += 1;
      else purchaseSteps.push({ key, quantity: 1, unitPrice, items: itemsToBuy });
    };

    // Purchase whole packages. Component packs only add the uses for which
    // both a bag and coagulant are available; no fractional boxes are priced.
    let supplied = 0;
    while (supplied < quantity) {
      const remaining = quantity - supplied;
      // Strict comparison preserves the first kit on equal effective prices.
      let selected = null;
      let bestPrice = Infinity;
      for (const kit of kits) {
        const price = kit.cost / Math.min(remaining, kit.uses);
        if (!selected || price < bestPrice) {
          selected = kit;
          bestPrice = price;
        }
      }
      const parts = [];
      if (bagCount <= coagulantCount && bag) parts.push(bag);
      if (coagulantCount <= bagCount && coagulant) parts.push(coagulant);
      const addedBag = parts.includes(bag) ? portableToiletUnitUses(bag) : 0;
      const addedCoagulant = parts.includes(coagulant) ? portableToiletUnitUses(coagulant) : 0;
      const uses = Math.min(bagCount + addedBag, coagulantCount + addedCoagulant) - Math.min(bagCount, coagulantCount);
      if (uses > 0) {
        const cost = parts.reduce((sum, item) => sum + Number(item.price), 0);
        if (!selected || cost / Math.min(remaining, uses) < bestPrice) {
          selected = { cost, items: parts, uses, bag: addedBag, coagulant: addedCoagulant };
        }
      }
      if (!selected) return null;
      appendStep(selected.items);
      supplied += selected.uses;
      bagCount += selected.bag;
      coagulantCount += selected.coagulant;
    }

    const estimatedCost = purchaseSteps.reduce((sum, step) => sum + step.quantity * step.unitPrice, 0);
    const componentMap = new Map();
    purchaseSteps.forEach((step) => step.items.forEach((item) => {
      const current = componentMap.get(item.id) || { itemId: item.id, name: item.name, unit: item.unit || '個', quantity: 0, unitPrice: Number(item.price) };
      current.quantity += step.quantity;
      componentMap.set(item.id, current);
    }));
    const components = [...componentMap.values()];
    const singleStep = purchaseSteps.length === 1 ? purchaseSteps[0] : null;
    const singleItem = singleStep?.items.length === 1 ? singleStep.items[0] : null;
    return {
      itemId: components.map((item) => item.itemId).join('+'),
      name: components.map((item) => item.name).join('＋'),
      unit: singleItem ? singleItem.unit || '個' : '組',
      unitPrice: singleStep ? singleStep.unitPrice : estimatedCost / purchaseSteps.reduce((sum, step) => sum + step.quantity, 0),
      quantity: purchaseSteps.reduce((sum, step) => sum + step.quantity, 0),
      estimatedCost,
      components,
      purchaseSteps,
    };
  };
  const resources = definitions.map((resource) => {
    const stocked = resource.stocked ?? available.reduce((sum, item) => {
      const amount = resource.amount(item);
      return amount > 0 ? sum + Math.max(0, Number(item.quantity) || 0) * amount : sum;
    }, 0);
    const missing = Math.max(0, target * resource.daily - stocked);
    const toiletOption = resource.key === 'toilet'
      ? toiletPurchaseOption(priced, missing, counts) || toiletPurchaseOption(historical, missing, counts)
      : null;
    const bestTemplate = (pool) => {
      let best = null;
      let bestTier;
      let bestPrice;
      for (const item of pool) {
        const amount = resource.amount(item);
        if (!(amount > 0)) continue;
        const tier = Number(item.tier) || 3;
        const price = Number(item.price) / amount;
        if (!best || tier < bestTier || (tier === bestTier && price < bestPrice)) {
          best = item;
          bestTier = tier;
          bestPrice = price;
        }
      }
      return best;
    };
    const candidate = toiletOption ? null : bestTemplate(priced) || bestTemplate(historical);
    const purchaseQuantity = candidate && missing > 0 ? Math.ceil(missing / resource.amount(candidate)) : 0;
    const estimatedCost = toiletOption ? toiletOption.estimatedCost : candidate ? purchaseQuantity * Number(candidate.price) : 0;
    const recommendation = toiletOption || (candidate ? { itemId: candidate.id, name: candidate.name, unit: candidate.unit || '個', quantity: purchaseQuantity, unitPrice: Number(candidate.price), estimatedCost } : null);
    return {
      key: resource.key,
      label: resource.label,
      priority: resource.priority,
      currentDays: stocked / resource.daily,
      missing,
      estimatedCost,
      hasPrice: Boolean(recommendation),
      recommendation,
    };
  });
  const totalCost = resources.reduce((sum, item) => sum + item.estimatedCost, 0);
  const purchasePlan = resources.filter((item) => item.missing > 0).sort((a, b) => a.currentDays - b.currentDays || a.priority - b.priority);
  const costComplete = purchasePlan.every((item) => item.hasPrice);
  return applyAnnualBudget({ resources, purchasePlan, totalCost, costComplete, targetDays: target }, annualBudget);
}

// Editing the annual budget only changes affordability, not the packages needed.
export function applyAnnualBudget({ resources, purchasePlan, totalCost, costComplete, targetDays }, annualBudget) {
  const budget = Math.max(0, Number(annualBudget) || 0);
  let remainingAnnualBudget = budget;
  const annualPlan = purchasePlan.map((resource, index) => {
    const recommendation = resource.recommendation;
    let plannedQuantity = 0;
    let plannedCost = 0;
    const plannedComponentMap = new Map();
    if (recommendation?.purchaseSteps) {
      recommendation.purchaseSteps.forEach((step) => {
        const affordable = Math.min(step.quantity, Math.floor((remainingAnnualBudget - plannedCost) / step.unitPrice));
        plannedQuantity += Math.max(0, affordable);
        plannedCost += Math.max(0, affordable) * step.unitPrice;
        if (affordable > 0) step.items.forEach((item) => {
          const current = plannedComponentMap.get(item.id) || { itemId: item.id, name: item.name, unit: item.unit || '個', quantity: 0, unitPrice: Number(item.price) };
          current.quantity += affordable;
          plannedComponentMap.set(item.id, current);
        });
      });
    } else if (recommendation) {
      plannedQuantity = Math.min(recommendation.quantity, Math.floor(remainingAnnualBudget / recommendation.unitPrice));
      plannedCost = plannedQuantity * recommendation.unitPrice;
    }
    remainingAnnualBudget -= plannedCost;
    return { ...resource, order: index + 1, plannedQuantity, plannedCost, plannedComponents: [...plannedComponentMap.values()], deferredQuantity: recommendation ? recommendation.quantity - plannedQuantity : 0 };
  });
  const months = !costComplete ? null : totalCost === 0 ? 0 : budget > 0 ? Math.ceil(totalCost / budget * 12) : null;
  return {
    resources,
    purchasePlan,
    annualPlan,
    totalCost,
    months,
    targetDays,
    annualBudget: budget,
    plannedThisYear: annualPlan.reduce((sum, item) => sum + item.plannedCost, 0),
    remainingAnnualBudget,
    costComplete,
    complete: resources.every((item) => item.currentDays >= targetDays),
  };
}

export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function transactionInsights(transactions = [], now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - 30);
  const upperBound = new Date(now);
  const recent = transactions.filter((entry) => {
    if (entry.voided || !['consume', 'rotate', 'discard'].includes(entry.type)) return false;
    const occurredAt = new Date(entry.at);
    return Number.isFinite(occurredAt.getTime()) && occurredAt >= cutoff && occurredAt <= upperBound;
  });
  const totals = new Map();
  const quantities = new Map();
  for (const entry of recent) {
    totals.set(entry.name, (totals.get(entry.name) || 0) + 1);
    const key = JSON.stringify([entry.productId || entry.name, entry.unit || '']);
    const current = quantities.get(key) || { name: entry.name, unit: entry.unit || '', quantity: 0 };
    current.quantity += Math.abs(Number(entry.quantityDelta) || 0);
    quantities.set(key, current);
  }
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1])[0] || null;
  return {
    consumed30Days: recent.length,
    discarded30Days: recent.filter((entry) => entry.type === 'discard' || entry.reason === '期限切れ・廃棄').length,
    topConsumed: top ? { name: top[0], entries: top[1] } : null,
    quantities: [...quantities.values()],
    entries30Days: recent.length,
  };
}

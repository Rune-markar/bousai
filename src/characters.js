import { essentialPreparednessGates } from './preparedness.js';
import { isDrinkingCookingWater, portableToiletItemKind } from './domain.js';

export const CHARACTERS = [
  { id: 'akane', name: '風守アカネ', short: 'アカネ', disaster: '強風・台風', tone: '元気でおせっかい', color: '#d86b52', mark: '風', image: 'characters/kazemori-akane.webp', imageAlt: '防災ラジオと固定用ロープを持つ風守アカネ' },
  { id: 'yui', name: '水瀬ユイ', short: 'ユイ', disaster: '雨・洪水', tone: '優しく穏やか', color: '#4d91bd', mark: '水', image: 'characters/minase-yui.webp', imageAlt: 'レインポンチョと防水ポーチを持つ水瀬ユイ' },
  { id: 'riko', name: '地下リコ', short: 'リコ', disaster: '地震・避難', tone: '冷静で的確', color: '#6b6b86', mark: '地', image: 'characters/chika-riko.webp', imageAlt: '避難地図と懐中電灯を持つ地下リコ' },
  { id: 'hikari', name: '灯明ひかり', short: 'ひかり', disaster: '停電・備蓄', tone: '明るく前向き', color: '#d99b37', mark: '灯', image: 'characters/tomyo-hikari.webp', imageAlt: 'ランタンを手にほほえむ灯明ひかり' },
  { id: 'noa', name: '雪見ノア', short: 'ノア', disaster: '大雪・低温', tone: '落ち着いた口調', color: '#7e8faa', mark: '雪', image: 'characters/yukimi-noa.webp', imageAlt: '保温シートと水筒を持つ雪見ノア' },
];

// Every notification includes the same stock details, regardless of the sender.
function shortageMessage(item) {
  return `${item.name}（不足${item.shortage}${item.unit}）。補充する数量を確認してください。`;
}

const ADVICE_CATEGORY_PRIORITY = Object.freeze({ water: 0, food: 1, hygiene: 2, light: 3, heat: 4, comfort: 5 });
const RESOURCE_GATES = [
  { key: 'water', category: 'water', name: '飲料・調理用水', daysKey: 'waterDays', matches: (item) => !item.needsVerification && isDrinkingCookingWater(item) && Number(item.volumeMl) > 0, reviewMatches: (item) => item.needsVerification && item.category === 'water' && item.waterPurpose !== 'utility' },
  { key: 'food', category: 'food', name: '食料', daysKey: 'foodDays', matches: (item) => item.category === 'food' && !item.needsVerification && Number(item.foodWeightG) > 0, reviewMatches: (item) => item.needsVerification && item.category === 'food' },
  // A row-level shortage cannot tell whether the missing side is a bag or a
  // coagulant. Keep this advice in safe "days remaining" terms instead of
  // directing the user to buy whichever component row happens to be short.
  { key: 'toilet', category: 'hygiene', name: '携帯トイレ', daysKey: 'toiletDays', matches: () => false, reviewMatches: (item) => item.needsVerification && Boolean(portableToiletItemKind(item)) },
];

function formatMissingDays(days) {
  const missing = Math.ceil(Math.max(0, 3 - (Number(days) || 0)) * 10) / 10;
  return Number.isInteger(missing) ? missing : missing.toFixed(1);
}

function essentialResourceAction(rows, summary) {
  for (const resource of RESOURCE_GATES) {
    const days = Number(summary?.[resource.daysKey]) || 0;
    if (days >= 3) continue;
    const review = rows.find((item) => resource.reviewMatches(item));
    if (review) return { kind: 'review', item: review };
    const row = rows.find((item) => resource.matches(item) && item.shortage > 0);
    if (row) return { kind: 'shortage', item: row };
    return { kind: 'shortage', item: { id: null, name: resource.name, category: resource.category, shortage: formatMissingDays(days), unit: '日分' } };
  }
  return null;
}

export function getCharacter(id) {
  return CHARACTERS.find((character) => character.id === id) || CHARACTERS.find((character) => character.id === 'hikari');
}

export function buildCharacterAdvice(state, summary) {
  const rows = [...(summary?.rows || [])].sort((a, b) => (ADVICE_CATEGORY_PRIORITY[a.category] ?? 6) - (ADVICE_CATEGORY_PRIORITY[b.category] ?? 6) || ({ high: 0, medium: 1, low: 2, ok: 3 }[a.priority] ?? 4) - ({ high: 0, medium: 1, low: 2, ok: 3 }[b.priority] ?? 4));
  const essentialAction = essentialResourceAction(rows, summary);
  if (essentialAction?.kind === 'review') {
    const review = essentialAction.item;
    return { kind: 'data-review', itemId: review.id, text: `${review.name}は登録内容の確認が必要です。補充する前に、実物の期限・分類・用途を確認してください。`, action: '登録内容を確認', page: 'inventory' };
  }
  if (essentialAction?.kind === 'shortage') {
    const shortage = essentialAction.item;
    return { kind: 'shortage', itemId: shortage.id || undefined, text: shortageMessage(shortage), action: '補充計画を見る', page: 'inventory' };
  }

  const essential = essentialPreparednessGates(state, summary);
  // Water/toilet gates are pure quantity gates already handled above. Food
  // also requires the separate "food-fit" real-world composition check.
  const otherGate = essential.gates.find((gate) => !gate.complete && !['water', 'toilet'].includes(gate.key));
  if (otherGate) return { kind: 'safety-check', text: `${otherGate.label}が未確認です。次の操作は「${otherGate.statusLabel}」です。`, action: otherGate.statusLabel, page: otherGate.page };

  const review = rows.find((item) => item.needsVerification);
  if (review) return { kind: 'data-review', itemId: review.id, text: `${review.name}は登録内容の確認が必要です。補充する前に、実物の期限・分類・用途を確認してください。`, action: '登録内容を確認', page: 'inventory' };
  const expired = rows.find((item) => item.isExpired);
  if (expired) return { kind: 'expired', itemId: expired.id, text: `${expired.name}は期限切れです。廃棄・交換を記録してください。`, action: '期限切れを処理する', page: 'inventory' };
  const shortage = rows.find((item) => item.shortage > 0 && !item.needsVerification);
  const expiring = rows.find((item) => item.isExpiring);
  if (shortage) return { kind: 'shortage', itemId: shortage.id, text: shortageMessage(shortage), action: '補充計画を見る', page: 'inventory' };
  if (expiring) return { kind: 'expiry', itemId: expiring.id, text: `${expiring.name}の期限${expiring.expiry ? `（${expiring.expiry}）` : ''}が近づいています。残量を確認してください。`, action: '期限を記録する', page: 'inventory' };
  return { kind: 'ready', text: '現在、補充や期限の確認が必要な品目はありません。', action: 'ロードマップを見る', page: 'roadmap' };
}

export const CONVERSATION_CHOICES = [
  { id: 'done', label: '今日確認する', delta: 2, reply: '確認後に在庫数と期限を更新してください。' },
  { id: 'later', label: '今週中に確認する', delta: 1, reply: '「備蓄カレンダー」で点検日を登録できます。' },
  { id: 'help', label: '確認方法を見る', delta: 1, reply: '「備蓄」で品目を選び、登録した数量と期限を実物と照合してください。' },
];

export function respondToCharacter(state, choiceId) {
  const character = getCharacter(state.selectedCharacter);
  const choice = CONVERSATION_CHOICES.find((item) => item.id === choiceId) || CONVERSATION_CHOICES[2];
  const affinity = { ...(state.characterAffinity || {}) };
  affinity[character.id] = Math.min(100, Math.max(0, Number(affinity[character.id]) || 0) + choice.delta);
  return {
    state: { ...state, characterAffinity: affinity, dialogueLog: [{ id: `${Date.now()}-${choice.id}`, characterId: character.id, choiceId: choice.id, at: new Date().toISOString() }, ...(state.dialogueLog || [])].slice(0, 100) },
    reply: choice.reply,
  };
}

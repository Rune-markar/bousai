import { DISASTER_PREPAREDNESS } from './disasterPreparedness.js';
import { isValidLocalDate } from './domain.js';

export const expiryLabels = Object.freeze({
  'best-before': '賞味期限', 'use-by': '消費期限', replacement: '交換日', unknown: '期限日',
});

export function normalizeExpiryKind(value) {
  return Object.hasOwn(expiryLabels, value) ? value : 'unknown';
}

function publicInformationUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function normalizeDestinations(input = {}) {
  const result = {};
  for (const { id } of DISASTER_PREPAREDNESS) {
    const list = input?.[id];
    if (!Array.isArray(list)) continue;
    const destinations = list.filter((place) => typeof place?.name === 'string' && place.name.trim()).map((place) => ({
      name: place.name.trim(),
      url: publicInformationUrl(place.url),
      checkedAt: isValidLocalDate(place.checkedAt) ? place.checkedAt : '',
    }));
    if (destinations.length) result[id] = destinations;
  }
  return result;
}

export function normalizeFamilyItems(input) {
  const items = new Map();
  for (const value of Array.isArray(input) ? input : []) {
    if (typeof value?.id !== 'string' || !value.id || typeof value.name !== 'string' || !value.name.trim()) continue;
    items.set(value.id, {
      id: value.id,
      name: value.name.trim(),
      ...(typeof value.member === 'string' && value.member.trim() ? { member: value.member.trim().slice(0, 40) } : {}),
      location: String(value.location || ''),
      bag: ['bag-primary', 'bag-secondary'].includes(value.bag) ? value.bag : '',
      checkedAt: isValidLocalDate(value.checkedAt) ? value.checkedAt : '',
      needsPurchase: value.needsPurchase === true,
    });
  }
  return [...items.values()];
}

export function emergencyCardRows(contact, { include = ['places', 'meeting', 'phone', 'note'], hazardId } = {}) {
  const rows = [];
  if (include.includes('places')) {
    const places = normalizeDestinations(contact.destinations);
    for (const { id, name } of DISASTER_PREPAREDNESS) {
      if (hazardId && id !== hazardId) continue;
      for (const place of places[id] || []) {
        rows.push({ label: name + 'の避難候補', value: [place.name, place.url, place.checkedAt && '確認日 ' + place.checkedAt].filter(Boolean).join('\n') });
      }
    }
  }
  for (const [field, label, value] of [
    ['meeting', '家族の集合場所', contact.meetingPlace],
    ['meeting', '従来の避難・集合場所', contact.shelter],
    ['phone', '緊急連絡先', contact.phone],
    ['note', '家族への伝言', contact.note],
  ]) {
    if (include.includes(field) && value?.trim()) rows.push({ label, value });
  }
  return rows;
}

// The old combined field has no hazard or purpose attached. Never assign it
// (or a family meeting point) to a specific disaster during migration.
export function placeSummary(contact = {}, hazard) {
  const places = normalizeDestinations(contact.destinations);
  const meeting = String(contact.meetingPlace || '').trim();
  const legacy = String(contact.shelter || '').trim();
  const rows = emergencyCardRows(contact, { include: ['places', 'meeting'], hazardId: hazard?.id });
  const groups = (hazard ? [hazard] : DISASTER_PREPAREDNESS)
    .filter(({ id }) => places[id]?.length)
    .map(({ id, name }) => name + 'の避難候補：' + places[id].map((p) => p.name).join('、'));
  const common = [meeting && '家族の集合場所：' + meeting, legacy && '従来の避難・集合場所：' + legacy].filter(Boolean);
  const lines = [...groups, ...common];
  return {
    rows,
    brief: groups.length ? groups.join(' ／ ') : meeting ? common[0] : legacy,
    description: hazard ? groups[0] || hazard.name + 'の登録候補：未登録'
      : lines.join(' ／ ') || '集合場所・避難候補：未登録',
  };
}

export function emergencyNoteText(contact, plan, date) {
  const { rows, description } = placeSummary(contact);
  return [
    'そなえメモ（保存済みの緊急メモ）', '出力日：' + date, '名前：' + (contact.name || '未登録'),
    ...emergencyCardRows(contact).map(({ label, value }) => label + '：' + value),
    !contact.phone && '緊急連絡先：未登録',
    '緊急時は身の安全と自治体の指示を優先してください。',
    ...plan.immediate.filter((line) => !rows.length || line !== description),
  ].filter(Boolean).join('\n');
}

import { describe, expect, it } from 'vitest';
import { createDefaultState, normalizeInventoryItem, normalizeState, parseStateData } from './state.js';
import { inventorySummary } from './domain.js';
import { emergencyCardRows } from './householdPlan.js';
import { findInventoryLots } from './inventorySearch.js';
import { applyStocktake } from './stocktake.js';
import { receiveLot, shoppingCandidates } from './shopping.js';
import { essentialPreparednessGates, preparednessProgress } from './preparedness.js';

const today = '2026-12-06';
const lot = (changes = {}) => normalizeInventoryItem({ id: 'lot-a', productId: 'manual:a', name: '携帯食Ａ', location: '玄関', category: 'food', unit: '個', foodWeightG: 450, target: 4, quantity: 1, expiry: '2026-12-20', ...changes });
const withLots = (...inventory) => ({ ...createDefaultState(), inventory });
const summarize = (state) => inventorySummary(state.inventory, state.household, today);

describe('家庭の備えと在庫', () => {
  it('旧期限ラベルや集合場所から用途を推測せず、新しいフィールドもJSONで復元する', () => {
    const old = normalizeState({ schemaVersion: 17, inventory: [lot()], contact: { shelter: '旧登録先' } });
    expect(old.contact).toMatchObject({ shelter: '旧登録先', meetingPlace: '', destinations: {} });
    expect(old.inventory[0].expiryKind).toBe('unknown');
    old.inventory[0].expiryKind = 'best-before';
    old.contact.meetingPlace = '家族集合場所';
    old.contact.destinations = { tsunami: [{ name: '確認した高台', url: 'https://example.org/', checkedAt: today }] };
    old.preparedness.familyItems = [{ id: 'item', name: '予備眼鏡', bag: 'bag-primary', location: '玄関', checkedAt: today, needsPurchase: true }];
    const saved = parseStateData(JSON.stringify(old));
    expect(saved.contact).toEqual(old.contact);
    expect(saved.preparedness.familyItems).toEqual(old.preparedness.familyItems);
    expect(saved.inventory[0].expiryKind).toBe('best-before');
    expect(emergencyCardRows(saved.contact, { include: ['places'], hazardId: 'tsunami' })).toHaveLength(1);
    expect(emergencyCardRows(saved.contact, { include: ['places'], hazardId: 'fire' })).toEqual([]);
  });
  it('消費後は期限と再通知だけを外し、商品目標の不足を保つ', () => {
    const state = withLots(lot({ quantity: 0, rotationReminderDate: today }));
    const summary = summarize(state);
    expect(summary.rows[0]).toMatchObject({ isExpiring: false, isRotationReminderDue: false, shortage: 4 });
    expect(summary.rotationQueue).toEqual([]);
    expect(summary.replenishmentPlan).toHaveLength(1);
  });
  it('保管場所と品名を横断検索し、棚卸しをまとめて反映する', () => {
    const state = withLots(lot(), lot({ id: 'lot-b', productId: 'manual:b', location: '台所' }));
    expect(findInventoryLots(state.inventory, { query: '玄関 携帯食a' }).map((i) => i.id)).toEqual(['lot-a']);
    const count = { id: 'lot-a', productId: 'manual:a', previous: 1, location: '玄関', quantity: 0 };
    const result = applyStocktake(state, [count], today);
    expect(result.inventory[0]).toMatchObject({ quantity: 0, target: 4, lastChecked: today });
    expect(result.transactions[0]).toMatchObject({ quantityDelta: -1, source: 'stocktake' });
    expect(() => applyStocktake(result, [count], today)).toThrow(/再確認/);
    expect(() => applyStocktake(state, [count, { ...count, id: 'gone' }], today)).toThrow();
    expect(state.inventory[0].quantity).toBe(1);
  });
  it('棚卸しした商品ごとに別の保管場所も含めて目標を再配分する', () => {
    const state = withLots(
      lot({ quantity: 4 }),
      lot({ id: 'lot-b', productId: 'manual:b', quantity: 3, target: 3 }),
      lot({ id: 'spare', location: '台所', quantity: 3, target: 0, expiry: '2027-01-01' }),
      lot({ id: 'other', productId: 'manual:c', target: 7 }),
    );
    const counts = state.inventory.slice(0, 2).map(({ id, productId, quantity, location }) => ({
      id, productId, previous: quantity, location, quantity: 1,
    }));
    const result = applyStocktake(state, counts, today);
    expect(result.inventory.map((item) => item.target)).toEqual([1, 3, 3, 7]);
    expect(result.inventory[3]).toBe(state.inventory[3]);
    expect(result.transactions.map((entry) => entry.quantityDelta)).toEqual([-3, -2]);
    expect(state.inventory.map((item) => item.target)).toEqual([4, 3, 0, 7]);
  });
  it('同じ商品への買い足し候補を集約し、購入後に期限別ロット・履歴・依頼を同時に更新する', () => {
    const stock = lot();
    const state = withLots(stock);
    state.preparedness.familyItems = [{ id: 'personal-1', name: stock.name, needsPurchase: true }];
    state.transactions = [{ type: 'rotate', productId: stock.productId, quantityDelta: -1 }];
    const [row] = shoppingCandidates(state, summarize(state));
    expect(row.quantity).toBe(3);
    expect(row.reasons).toEqual(['在庫目標の不足', '消費・廃棄後の買い足し', '家族の必需品']);
    const received = receiveLot(state, { ...stock, expiry: '2027-10-01', quantity: 3, price: 200 }, { today, sourceLot: stock, requests: row.requests, purchased: true, note: '購入' });
    expect(received.inventory).toHaveLength(2);
    expect(received.transactions[0]).toMatchObject({ source: 'shopping', purchaseTotal: 600 });
    expect(received.preparedness.familyItems[0].needsPurchase).toBe(false);
    expect(shoppingCandidates(received, summarize(received))).toEqual([]);
    expect(state.preparedness.familyItems[0].needsPurchase).toBe(true);
  });
  it('4件の住まいの実地点検を共有し、確認を取り消した時も反映する', () => {
    const state = withLots();
    state.preparedness.disasterChecks = { earthquake: ['furniture-brace', 'safe-layout', 'glass', 'bedside'] };
    expect(preparednessProgress(state, summarize(state)).automatic.has('furniture')).toBe(true);
    expect(essentialPreparednessGates(state, summarize(state)).gates.find((g) => g.key === 'home').complete).toBe(true);
    state.preparedness.disasterChecks.earthquake.pop();
    expect(preparednessProgress(state, summarize(state)).automatic.has('furniture')).toBe(false);
  });
});

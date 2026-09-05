import { describe, it, expect } from 'vitest';
import { portableToiletUses, stockpileBudgetProjection, transactionInsights } from './domain.js';
import { autoPackInventory } from './packing.js';
import { normalizeInventoryItem, createDefaultState, normalizeState, storeRecoveryBackup, RECOVERY_KEY_PREFIX, STORAGE_KEY } from './state.js';
import { getLoadout, requiredLoadoutItemIds, updateLoadout, loadoutStatus, updateMedicineApplicability, completeLoadout } from './loadouts.js';
import { inferInventoryCategory } from '../shared/productLookup.mjs';

const today = '2026-09-05';
const toilet = (id, name, quantity, uses, price = 1000) => normalizeInventoryItem({ id, productId: id, name, category: 'hygiene', quantity, unit: '箱', toiletUsesPerUnit: uses, price }, 0);

describe('audit calculation and storage regressions', () => {
  it.each(['unknown', 'heat', 'water', undefined])('does not claim %s food can be eaten immediately', (foodPreparation) => {
    const item = normalizeInventoryItem({ id: 'curry', name: '要加熱 レトルトカレー', category: 'food', quantity: 4, foodWeightG: 200, expiry: '2027-09-05', foodPreparation, note: '加熱してから食べる' }, 0);
    expect(autoPackInventory([item], 'bag-primary', 20, 1, { today }).items).toEqual([]);
    const ready = { ...item, name: 'そのまま食べられるカレー', note: '', foodPreparation: 'ready' };
    expect(autoPackInventory([ready], 'bag-primary', 20, 1, { today }).items[0].quantity).toBe(3);
  });
  it('counts whole boxes and does not multiply registrations already in uses', () => {
    const box = toilet('kit', '携帯トイレ 50回分', 1, 50);
    expect(portableToiletUses([box], today)).toBe(50);
    expect(portableToiletUses([{ ...box, unit: '回分', quantity: 50 }], today)).toBe(50);
    expect(portableToiletUses([{ ...box, expiry: '2026-09-01' }], today)).toBe(0);
    expect(portableToiletUses([toilet('bag', '携帯トイレ 便袋', 1, 50), toilet('coag', 'トイレ 凝固剤', 1, 30)], today)).toBe(30);
  });
  it('prices a missing toilet supply in whole boxes, including component packs', () => {
    const projection = stockpileBudgetProjection([toilet('kit', '携帯トイレ', 0, 50)], 1, 7, 1000, today);
    const row = projection.resources.find((entry) => entry.key === 'toilet');
    expect(row.recommendation).toMatchObject({ quantity: 1, unit: '箱', estimatedCost: 1000 });
    expect(projection.annualPlan.find((entry) => entry.key === 'toilet')).toMatchObject({ plannedQuantity: 1, plannedCost: 1000, deferredQuantity: 0 });
    const nearlyFull = stockpileBudgetProjection([toilet('kit', '携帯トイレ', 0, 50), { ...toilet('single', '携帯トイレ', 34, 1, 25), unit: '回分' }], 1, 7, 25, today);
    expect(nearlyFull.resources.find((entry) => entry.key === 'toilet').recommendation).toMatchObject({ quantity: 1, estimatedCost: 25 });
    const parts = stockpileBudgetProjection([toilet('bag', '携帯トイレ 便袋', 1, 50, 400), toilet('coag', 'トイレ 凝固剤', 0, 30, 300)], 1, 7, 600, today);
    expect(parts.resources.find((entry) => entry.key === 'toilet').recommendation).toMatchObject({ estimatedCost: 600, components: [{ itemId: 'coag', quantity: 2 }] });
  });
  it.each(['Steak', 'Steamed rice', 'Watermelon'])('does not classify embedded English fragments in %s', (product_name) => {
    expect(inferInventoryCategory({ product_name })).toBe('food');
    expect(inferInventoryCategory({ categories_tags: ['en:mineral-waters'] })).toBe('water');
    expect(inferInventoryCategory({ product_name: 'Green tea' })).toBe('comfort');
  });
  it('compares operation counts and keeps different quantity units separate', () => {
    const entries = [{ name: '水', unit: '本', quantityDelta: -2 }, { name: '米', unit: 'g', quantityDelta: -500 }].map((entry) => ({ ...entry, type: 'consume', at: '2026-09-04T00:00:00Z' }));
    expect(transactionInsights(entries, today)).toMatchObject({ entries30Days: 2, consumed30Days: 2, quantities: [{ name: '水', unit: '本', quantity: 2 }, { name: '米', unit: 'g', quantity: 500 }] });
  });
  it('records medication applicability and invalidates it when household size changes', () => {
    const initial = createDefaultState();
    const packed = updateLoadout(initial, 'bag-primary', requiredLoadoutItemIds(getLoadout('bag-primary')).filter((id) => id !== 'medicine'));
    expect(loadoutStatus(packed, 'bag-primary').ready).toBe(false);
    const exempt = normalizeState(updateMedicineApplicability(packed, true));
    expect(exempt.preparedness.medicineNotNeeded).toMatchObject({ reason: 'no-regular-medication', household: initial.household });
    expect(loadoutStatus(exempt, 'bag-primary')).toMatchObject({ ready: true });
    expect(loadoutStatus(exempt, 'bag-primary').packed.has('medicine')).toBe(false);
    expect(completeLoadout(exempt, 'bag-primary').preparedness.completed).toContain('bag-primary');
    expect(loadoutStatus(updateMedicineApplicability(exempt, false), 'bag-primary').ready).toBe(false);
    expect(loadoutStatus({ ...exempt, household: initial.household + 1 }, 'bag-primary').ready).toBe(false);
  });
  it('retains three verified recovery generations, preserving live and unrelated keys', () => {
    const values = new Map([[STORAGE_KEY, 'original'], ['unrelated', 'keep']]);
    const storage = { get length() { return values.size; }, key: (index) => [...values.keys()][index], getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
    let key;
    for (let i = 0; i < 10; i++) key = storeRecoveryBackup(storage, `copy-${i}`, 'before-import');
    expect([...values.keys()].filter((entry) => entry.startsWith(RECOVERY_KEY_PREFIX))).toHaveLength(3);
    expect(values.get(key)).toBe('copy-9');
    expect([...values].filter(([entry]) => entry.startsWith(RECOVERY_KEY_PREFIX)).map(([, value]) => value).sort()).toEqual(['copy-7', 'copy-8', 'copy-9']);
    expect(values.get(STORAGE_KEY)).toBe('original');
    expect(values.get('unrelated')).toBe('keep');
    const before = [...values];
    expect(() => storeRecoveryBackup({ ...storage, setItem: () => { throw new Error('quota'); } }, 'bad')).toThrow('quota');
    expect([...values]).toEqual(before);
  });
});

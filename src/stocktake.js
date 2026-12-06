import { isValidLocalDate, redistributeProductTargets } from './domain.js';
import { createTransaction } from './state.js';

// A count references the snapshot the household actually inspected. A saved
// purchase or edit while the worksheet was open requires a fresh count.
export function applyStocktake(state, counts, today) {
  if (!isValidLocalDate(today) || !Array.isArray(counts) || !counts.length) throw new Error('棚卸しの入力を確認してください');
  const byId = new Map(state.inventory.map((lot) => [lot.id, lot]));
  const replacements = new Map();
  const transactions = [];
  const products = new Set();
  for (const count of counts) {
    const lot = byId.get(count.id);
    if (!lot || lot.quantity !== count.previous || lot.location !== count.location || lot.productId !== count.productId) {
      throw new Error('棚卸し中に在庫が変わりました。現在の在庫で再確認してください');
    }
    if (replacements.has(lot.id) || typeof count.quantity !== 'number' || !Number.isFinite(count.quantity) || count.quantity < 0) {
      throw new Error('実物の数量を確認してください');
    }
    // Quantity confirmation alone cannot validate expiry, composition, etc.
    replacements.set(lot.id, { ...lot, quantity: count.quantity, lastChecked: today });
    products.add(lot.productId);
    transactions.push(createTransaction('verify', lot, count.quantity - lot.quantity, '保管場所で数量を確認', { source: 'stocktake' }));
  }
  let inventory = state.inventory.map((lot) => replacements.get(lot.id) || lot);
  for (const id of products) {
    const target = state.inventory.filter((lot) => lot.productId === id).reduce((sum, lot) => sum + lot.target, 0);
    inventory = redistributeProductTargets(inventory, id, target, today);
  }
  return { ...state, inventory, transactions: [...transactions, ...state.transactions].slice(0, 500) };
}

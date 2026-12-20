import { allocateInventoryTargets, uid } from './domain.js';
import { createTransaction } from './state.js';

function changed(state, inventory, lot, tx, today) {
  return {
    ...state,
    inventory: allocateInventoryTargets(inventory, today, new Set([lot.productId])),
    transactions: [tx, ...state.transactions].slice(0, 500),
  };
}
export function moveStock(state, lot, quantity, place, today, opened = lot.opened) {
  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    quantity > lot.quantity ||
    (!place.trim() && opened === lot.opened)
  )
    throw Error('移動先と数量を確認してください');
  const copy = { ...lot, quantity, location: place.trim(), opened };
  let inventory;
  if (quantity === lot.quantity) inventory = state.inventory.map((r) => (r.id === lot.id ? copy : r));
  else
    inventory = [
      ...state.inventory.map((r) => (r.id === lot.id ? { ...r, quantity: r.quantity - quantity } : r)),
      { ...copy, id: uid(), target: 0 },
    ];
  return changed(
    state,
    inventory,
    lot,
    createTransaction(
      'edit',
      lot,
      0,
      quantity +
        lot.unit +
        ' ' +
        (lot.location || '未登録') +
        ' → ' +
        (place || '未登録') +
        (opened ? ' 開封済み' : ''),
    ),
    today,
  );
}
export function compatible(a, b) {
  return (
    a.id !== b.id &&
    !a.verificationStatus &&
    !b.verificationStatus &&
    [
      'name',
      'brand',
      'packageSize',
      'barcode',
      'tier',
      'packingVolumeMl',
      'location',
      'expiry',
      'expiryMode',
      'expiryKind',
      'opened',
      'unit',
      'price',
      'note',
      'category',
      'foodWeightG',
      'volumeMl',
      'foodPreparation',
      'cookWater',
      'cookWh',
      'cookFuel',
      'purchaseFrom',
      'caseSize',
      'waterPurpose',
      'toiletUsesPerUnit',
      'rotationEnabled',
      'rotationLeadDays',
      'rotationReminderDate',
      'replenishBy',
      'replenishmentPriority',
    ].every((k) => a[k] === b[k])
  );
}
export function mergeStock(s, a, b, today) {
  if (!compatible(a, b)) throw Error('統合できません');
  const distinct = a.productId !== b.productId;
  if (distinct && s.inventory.some((r) => r.id !== b.id && r.productId === b.productId))
    throw Error('同じ商品に他のロットがあります。商品情報を確認してください');
  if (distinct && s.householdTools.shopping.some((r) => r.key === 'stock:' + b.productId))
    throw Error('購入予定を確認してから統合してください');
  const rows = s.inventory
    .filter((r) => r.id !== b.id)
    .map((r) =>
      r.id === a.id
        ? {
            ...r,
            quantity: a.quantity + b.quantity,
            target: a.target + b.target,
            lastChecked: [a.lastChecked, b.lastChecked].sort()[0],
            nextCheck: [a.nextCheck, b.nextCheck].sort()[0],
          }
        : r,
    );
  // Preserve exclusions and past consumption when merging duplicate manual entries.
  const next = distinct
    ? {
        ...s,
        transactions: s.transactions.map((t) =>
          t.productId === b.productId ? { ...t, productId: a.productId } : t,
        ),
        ops: {
          ...s.ops,
          profiles: s.ops.profiles.map((p) =>
            p.productId === b.productId ? { ...p, productId: a.productId } : p,
          ),
        },
      }
    : s;
  return changed(
    next,
    rows,
    a,
    createTransaction('edit', a, 0, '同じロットを統合 ' + b.id + ' ＋' + b.quantity + b.unit),
    today,
  );
}
export function cancelUse(s, tx, today) {
  const lot = s.inventory.find(
    (r) => r.id === tx.itemId && r.productId === tx.productId && r.unit === tx.unit,
  );
  const i = s.transactions.findIndex((t) => t.id === tx.id);
  if (
    !lot ||
    i < 0 ||
    s.transactions[i].voided ||
    !['consume', 'rotate', 'discard'].includes(tx.type) ||
    !(tx.quantityDelta < 0) ||
    s.transactions.slice(0, i).some((t) => t.itemId === tx.itemId && !t.voided && t.source !== 'undo')
  )
    throw Error('その後にロットが変更されています。棚卸しで数量を確認してください');
  const rows = s.inventory.map((r) =>
    r.id === lot.id ? { ...r, quantity: r.quantity - tx.quantityDelta } : r,
  );
  return changed(
    { ...s, transactions: s.transactions.map((t) => (t.id === tx.id ? { ...t, voided: true } : t)) },
    rows,
    lot,
    createTransaction('edit', lot, -tx.quantityDelta, '記録取消 ' + tx.id, { source: 'undo' }),
    today,
  );
}

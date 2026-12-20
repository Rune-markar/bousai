// Unregistered products are placeholders for shopping only. They never enter stock until received.
export const examples = [
  {
    key: 'water',
    name: '飲料水 2L',
    category: 'water',
    unit: '本',
    volumeMl: 2000,
    waterPurpose: 'drinking-cooking',
    price: 120,
  },
  { key: 'food', name: '保存食 150g', category: 'food', unit: '食', foodWeightG: 150, price: 300 },
  { key: 'toilet', name: '携帯トイレ', category: 'hygiene', unit: '箱', toiletUsesPerUnit: 10, price: 800 },
];
export function exampleRow(product, quantity) {
  const { key, ...lot } = product;
  return {
    key: 'plan:' + key,
    name: lot.name,
    unit: lot.unit,
    quantity,
    lot: { ...lot, tier: 1, quantity: 0, target: 0 },
    reasons: ['購入案の仮商品・入庫時に実物を確認'],
    requests: [],
    example: true,
  };
}

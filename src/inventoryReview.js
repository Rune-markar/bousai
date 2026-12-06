import { CATEGORY_META, isValidLocalDate } from './domain.js';

export const lotLabel = (item) => `${item.name}（期限：${item.expiry || (item.expiryMode === 'no-date-confirmed' ? '表示なし確認済み' : '未登録')}・場所：${item.location || '未登録'}・ロット ${item.id}）`;

const sharedProductFieldKeys = [
  'name', 'category', 'waterPurpose', 'tier', 'unit', 'brand', 'packageSize',
  'volumeMl', 'foodWeightG', 'foodPreparation', 'toiletUsesPerUnit', 'packingVolumeMl', 'imageUrl', 'source', 'sourceUrl', 'barcode',
];

export const sharedProductFields = (item) => Object.fromEntries(sharedProductFieldKeys
  .filter((key) => item[key] !== undefined)
  .map((key) => [key, item[key]]));

export const inventoryReviewMessage = (item) => item.verificationReason === 'legacy-sample'
  ? ['この数量は旧版の初期サンプルです', '手元の実物と数量・期限を照合してください。一致しない場合は編集または削除します。']
  : item.verificationReason === 'invalid-expiry'
    ? ['期限データを確認してください', `保存されていた期限「${item.expiry || '空欄'}」は有効な日付ではありません。編集して正しい期限へ直します。`]
    : item.verificationReason === 'unknown-category'
      ? ['分類を確認してください', '読み込んだ分類を判定できません。編集画面で正しい分類を選ぶまで安全計算から除外します。']
      : item.verificationReason === 'ambiguous-water'
        ? ['水の用途を確認してください', '飲料・調理用か生活用水かを編集画面で選ぶまで、3Lの日数計算から除外します。']
        : item.verificationReason === 'missing-expiry'
          ? ['期限または交換日を確認してください', item.category === 'food' ? '期限日を入力するか、実物に期限表示がない食品であることを編集画面で確認するまで、安全計算から除外します。' : '飲料・調理用水は期限または自分で決めた交換日を入力するまで、3Lの日数計算から除外します。']
          : item.verificationReason === 'product-conflict'
            ? ['同じバーコードの登録内容が一致しません', '品名・分類・内容量を実物と照合して編集してください。同じ商品の期限ロットへ共通の内容を反映します。']
        : ['登録内容を確認してください', '実物と登録内容を照合するまで安全計算から除外します。'];

const inventoryReviewFieldsAreValid = (item) => Boolean(CATEGORY_META[item.category])
  && (!item.expiry || isValidLocalDate(item.expiry))
  && (item.category !== 'water' || ['drinking-cooking', 'utility'].includes(item.waterPurpose))
  && (item.category !== 'food' || isValidLocalDate(item.expiry) || item.expiryMode === 'no-date-confirmed')
  && (item.category !== 'water' || item.waterPurpose !== 'drinking-cooking' || isValidLocalDate(item.expiry));

export const canResolveInventoryReview = (item) => item.verificationReason !== 'product-conflict' && inventoryReviewFieldsAreValid(item);

const EDIT_RESOLVABLE_REVIEW_REASONS = new Set(['invalid-expiry', 'unknown-category', 'ambiguous-water', 'missing-expiry', 'product-conflict']);

export const resolveInventoryReviewAfterEdit = (item) => {
  if (!EDIT_RESOLVABLE_REVIEW_REASONS.has(item.verificationReason) || !inventoryReviewFieldsAreValid(item)) return item;
  const { verificationStatus, verificationReason, ...resolved } = item;
  return resolved;
};

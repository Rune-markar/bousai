import { useRef } from 'react';
import { X } from 'lucide-react';
import { useDialogClose } from './useDialogClose.js';

const preparednessBenchmarks = {
  rescue: {
    kicker: 'GOLDEN 72 HOURS',
    title: '命をつなぐ72時間',
    target: '目標：72時間以上',
    description: '72時間は人命救助活動で重視される時間の目安です。家庭備蓄は別の基準として、水・食品などを最低3日、できれば1週間分用意します。',
    note: '備蓄量は安全な在宅避難を保証しません。建物や周囲が危険な場合は、公的情報に従って安全を確保してください。',
  },
  hygiene: {
    kicker: 'TOILET STOCKPILE',
    title: '携帯トイレはまず1週間分',
    target: '目標：1人35回分／週',
    description: '1人1日5回として、まず1週間分を用意します。便袋・凝固剤・処理袋を一組として数え、手指衛生用品は別に確認します。',
    note: '地域の孤立可能性や家族事情に応じて追加してください。携帯トイレの回数と、衛生用品全体の量は分けて管理します。',
  },
};

export function PreparednessBenchmarkDialog({ kind, onClose }) {
  const dialogRef = useRef(null);
  const benchmark = preparednessBenchmarks[kind];
  useDialogClose(onClose, dialogRef);
  return <div className="modal-backdrop benchmark-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section ref={dialogRef} className="modal compact-modal benchmark-dialog" role="dialog" aria-modal="true" aria-labelledby={`benchmark-${kind}-title`}><div className="modal-title"><div><span className="kicker">{benchmark.kicker}</span><h2 id={`benchmark-${kind}-title`}>{benchmark.title}</h2></div><button type="button" aria-label="目安の説明を閉じる" onClick={onClose}><X /></button></div><strong>{benchmark.target}</strong><p>{benchmark.description}</p><small>{benchmark.note}</small></section></div>;
}

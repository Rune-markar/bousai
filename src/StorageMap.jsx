import { useEffect, useRef, useState } from 'react';
import { Camera, MapPin } from 'lucide-react';
import { MAX_PHOTOS, PHOTO_LENGTH, storageGroups } from './householdTools.js';
import { APP_ENVIRONMENT } from './appEnvironment.js';

async function thumbnail(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw new Error('12MB以下のJPEG・PNG・WebPを選んでください。');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    for (const size of [640, 480, 320, 200]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.72);
      if (data.startsWith('data:image/jpeg;') && data.length <= PHOTO_LENGTH) return data;
    }
  } finally {
    bitmap.close();
  }
  throw new Error('画像を小さくしてから選んでください。');
}

export function StorageMap({ state, setState, summary, setModal }) {
  const [error, report] = useState('');
  const [busy, wait] = useState(false);
  const current = useRef(false);
  useEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, []);
  const { photos } = state.householdTools;
  const groups = storageGroups(summary.rows, photos);
  function replace(place, image) {
    setState((old) => {
      const next = old.householdTools.photos.filter((r) => r.place !== place);
      if (image) next.push({ place, image });
      return { ...old, householdTools: { ...old.householdTools, photos: next } };
    });
  }
  async function upload(e, place) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    wait(true);
    report('');
    try {
      const image = await thumbnail(file);
      if (!current.current) return;
      const size = new Blob([JSON.stringify(state)]).size;
      const before = photos.find((r) => r.place === place)?.image.length || 0;
      if (APP_ENVIRONMENT.id === 'personal' && size - before + image.length > 2 * 1024 * 1024 - 2048) {
        throw new Error('保存容量が不足しています。ほかの写真を外してから再度お試しください。');
      }
      replace(place, image);
    } catch (err) {
      report(err instanceof DOMException ? '画像を読み込めません。別の写真を選んでください。' : err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <h1>
        <MapPin />
        保管場所マップ
      </h1>
      <p>
        備蓄品の詳細設定で保管場所を入力すると、場所ごとにまとまります。場所名を変えても写真は元の場所に残ります。
      </p>
      <small>
        写真は縮小して{APP_ENVIRONMENT.id === 'personal' ? '個人用サーバー' : 'このブラウザー'}
        とJSONバックアップに保存します。各場所1枚、合計{MAX_PHOTOS}枚まで。個人情報が写った写真は避けてください。
      </small>
      {error && <p role="alert">{error}</p>}
      {!groups.length && <button onClick={() => setModal('new')}>備蓄品を追加</button>}
      <div className="storage-grid">
        {groups.map(({ place, items, photo }) => (
          <article className="storage-group" key={place}>
            <h3>
              {place || '場所未登録'}　{items.length}件
            </h3>
            {photo && (
              <>
                <img src={photo} alt={place + 'の収納写真'} />
                <button disabled={busy} onClick={() => replace(place, '')}>
                  写真を外す
                </button>
              </>
            )}
            {place && (photo || photos.length < MAX_PHOTOS) && (
              <label>
                <Camera />
                {photo ? '写真を変更' : '写真を登録'}
                <input
                  disabled={busy}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => upload(e, place)}
                />
              </label>
            )}
            {items.map((r) => (
              <button key={r.id} onClick={() => setModal(r)}>
                {r.name}　{r.quantity}
                {r.unit}
                <small>
                  {r.needsVerification ? '要確認' : r.isExpired ? '期限切れ' : r.expiry || '期限未登録'}
                </small>
              </button>
            ))}
          </article>
        ))}
      </div>
    </>
  );
}

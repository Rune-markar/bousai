import { useState } from 'react';
import { localDateKey, uid } from './domain.js';
export function FamilyItems({ state, setState }) {
  const [name, rename] = useState(''),
    [location, locate] = useState(''),
    [bag, assign] = useState('bag-primary');
  const change = (fn) =>
    setState((old) => ({
      ...old,
      preparedness: {
        ...old.preparedness,
        familyItems: fn(old.preparedness.familyItems || []),
      },
    }));
  return (
    <details className="card">
      <summary>家族の必需品・収納確認</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          change((items) => [
            ...items,
            {
              id: uid(),
              name: name.trim(),
              location,
              bag,
              checkedAt: '',
              needsPurchase: false,
            },
          ]);
          rename('');
        }}
      >
        <label>
          必需品名
          <input
            required
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <label>
          保管場所
          <input value={location} onChange={(e) => locate(e.target.value)} />
        </label>
        <label>
          収納先
          <select value={bag} onChange={(e) => assign(e.target.value)}>
            <option value="bag-primary">一次バッグ</option>
            <option value="bag-secondary">二次バッグ</option>
          </select>
        </label>
        <button>追加</button>
      </form>
      {(state.preparedness.familyItems || []).map((item) => (
        <p key={item.id}>
          {item.name} ／ {item.location} ／{' '}
          {item.bag === 'bag-primary' ? '一次' : '二次'}{' '}
          <button
            onClick={() =>
              change((items) =>
                items.map((i) =>
                  i.id === item.id
                    ? { ...i, checkedAt: i.checkedAt ? '' : localDateKey() }
                    : i,
                ),
              )
            }
          >
            {item.checkedAt ? '収納確認済み ' + item.checkedAt : '収納を確認'}
          </button>
          <button
            onClick={() =>
              change((items) =>
                items.map((i) =>
                  i.id === item.id
                    ? { ...i, needsPurchase: !i.needsPurchase }
                    : i,
                ),
              )
            }
          >
            {item.needsPurchase ? '買い物候補から外す' : '買い物候補へ'}
          </button>
          <button
            onClick={() =>
              change((items) => items.filter((i) => i.id !== item.id))
            }
          >
            削除
          </button>
        </p>
      ))}
    </details>
  );
}

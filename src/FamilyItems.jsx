import { useState } from 'react';
import { localDateKey, uid } from './domain.js';
export function FamilyItems({ state, setState }) {
  const [filter, setFilter] = useState('');
  const members = [...new Set((state.preparedness.familyItems || []).map((item) => item.member || '共用'))];
  const [member, setMember] = useState('');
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
    <details className="card family-items">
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
              member: member.trim(),
              location,
              bag,
              checkedAt: '',
              needsPurchase: false,
            },
          ]);
          rename('');
          setFilter('');
        }}
      >
        <label>対象の家族・ペット（任意）<input maxLength={40} value={member} placeholder="例　子ども・祖父・猫" onChange={(e) => setMember(e.target.value)} /></label>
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
      {members.length > 1 && <label>対象で絞り込み
        <select value={members.includes(filter) ? filter : ''} onChange={(e) => setFilter(e.target.value)}>
          <option value="">全員</option>{members.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>}
      {(state.preparedness.familyItems || []).filter((item) => members.length < 2 || !members.includes(filter) || (item.member || '共用') === filter).map((item) => (
        <p key={item.id}>
          <b>{item.member || '共用'}</b>　{item.name} ／ {item.location} ／{' '}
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

import { useState } from 'react';
import { DISASTER_PREPAREDNESS } from './disasterPreparedness.js';
import { emergencyCardRows } from './householdPlan.js';
export function EmergencyFields({ draft, set }) {
  const [kind, choose] = useState('earthquake');
  const places = draft.destinations?.[kind] || [];
  function update(next) {
    set('destinations', { ...draft.destinations, [kind]: next });
  }
  return (
    <fieldset>
      <legend>家族と災害別の避難先</legend>
      <label>
        家族の集合場所
        <input
          value={draft.meetingPlace || ''}
          onChange={(e) => set('meetingPlace', e.target.value)}
        />
      </label>
      <label>
        対象の災害
        <select value={kind} onChange={(e) => choose(e.target.value)}>
          {DISASTER_PREPAREDNESS.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      </label>
      {places.map((place, i) => (
        <fieldset key={i}>
          <legend>候補 {i + 1}</legend>
          {[
            ['name', '避難場所', 'text'],
            ['url', '自治体の確認先', 'url'],
            ['checkedAt', '確認日', 'date'],
          ].map(([key, label, type]) => (
            <label key={key}>
              {label}
              <input
                required={key === 'name'}
                type={type}
                value={place[key] || ''}
                onChange={(e) =>
                  update(
                    places.map((p, index) =>
                      index === i ? { ...p, [key]: e.target.value } : p,
                    ),
                  )
                }
              />
            </label>
          ))}
          <button
            type="button"
            onClick={() => update(places.filter((_, index) => index !== i))}
          >
            候補を削除
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() =>
          update([...places, { name: '', url: '', checkedAt: '' }])
        }
      >
        避難候補を追加
      </button>
    </fieldset>
  );
}
export function EmergencyCard({ contact }) {
  const fields = {
    places: '避難候補',
    meeting: '集合場所',
    phone: '電話',
    note: '伝言',
  };
  const [hazardId, setHazardId] = useState('');
  const [include, select] = useState(Object.keys(fields));
  return (
    <details className="card">
      <summary>緊急カードを印刷・PDF保存</summary>
      <label>
        印刷する避難候補
        <select value={hazardId} onChange={(event) => setHazardId(event.target.value)}>
          <option value="">すべての災害</option>
          {DISASTER_PREPAREDNESS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {Object.entries(fields).map(([id, label]) => (
        <label key={id}>
          <input
            type="checkbox"
            checked={include.includes(id)}
            onChange={(e) =>
              select(
                e.target.checked
                  ? [...include, id]
                  : include.filter((x) => x !== id),
              )
            }
          />
          {label}
        </label>
      ))}
      <div className="print-card">
        <h2>家族の緊急カード</h2>
        {emergencyCardRows(contact, { include, hazardId }).map((r, i) => (
          <p key={i}>
            <b>{r.label}</b>
            <br />
            {r.value}
          </p>
        ))}
      </div>
      <button onClick={() => window.print()}>印刷・PDF保存</button>
    </details>
  );
}

import { useState } from 'react';
import { Field, Bar } from './PlanControls.jsx';
import { isValidLocalDate, uid } from './domain.js';
import { savePlans, replaceBy } from './planState.js';
import { yearOverview, yearTotals, projection } from './annual.js';

const yen = (v) => (v == null ? '未定' : v.toLocaleString() + '円');
const blank = { name: '', amount: 0, saved: 0, monthly: 0, cycle: 0, first: '' };
function Goals({ state, setState, today, setToast }) {
  const { goals } = state.plans;
  const [g, edit] = useState(blank);
  const change = (patch) => edit({ ...g, ...patch });
  const info = goals.map((goal) => projection(goal, today));
  const total = (key) => info.reduce((sum, r) => sum + (r[key] || 0), 0);
  const field = (key, label, max = 1e9) => (
    <Field {...{ label, max }} value={g[key]} onChange={(v) => change({ [key]: v })} />
  );
  function save() {
    const goal = { ...g, name: g.name.trim(), id: g.id || uid() };
    savePlans(setState, (p) => ({ goals: replaceBy(p.goals, 'id', goal) }));
    edit(blank);
    setToast('積立目標を保存しました');
  }
  return (
    <section className="pl-card">
      <h2>積立と買い替え</h2>
      <small>
        初回購入日から指定の周期で、同じ金額で買い替えると仮定します。日付のない目標は合計から除きます。積立残高は手動で更新してください。
      </small>
      {!!goals.length && (
        <>
          <p>
            <b>
              今日からの購入費　5年間 {yen(total('five'))} ／ 10年間 {yen(total('ten'))}
            </b>
          </p>
          {goals.map((goal, i) => (
            <div className="pl-item" key={goal.id}>
              <div className="pl-line">
                <b>{goal.name}</b>
                <span>
                  {yen(goal.saved)} / {yen(goal.amount)}
                </span>
              </div>
              <Bar value={goal.saved} max={goal.amount} />
              <div>
                {!info[i].remaining
                  ? '目標達成'
                  : '残り ' +
                    yen(info[i].remaining) +
                    (goal.monthly ? ' ・ 月' + yen(goal.monthly) + 'であと' + info[i].months + 'か月' : '')}
              </div>
              <small>
                {goal.first || '初回未定'}　{goal.cycle ? goal.cycle + '年ごと' : '初回のみ'} ・ 5年{' '}
                {yen(info[i].five)} ／ 10年 {yen(info[i].ten)}
              </small>
              <div className="pl-actions">
                <button onClick={() => edit(goal)}>残高・設定を編集</button>
                <button
                  className="pl-text"
                  onClick={() => {
                    if (window.confirm(goal.name + 'の積立目標を削除しますか？')) {
                      savePlans(setState, (p) => ({ goals: p.goals.filter((x) => x.id !== goal.id) }));
                      if (g.id === goal.id) edit(blank);
                    }
                  }}
                >
                  削除
                </button>
              </div>
            </div>
          ))}
        </>
      )}
      <h3>{g.id ? '目標を編集' : '目標を追加'}</h3>
      <label>
        品名
        <input
          placeholder="ポータブル電源など"
          maxLength={40}
          value={g.name}
          onChange={(e) => change({ name: e.target.value })}
        />
      </label>
      <div className="pl-fields">
        {field('amount', '購入額（円）')}
        {field('saved', '積立済み（円）')}
        {field('monthly', '月の積立（円）')}
        {field('cycle', '交換周期（年）', 50)}
      </div>
      <label>
        初回購入日（任意）
        <input type="date" value={g.first} onChange={(e) => change({ first: e.target.value })} />
      </label>
      <small>交換周期が0なら初回のみ。年間の備蓄予算とは別に集計します。</small>
      <div className="pl-actions">
        <button
          disabled={
            !g.name.trim() ||
            !g.amount ||
            (!g.id && goals.length >= 50) ||
            !!(g.first && !isValidLocalDate(g.first))
          }
          onClick={save}
        >
          {g.id ? '変更を保存' : '目標を保存'}
        </button>
        {g.id && <button onClick={() => edit(blank)}>キャンセル</button>}
      </div>
    </section>
  );
}

export default function AnnualPlan(ctx) {
  const { state, summary, today, setState, setPage, setToast } = ctx;
  const months = yearOverview(state, summary, today);
  const { estimate, spent, unknown, balance } = yearTotals(state, months);
  const [index, select] = useState(0);
  const m = months[index];
  const [date, when] = useState(today),
    [kind, choose] = useState('点検'),
    [name, what] = useState(''),
    [owner, who] = useState('');
  const { events } = state.ops;
  const update = (events) => setState((s) => ({ ...s, ops: { ...s.ops, events } }));
  const late = events.filter((e) => e.date < today && !e.done);
  const unresolved = [
    ...new Set(
      state.ops.drills
        .filter((d) => d.issue && !d.resolved && !events.some((e) => !e.done && e.name === d.issue))
        .map((d) => d.issue),
    ),
  ];
  const exists = events.some(
    (e) => !e.done && e.date === date && e.name === name.trim() && e.kind === kind,
  );
  const add = () => {
    update([...events, { kind, date, name: name.trim(), owner: owner.trim(), done: false }]);
    what('');
    select(months.findIndex((m) => date.startsWith(m.month)));
    setToast('カレンダーに登録しました');
  };
  return (
    <>
      <section className="pl-score">
        <small>今月から12か月の購入・期限更新見込み</small>
        <strong>{yen(estimate)}</strong>
        <div>
          年間予算 {state.preparedness.annualBudget ? yen(state.preparedness.annualBudget) : '未設定'} ・
          今月購入済 {yen(spent)}
        </div>
        {!!state.preparedness.annualBudget && (
          <b>
            {balance < 0 ? '予算超過 ' : '残り '}
            {yen(Math.abs(balance))}
          </b>
        )}
        <small>購入計画の未完了分と期限が来る在庫の登録単価で集計。金額不明など {unknown}件は除外。</small>
      </section>
      {late.length > 0 && (
        <section className="pl-card">
          <h2>日付が過ぎた登録予定</h2>
          {late.map((e, i) => (
            <div className="pl-line" key={i}>
              <span>
                {e.date} {e.name}
              </span>
              <button
                onClick={() => {
                  update(events.map((r) => (r === e ? { ...e, date: today } : r)));
                  select(0);
                }}
              >
                今日に移す
              </button>
            </div>
          ))}
        </section>
      )}
      <section className="pl-card">
        <h2>月を選んで予定を確認</h2>
        <Field
          label="年間備蓄予算（円）"
          value={state.preparedness.annualBudget}
          max={1e7}
          onChange={(annualBudget) =>
            setState((s) => ({ ...s, preparedness: { ...s.preparedness, annualBudget } }))
          }
        />
        <small>買い物リストの月予算にも反映します。0は未設定です。</small>
        <div className="pl-months">
          {months.map((r, i) => (
            <button
              key={r.month}
              aria-pressed={i === index}
              onClick={() => {
                select(i);
                when(i ? r.month + '-01' : today);
              }}
            >
              <b>{r.month.replace('-', '年')}月</b>
              <span>{yen(r.cost + r.planned)}</span>
              <small>未完了 {r.pending.length}件</small>
            </button>
          ))}
        </div>
        <h3>{m.month} の予定</h3>
        <div>
          購入 {yen(m.planned)} ・ 期限更新 {yen(m.cost)}
        </div>
        {m.items.map((e, i) => (
          <div key={i} className="pl-line">
            <span>
              {e.date.slice(8)}日　{e.kind}　{e.name} {e.owner}
            </span>
            {e.done ? (
              <small>済</small>
            ) : events.includes(e) ? (
              <button onClick={() => update(events.map((r) => (r === e ? { ...e, done: true } : r)))}>
                完了
              </button>
            ) : null}
          </div>
        ))}
        {!m.items.length && <small>まだ予定がありません。</small>}
        <div className="pl-actions">
          <button onClick={() => setPage('calendar', { target: m.month })}>カレンダーで管理</button>
          <button onClick={() => setPage('budget')}>購入計画を作る</button>
        </div>
        <h3>予定を追加</h3>
        {!!unresolved.length && (
          <label>
            防災訓練の未解決の課題
            <select
              value={unresolved.includes(name) ? name : ''}
              onChange={(e) => {
                what(e.target.value);
                choose('点検');
              }}
            >
              <option value="">課題から選ぶ</option>
              {unresolved.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        )}
        <div className="pl-fields">
          <label>
            種類
            <select value={kind} onChange={(e) => choose(e.target.value)}>
              {['点検', '訓練', '見直し', '購入'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            予定日
            <input
              type="date"
              min={today}
              max={
                months.at(-1).month +
                '-' +
                new Date(+months.at(-1).month.slice(0, 4), +months.at(-1).month.slice(-2), 0).getDate()
              }
              value={date}
              onChange={(e) => when(e.target.value)}
            />
          </label>
        </div>
        <label>
          内容
          <input value={name} maxLength={160} onChange={(e) => what(e.target.value)} />
        </label>
        <label>
          担当（任意）
          <input value={owner} maxLength={40} onChange={(e) => who(e.target.value)} />
        </label>
        <button
          disabled={
            exists ||
            events.length >= 200 ||
            !name.trim() ||
            date < today ||
            !isValidLocalDate(date) ||
            !months.some((m) => date.startsWith(m.month))
          }
          onClick={add}
        >
          {exists ? '登録済み' : events.length >= 200 ? '予定は200件まで' : '予定を登録'}
        </button>
      </section>
      <Goals {...ctx} />
    </>
  );
}

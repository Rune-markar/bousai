import { useState } from 'react';
import {
  BedDouble,
  CookingPot,
  Sofa,
  DoorOpen,
  Boxes,
  PlugZap,
  ChevronRight,
  Check,
  Circle,
  CalendarPlus,
} from 'lucide-react';
import { missions, rooms, routeFor, schedule, defer } from './missions.js';
import { savePlans, replaceBy } from './planState.js';
import { Bar } from './PlanControls.jsx';
import { isValidLocalDate } from './domain.js';
import { getLoadout } from './loadouts.js';
import { togglePreparednessTask } from './preparedness.js';
const roomIcons = {
  kitchen: CookingPot,
  living: Sofa,
  door: DoorOpen,
  storage: Boxes,
  electric: PlugZap,
  bed: BedDouble,
};
const labels = {
  plan: '緊急メモ',
  disasters: '災害対策',
  outage: '電力試算',
  pack: 'バッグの試算',
  bags: '避難バッグ',
  storage: '保管場所',
  practice: '防災訓練',
  power: '電力設計',
  budget: '購入の試算',
  inventory: '在庫',
};
function Task({ task: t, ctx, active = false }) {
  const { state, setState, setPage, setToast, today, summary } = ctx;
  const [date, setDate] = useState(today);
  const [owner, setOwner] = useState(t.owner || '');
  const next = t.page || routeFor[t.id];
  const duplicate = state.ops.events.find((e) => !e.done && e.name === t.title);
  const manual = !t.key && !t.auto && !getLoadout(t.id) && t.id !== 'furniture';
  function verify() {
    setState((s) => {
      const nextState = togglePreparednessTask(s, t.id, summary);
      const reviews = nextState.plans.reviews.filter((r) => r.id !== t.id);
      if (!t.done) reviews.push({ id: t.id, date: today });
      return { ...nextState, plans: { ...s.plans, reviews } };
    });
    setToast(t.done ? '確認を取り消しました' : '確認を記録しました　+' + t.xp + ' XP');
  }
  return (
    <details className="pl-task" open={active || undefined}>
      <summary>
        {t.done ? <Check /> : <Circle />}
        <span>
          {t.title}
          <small>
            {t.done ? '確認済み' : t.minutes + '分目安 ・ ' + t.cost}
            {t.xp ? ' ・ ' + t.xp + ' XP' : ''}
          </small>
        </span>
        <ChevronRight />
      </summary>
      <div>
        <p>{t.detail}</p>
        {t.action && <b>{t.action}</b>}
        {t.done && t.last && <small>確認日 {t.last}</small>}
        {t.until && <small>ミッションでは {t.until} まで保留中</small>}
        <div className="pl-actions">
          {t.auto && next === 'budget' && <button onClick={() => setPage('inventory')}>在庫を登録</button>}
          {next && <button onClick={() => setPage(next)}>{labels[next]}を開く</button>}
          {t.key ? (
            <button onClick={() => setPage('review')}>月次点検で記録</button>
          ) : (
            <button onClick={() => setPage('roadmap', { target: t.id })}>達成条件と確認</button>
          )}
          {manual && (
            <button className="pl-primary" onClick={verify}>
              {t.done ? '確認を取り消す' : '実際に確認した'}
            </button>
          )}
        </div>
        {duplicate ? (
          <button onClick={() => setPage('calendar', { target: duplicate.date.slice(0, 7) })}>
            {duplicate.date} の予定を見る
          </button>
        ) : (
          <details>
            <summary>
              <CalendarPlus /> {t.done ? '次の点検を予約' : '予定を決める'}
            </summary>
            <div className="pl-fields">
              <label>
                予定日
                <input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label>
                担当
                <input
                  maxLength={40}
                  value={owner}
                  placeholder="任意"
                  onChange={(e) => setOwner(e.target.value)}
                />
              </label>
            </div>
            <button
              disabled={!isValidLocalDate(date) || date < today || state.ops.events.length >= 200}
              onClick={() => {
                setState((s) => schedule(s, t, date, owner));
                setToast('備蓄カレンダーに登録しました');
              }}
            >
              予定を登録
            </button>
            {state.ops.events.length >= 200 && (
              <p>予定が200件あります。カレンダーの過去の予定を整理してください。</p>
            )}
          </details>
        )}
      </div>
    </details>
  );
}
export function MissionBoard(ctx) {
  const { state, setPage, setState, summary, today } = ctx;
  const { progress, picks, monthly, groups } = missions(state, summary, today);
  const later = [...monthly, ...groups.flatMap((g) => g.tasks)].filter((t) => t.until && !t.done);
  return (
    <>
      <section className="pl-score">
        <div className="pl-line">
          <strong>レベル {progress.level}</strong>
          <b>{progress.xp} XP</b>
        </div>
        <Bar value={progress.totalDone} max={progress.totalTasks} />
        <small>
          ロードマップ {progress.totalDone} / {progress.totalTasks}件 ・ 今月の点検{' '}
          {monthly.filter((t) => t.done).length} / {monthly.length}件
        </small>
      </section>
      <p>着手しやすい項目を選んでください。実際の確認や在庫の登録で進みます。</p>
      {picks.map((t) => (
        <section className="pl-card" key={t.id}>
          <Task task={t} ctx={ctx} active />
          <button
            className="pl-text"
            onClick={() => savePlans(setState, (p) => ({ later: defer(p, t.id, today) }))}
          >
            来週まで保留
          </button>
        </section>
      ))}
      {!picks.length && <p>今取り組める項目は完了しました。</p>}
      {later.length > 0 && (
        <section className="pl-card">
          <h2>保留中</h2>
          {later.map((t) => (
            <div key={t.id} className="pl-line">
              <span>
                {t.title}
                <small>{t.until} に再表示</small>
              </span>
              <button
                onClick={() =>
                  savePlans(setState, (p) => ({ later: p.later.filter((x) => x.id !== t.id) }))
                }
              >
                戻す
              </button>
            </div>
          ))}
        </section>
      )}
      <div className="pl-actions">
        <button onClick={() => setPage('skills')}>優先分野を選ぶ</button>
        <button onClick={() => setPage('calendar')}>予定を確認</button>
      </div>
    </>
  );
}
export function SkillPaths(ctx) {
  const { state, setState, summary, today, setPage } = ctx;
  const { groups, progress } = missions(state, summary, today);
  const [id, select] = useState(state.plans.focus);
  const current = groups.find((g) => g.id === id) || groups[0];
  const priority = state.plans.focus === current.id;
  const next = current.tasks.find((t) => !t.done && !t.until);
  return (
    <>
      <section className="pl-score">
        <div className="pl-line">
          <strong>
            確認済み {progress.totalDone} / {progress.totalTasks}
          </strong>
          <b>{progress.xp} XP</b>
        </div>
        <Bar value={progress.totalDone} max={progress.totalTasks} />
        <small>どの分野からでも始められます。優先した分野からミッションを提案します。</small>
      </section>
      <div className="pl-branches">
        {groups.map((g) => (
          <button key={g.id} aria-pressed={current === g} onClick={() => select(g.id)}>
            <b>{g.name}</b>
            <span>
              {g.tasks.filter((t) => t.done).length}/{g.tasks.length}
            </span>
          </button>
        ))}
      </div>
      <section className="pl-card" key={current.id}>
        <div className="pl-line">
          <h2>{current.name}</h2>
          <button
            aria-pressed={priority}
            onClick={() => savePlans(setState, () => ({ focus: priority ? '' : current.id }))}
          >
            {priority ? '優先を解除' : 'この分野を優先'}
          </button>
        </div>
        {next && <small>次の候補　{next.title}</small>}
        <div className="pl-tree">
          {current.tasks.map((t) => (
            <Task ctx={ctx} key={t.id} task={t} active={next === t} />
          ))}
        </div>
      </section>
      <div className="pl-actions">
        <button onClick={() => setPage('missions')}>ミッションへ</button>
        <button onClick={() => setPage('stockpile-skills')}>品目別の備蓄日数へ</button>
      </div>
    </>
  );
}
export function Rooms(ctx) {
  const { state, summary, today, setPage, setState } = ctx;
  const { get } = missions(state, summary, today);
  const [active, select] = useState('kitchen');
  const places = [...new Set(summary.rows.map((r) => r.location).filter(Boolean))];
  const layout = rooms.map(([id, label, ids]) => {
    const config = state.plans.rooms.find((r) => r.id === id);
    const tasks = ids.map(get);
    const place = config?.place ?? places.find((p) => p.includes(label)) ?? '';
    const stock = place ? summary.rows.filter((r) => r.location === place) : [];
    return {
      id,
      label,
      name: config?.name || label,
      place,
      tasks,
      stock,
      done: tasks.filter((t) => t.done).length,
    };
  });
  const room = layout.find((r) => r.id === active);
  const update = (patch) =>
    savePlans(setState, (p) => ({
      rooms: replaceBy(p.rooms, 'id', {
        id: active,
        name: room.name,
        place: room.place,
        ...p.rooms.find((r) => r.id === active),
        ...patch,
      }),
    }));
  return (
    <>
      <div className="pl-house" aria-label="場所を選択">
        {layout.map((r) => {
          const Icon = roomIcons[r.id];
          return (
            <button key={r.id} aria-pressed={active === r.id} onClick={() => select(r.id)}>
              <Icon />
              <b>{r.name}</b>
              <span>
                確認 {r.done}/{r.tasks.length}
              </span>
              <Bar value={r.done} max={r.tasks.length} />
            </button>
          );
        })}
      </div>
      <section className="pl-card" key={room.id}>
        <h2>{room.name}の確認</h2>
        <small>部屋ごとにロードマップの関連項目を表示します。</small>
        {room.tasks.map((t) => (
          <Task task={t} ctx={ctx} key={t.id} />
        ))}
        <details>
          <summary>部屋名と保管場所を設定</summary>
          <label>
            表示名
            <input
              maxLength={30}
              defaultValue={room.name}
              onBlur={(e) => update({ name: e.target.value.trim() || room.label })}
            />
          </label>
          <label>
            保管場所
            <select value={room.place} onChange={(e) => update({ place: e.target.value })}>
              <option value="">未指定</option>
              {places.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </details>
        <h3>保管品　{room.stock.length}件</h3>
        {room.stock.map((r) => (
          <div className="pl-line" key={r.id}>
            <span>
              {r.name}
              <small>{r.isExpired ? '期限切れ' : r.needsVerification ? '要確認' : r.expiry}</small>
            </span>
            <b>
              {r.quantity}
              {r.unit}
            </b>
          </div>
        ))}
        <button onClick={() => setPage('storage')}>保管場所マップへ</button>
      </section>
    </>
  );
}

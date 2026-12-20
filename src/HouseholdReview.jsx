import { useState } from 'react';
import { ArrowRight, CalendarCheck, Check, Sparkles } from 'lucide-react';
import { monthlyChecks } from './householdTools.js';
import { FamilyShare } from './FamilyShare.jsx';
import { FamilyItems } from './FamilyItems.jsx';

import { seasonTasks } from './insights.js';
import { availableDays } from './operations.js';
function ReviewAssistant({ tasks, summary, state, setPage, today }) {
  const [suggestion, suggest] = useState(null);
  const [busy, wait] = useState(false);
  const [available, enable] = useState(() => !!globalThis.LanguageModel?.availability);
  const usable = availableDays(summary, state.household, {
    powerOff: true,
    waterOff: true,
    profiles: state.ops?.profiles,
  });
  const pending = tasks.filter((t) => !t.done);
  if (usable < state.preparedness.targetDays)
    pending.push({
      key: 'practice',
      page: 'practice',
      title: '停電・断水の献立を確認',
      detail:
        '重量換算で通常 ' +
        summary.foodDays.toFixed(1) +
        '日、停電・断水時 ' +
        usable.toFixed(1) +
        '日。訓練の不足を買い物に反映できます。',
    });
  const missed = state.ops?.drills.filter((d) => d.issue && !d.resolved).length || 0;
  if (missed)
    pending.push({
      key: 'issues',
      page: 'practice',
      title: '訓練の未解決項目を確認',
      detail: '前回までの訓練で残った課題が' + missed + '件あります。',
    });
  const expiring = summary.rows.filter((r) => r.isExpiring && r.quantity > 0).length;
  if (expiring)
    pending.push({
      key: 'rolling',
      page: 'rolling',
      title: '期限順に使う計画を立てる',
      detail: '期限の近い在庫が' + expiring + '件あります。期限順の一覧から確認できます。',
    });
  if (!pending.length) return <p>今月の点検は完了しました。来月も実物を確認しましょう。</p>;
  async function recommend() {
    let session;
    wait(true);
    try {
      const options = {
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
      };
      if ((await globalThis.LanguageModel.availability(options)) !== 'available') {
        throw new Error('On-device model unavailable');
      }
      session = await globalThis.LanguageModel.create(options);
      // Only non-identifying counts and fixed task codes go to the device.
      // Free-form output is never shown or used to change the saved data.
      const answer = await session.prompt(
        'Choose one household review task. inventory = check stock, bag = check personal items, contact = review contact details, season = seasonal checklist, practice = food under power and water outage, issues = unresolved exercises, rolling = use expiring stock. Outage food days: ' +
          usable.toFixed(1) +
          '. Unresolved exercises: ' +
          missed +
          '. ' +
          'Due stock items: ' +
          summary.checkDueCount +
          '. Unusable or unprepared food lots: ' +
          summary.rows.filter(
            (r) => r.category === 'food' && (!r.usableQuantity || r.foodPreparation !== 'ready'),
          ).length +
          '. Expiring items: ' +
          summary.expiringCount +
          '. Contact phone recorded: ' +
          !!state.contact.phone +
          '. Unchecked personal items: ' +
          (state.preparedness.familyItems || []).filter((r) => !r.checkedAt).length +
          '. Reply with exactly one of: ' +
          pending.map((t) => t.key).join(', '),
      );
      const selected = pending.find((t) => t.key === answer.trim());
      if (!selected) throw new Error('No matching task');
      suggest(selected.key);
    } catch {
      enable(false);
      suggest(null);
    } finally {
      session?.destroy?.();
      wait(false);
    }
  }
  const selected = pending.find((t) => t.key === suggestion);
  const next = selected || pending[0];
  return (
    <div className="tool-highlight">
      <b>
        {selected ? '端末AIの提案' : '次の点検'}　{next.title}
      </b>
      <p>{next.key === 'season' ? seasonTasks(summary.rows, today) : next.detail}</p>
      {next.key === 'inventory' && (
        <small>
          根拠　期限間近 {summary.expiringCount}件・点検対象 {summary.checkDueCount}
          件・そのまま食べられる登録食品{' '}
          {
            summary.rows.filter(
              (r) => r.category === 'food' && r.usableQuantity && r.foodPreparation === 'ready',
            ).length
          }
          件
        </small>
      )}
      <button type="button" onClick={() => setPage(next.page)}>
        確認に進む <ArrowRight />
      </button>
      {pending.length > 1 && (
        <details className="ops">
          <summary>ほかの改善候補と根拠</summary>
          {pending
            .filter((t) => t.key !== next.key)
            .map((t) => (
              <p key={t.key}>
                <button onClick={() => setPage(t.page)}>{t.title}</button>　
                {t.key === 'season' ? seasonTasks(summary.rows, today) : t.detail}
              </p>
            ))}
        </details>
      )}
      {available && (
        <button type="button" disabled={busy} onClick={recommend}>
          <Sparkles />
          {busy ? '選択中…' : '端末AIに次の点検を選んでもらう'}
        </button>
      )}
      <small>
        {available
          ? '対応端末では件数・備蓄日数・登録の有無を使います。モデルの追加ダウンロードは行いません。'
          : '端末AIを利用できないため、未完了の項目を順に案内します。'}
      </small>
    </div>
  );
}

export function HouseholdReview({ state, setState, summary, today, setPage }) {
  const tasks = monthlyChecks(state, summary, today);
  function update(key, fields) {
    setState((old) => {
      const { checks } = old.householdTools;
      const entry = { owner: '', date: '', ...checks[key], ...fields };
      return { ...old, householdTools: { ...old.householdTools, checks: { ...checks, [key]: entry } } };
    });
  }
  return (
    <>
      <h1>
        <CalendarCheck />
        {Number(today.slice(5, 7))}月の家族点検　{tasks.filter((t) => t.done).length} / {tasks.length}
      </h1>
      <p>
        毎月、確認をやり直せます。担当は翌月も引き継ぎます。ここでのチェックは実際の在庫や防災力の達成判定を変更しません。
      </p>
      <ReviewAssistant {...{ tasks, summary, state, setPage, today }} />
      {tasks.map((t) => (
        <article className="review-task" key={t.key}>
          <div>
            <h3>{t.title}</h3>
            <small>{t.detail}</small>
          </div>
          <label>
            担当
            <input
              maxLength={40}
              placeholder="共用"
              aria-label={t.title + 'の担当'}
              value={t.owner}
              onChange={(e) => update(t.key, { owner: e.target.value })}
            />
          </label>
          <button
            type="button"
            aria-pressed={t.done}
            onClick={() => update(t.key, { date: t.done ? '' : today })}
          >
            {t.done && <Check />}
            {t.done ? t.date + ' 確認済み' : '点検を記録'}
          </button>
          <button type="button" onClick={() => setPage(t.page)}>
            詳細へ <ArrowRight />
          </button>
        </article>
      ))}
      <FamilyShare
        title={'家族の点検 ' + today}
        lines={tasks.map((t) => (t.done ? '済 ' : '□ ') + t.title + ' ／ ' + (t.owner || '共用'))}
      />
      <FamilyItems state={state} setState={setState} />
    </>
  );
}

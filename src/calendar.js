import { localDateKey, isValidLocalDate } from './domain.js';
import { monthlyChecks } from './householdTools.js';
import { shift } from './operations.js';

export function agenda(state, summary, today) {
  const result = [
    ...state.ops.events,
    ...state.ops.drills.map((d) => ({ ...d, kind: '訓練', name: d.issue || '献立訓練', done: true })),
  ];
  for (const r of summary.rows) {
    if (r.quantity > 0 && r.expiry) result.push({ date: r.expiry, kind: '期限', name: r.name });
    if (r.quantity > 0 && r.nextCheck) result.push({ date: r.nextCheck, kind: '点検', name: r.name });
    if (r.shortage > 0 && r.replenishBy) result.push({ date: r.replenishBy, kind: '購入', name: r.name });
  }
  for (const t of state.transactions)
    if (t.source === 'shopping')
      result.push({ date: localDateKey(t.at), kind: '購入', name: t.name, done: true });
  const last = new Date(today + 'T12:00:00');
  last.setMonth(last.getMonth() + 1, 0);
  for (const t of monthlyChecks(state, summary, today))
    if (!t.done) result.push({ date: localDateKey(last), kind: '点検', name: t.title, owner: t.owner });
  return result.filter((r) => isValidLocalDate(r.date)).sort((a, b) => a.date.localeCompare(b.date));
}
const compact = (d) => d.replaceAll('-', '');
export function calendarText(events, today) {
  // Export only dates and fixed categories. No contact, product or assignee names.
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sonae Memo//JP'];
  const reminders = new Map();
  for (const r of events) {
    if (r.done || !isValidLocalDate(r.date) || r.date < today) continue;
    const kind = ['購入', '点検', '訓練','見直し', '期限'].includes(r.kind) ? r.kind : '予定';
    const date = kind === '期限' ? [today, shift(r.date, -7)].sort()[1] : r.date;
    reminders.set(date + kind, { date, kind });
  }
  const stamp = new Date().toISOString().replaceAll('-', '').replaceAll(':', '').split('.')[0] + 'Z';
  for (const { date, kind, repeat } of [
    ...reminders.values(),
    { date: shift(today, 1), kind: '定期点検', repeat: true },
  ]) {
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + compact(date) + '-' + kind + '@sonae.local',
      'DTSTAMP:' + stamp,
      'DTSTART:' + compact(date) + 'T090000',
      'DURATION:PT15M',
      'SUMMARY:そなえメモ ' + kind,
    );
    if (repeat) lines.push('RRULE:FREQ=WEEKLY');
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:そなえメモを確認',
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  return [...lines, 'END:VCALENDAR', ''].join('\r\n');
}
export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

import { agenda } from './calendar.js';
import { replacement, monthReport } from './insights.js';

export function yearOverview(state, summary, today) {
  const events = agenda(state, summary, today);
  return replacement(summary.rows, today).map((m) => {
    const items = events.filter((e) => e.date.startsWith(m.month));
    const pending = items.filter((e) => !e.done);
    const orders = pending.flatMap((e) => e.purchase?.lines || []);
    const planned = orders.reduce((sum, o) => sum + o.count * o.price, 0);
    // Expiry costs are a live estimate, so do not also add the renewal snapshot from the calendar.
    return {
      ...m,
      items,
      pending,
      planned,
      unknown:
        m.unknown +
        pending.filter((e) => e.kind === '購入' && !e.purchase).length +
        orders.filter((o) => !o.price).length,
    };
  });
}
export function yearTotals(state, months) {
  const { spent, unknown } = monthReport(state, months[0].month);
  const estimate = months.reduce((s, m) => s + m.planned + m.cost, 0);
  return {
    estimate,
    spent,
    unknown: unknown + months.reduce((s, m) => s + m.unknown, 0),
    balance: state.preparedness.annualBudget - estimate - spent,
  };
}

export function projection(goal, today) {
  const remaining = Math.max(0, goal.amount - goal.saved);
  const months = !remaining ? 0 : goal.monthly ? Math.ceil(remaining / goal.monthly) : null;
  // Include the first purchase, then repeat on the entered anniversary.
  const cost = (years) => {
    if (!goal.first) return null;
    const end = String(Number(today.slice(0, 4)) + years) + today.slice(4);
    let total = 0;
    for (let year = +goal.first.slice(0, 4); year <= +end.slice(0, 4); year += goal.cycle) {
      const date = year + goal.first.slice(4);
      if (date >= today && date < end) total += goal.amount;
      if (!goal.cycle) break;
    }
    return total;
  };
  return { remaining, months, five: cost(5), ten: cost(10) };
}

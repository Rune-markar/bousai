// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { PlanPage } from './PlanHub.jsx';
import { createDefaultState, normalizeInventoryItem } from './state.js';
import { inventorySummary } from './domain.js';
const today = '2026-12-20';
beforeEach(() => vi.spyOn(window, 'scrollTo').mockImplementation(() => {}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function Harness({ page, initial = createDefaultState() }) {
  const [state, setState] = useState(initial);
  return (
    <>
      <PlanPage
        {...{
          page,
          state,
          setState,
          today,
          summary: inventorySummary(state.inventory, state.household, today),
          setToast: vi.fn(),
          setPage: vi.fn(),
        }}
      />
      <output data-testid="json">{JSON.stringify(state)}</output>
    </>
  );
}
const read = () => JSON.parse(screen.getByTestId('json').textContent);
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
it('requires confirmation to send a draft to shopping, with no inventory mutation', async () => {
  render(<Harness page="budget" />);
  await screen.findByText('予算内で選ぶ');
  click('予算内で選ぶ');
  click('案Aに保存');
  expect(read().plans.budgets[0].lines).toHaveLength(3);
  click('買い物リストに反映');
  expect(read().householdTools.shopping).toEqual([]);
  click('確定して買い物へ');
  expect(read().householdTools.shopping).toHaveLength(3);
  expect(read().inventory).toHaveLength(0);
});
it('keeps a draft when changing person and prevents double allocation once saved', async () => {
  const initial = createDefaultState();
  initial.inventory = [
    normalizeInventoryItem(
      { id: 'one', category: 'light', name: '小型ライト', unit: '個', quantity: 1 },
      0,
    ),
  ];
  render(<Harness page="pack" initial={initial} />);
  await screen.findByText('家族1');
  click('小型ライトを増やす');
  click('家族2');
  click('小型ライトを増やす');
  click('家族1');
  click('この人のバッグ案を保存');
  click('家族2');
  expect(screen.getByRole('button', { name: 'この人のバッグ案を保存' })).toBeDisabled();
  expect(read().plans.bags).toHaveLength(1);
  expect(read().inventory[0].quantity).toBe(1);
});
it('shares the next task with the selected path and can restore it after deferral', async () => {
  const initial = createDefaultState();
  initial.plans.focus = 'escape';
  render(<Harness page="missions" initial={initial} />);
  await screen.findByText('地域の災害リスクを確認');
  fireEvent.click(screen.getAllByText('来週まで保留')[0]);
  expect(read().plans.later).toEqual([{ id: 'hazard-map', until: '2026-12-27' }]);
  click('戻す');
  expect(read().plans.later).toEqual([]);
  expect(read().preparedness.completed).toEqual([]);
});
it('keeps simulated loads separate from the existing power design', async () => {
  const initial = createDefaultState();
  render(<Harness page="outage" initial={initial} />);
  await screen.findByText('試算を保存');
  fireEvent.click(screen.getByRole('checkbox', { name: '扇風機' }));
  click('試算を保存');
  expect(read().plans.run.plan.devices.fan.quantity).toBe(0);
  expect(read().powerPlan).toEqual(initial.powerPlan);
});

it('keeps sample training independent of actual orders and allows replay', async () => {
  render(<Harness page="simulation" />);
  await screen.findByText('サンプルで練習');
  click('サンプルで練習');
  click('節電を試す');
  click('翌日へ進む');
  click('翌日へ進む');
  click('結果を見る');
  expect(screen.queryByText('追加案を確定して買い物へ')).toBeNull();
  click('記録して終了');
  expect(read().plans.attempts).toHaveLength(1);
  click('この条件を再現');
  expect(read().plans.drill.choices[0].economy).toBe(true);
  expect(read().inventory).toEqual([]);
  expect(read().householdTools.shopping).toEqual([]);
});
it('creates only the selected follow-up and no stock movements', async () => {
  render(<Harness page="simulation" />);
  await screen.findByText('自宅の在庫で開始');
  click('自宅の在庫で開始');
  click('翌日へ進む');
  click('翌日へ進む');
  click('結果を見る');
  click('点検を登録');
  expect(read().ops.events).toHaveLength(1);
  expect(read().householdTools.shopping).toEqual([]);
  click('追加案を確定して買い物へ');
  expect(read().householdTools.shopping.map((r) => r.count)).toEqual([9, 18, 3]);
  expect(read().inventory).toEqual([]);
  expect(screen.queryByText('追加案を確定して買い物へ')).toBeNull();
});
it('keeps a linked appointment open until separately confirmed, without closing future checks', async () => {
  const initial = createDefaultState();
  initial.plans.focus = 'escape';
  initial.ops.events = [today, '2027-01-01'].map((date) => ({
    date,
    taskId: 'hazard-map',
    name: '地域の災害リスクを確認',
    kind: '点検',
    owner: '家族',
    done: false,
  }));
  render(<Harness page="missions" initial={initial} />);
  await screen.findByText('地域の災害リスクを確認');
  fireEvent.click(screen.getAllByText('実際に確認した')[0]);
  expect(read().ops.events.map((e) => e.done)).toEqual([false, false]);
  click(/の予定も完了にする/);
  expect(read().ops.events.map((e) => e.done)).toEqual([true, false]);
});
it('uses the selected month for a new annual appointment', async () => {
  render(<Harness page="annual" />);
  await screen.findByText('予定を追加');
  click(/2027年02月/);
  fireEvent.change(screen.getByLabelText('内容'), { target: { value: '防寒用品' } });
  click('予定を登録');
  expect(read().ops.events[0]).toMatchObject({ date: '2027-02-01', name: '防寒用品', done: false });
});

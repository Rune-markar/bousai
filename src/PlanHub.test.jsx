// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { PlanPage } from './PlanHub.jsx';
import { createDefaultState, normalizeInventoryItem } from './state.js';
import { inventorySummary } from './domain.js';
const today = '2026-12-20';
afterEach(cleanup);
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

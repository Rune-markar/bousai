// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Crisis, OfflineCard } from './Crisis.jsx';
import { HouseholdReview } from './HouseholdReview.jsx';
import { createDefaultState, normalizeInventoryItem, parseStateData } from './state.js';
import { inventorySummary, stockpileBudgetProjection } from './domain.js';
import { receiveLot } from './shopping.js';
import { ShoppingList } from './ShoppingList.jsx';

const today = '2026-12-16';
const setup = () => {
  const state = createDefaultState();
  state.contact.phone = 'TEST-PHONE';
  state.inventory = [
    normalizeInventoryItem({
      id: 'w',
      name: '飲料水 2L',
      category: 'water',
      waterPurpose: 'drinking-cooking',
      volumeMl: 2000,
      price: 100,
      unit: '本',
      quantity: 6,
      target: 3,
      expiry: '2027-03-01',
      location: '秘密の収納場所',
    }),
  ];
  return {
    state,
    summary: inventorySummary(state.inventory, 2, today),
    projection: stockpileBudgetProjection(state.inventory, 2, 7, 0, today),
    today,
  };
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('買い物の担当と購入数を引き継ぎ、共有には選んだ項目だけを含め、入庫時に残数を減らす', () => {
  const props = setup();
  const setState = (update) => {
    props.state = parseStateData(JSON.stringify(update(props.state)));
  };
  const setModal = vi.fn();
  const view = () =>
    render(<ShoppingList {...props} setState={setState} setToast={vi.fn()} setModal={setModal} />);
  const first = view();
  fireEvent.change(screen.getByLabelText('飲料水 2Lの購入数'), { target: { value: '6' } });
  fireEvent.change(screen.getByLabelText('飲料水 2Lの担当'), { target: { value: 'A' } });
  fireEvent.click(screen.getByText('今日の購入数と担当を保存'));
  first.unmount();
  const second = view();
  expect(screen.getByLabelText('飲料水 2Lの購入数')).toHaveValue(6);
  const note = second.container.querySelector('pre');
  expect(note).toHaveTextContent('飲料水 2L 6本 ／ 担当 A');
  expect(note).not.toHaveTextContent(/TEST-PHONE|秘密の収納場所/);
  fireEvent.click(screen.getByText('購入して入庫'));
  const { newLotFrom: sourceLot, shoppingKey } = setModal.mock.calls[0][0];
  const received = receiveLot(
    props.state,
    { ...sourceLot, quantity: 4, expiry: '2027-06-03' },
    { today, sourceLot, shoppingKey, purchased: true },
  );
  expect(received.householdTools.shopping[0].count).toBe(2);
  second.unmount();
  props.today = '2026-12-17';
  view();
  expect(screen.getByLabelText('飲料水 2Lの購入数')).toHaveValue(6);
  expect(screen.getByLabelText("飲料水 2Lの担当")).toHaveValue("A");
});

it('端末AIには個人情報や品名を渡さず、点検コードに限って採用する', async () => {
  const prompt = vi.fn().mockResolvedValue('contact');
  const destroy = vi.fn();
  vi.stubGlobal('LanguageModel', {
    availability: async () => 'available',
    create: async () => ({ prompt, destroy }),
  });
  const go = vi.fn();
  const { container } = render(<HouseholdReview {...setup()} setPage={go} />);
  fireEvent.click(await screen.findByRole('button', { name: /端末AIに/ }));
  const box = within(container.querySelector('.tool-highlight'));
  expect(await box.findByText(/端末AIの提案/)).toHaveTextContent('緊急メモを見直す');
  expect(prompt.mock.calls[0][0]).not.toMatch(/TEST-PHONE|飲料水|秘密の収納場所/);
  expect(destroy).toHaveBeenCalled();
  fireEvent.click(box.getByText('確認に進む'));
  expect(go).toHaveBeenCalledWith('plan');
});

it('応答が点検コード以外なら既存の点検順に戻す', async () => {
  vi.stubGlobal('LanguageModel', {
    availability: async () => 'available',
    create: async () => ({ prompt: async () => 'untrusted-text' }),
  });
  render(<HouseholdReview {...setup()} />);
  fireEvent.click(await screen.findByRole('button', { name: /端末AIに/ }));
  expect(await screen.findByText(/端末AIを利用できない/)).toBeInTheDocument();
  expect(screen.queryByText(/untrusted-text/)).not.toBeInTheDocument();
});

it.each([6, 20, 21])('在庫が%d本に変わっても購入済み4本は再発注せず全数を入庫できる', (quantity) => {
  const props = setup();
  const { state } = props;
  const water = state.inventory[0];
  water.quantity = quantity;
  props.summary = inventorySummary(state.inventory, 2, today);
  props.projection = stockpileBudgetProjection(state.inventory, 2, 7, 0, today);
  state.householdTools.shopping = [{
    key: 'stock:' + water.productId, checked: true, count: 4, owner: 'A', date: today,
    price: 120, expiry: '2028-01-01', store: '店', nextCount: 2, nextPrice: 150,
  }];
  const setState = vi.fn();
  vi.stubGlobal('confirm', () => true);
  const { container } = render(<ShoppingList {...props} setState={setState} setToast={vi.fn()} />);
  expect(screen.getByLabelText('飲料水 2Lの購入数')).toHaveValue(4);
  expect(screen.getByLabelText('飲料水 2Lの購入数')).toBeDisabled();
  const memo = container.querySelector('pre');
  expect(memo).not.toHaveTextContent('飲料水 2L');
  expect(screen.getByText(/未入庫分の金額/)).toHaveTextContent('480円');
  fireEvent.click(screen.getByText(/一括入庫$/, { selector: 'button' }));
  const received = parseStateData(JSON.stringify(setState.mock.calls[0][0](state)));
  expect(received.inventory.at(-1)).toMatchObject({ quantity: 4, expiry: '2028-01-01', price: 120 });
  expect(received.transactions[0]).toMatchObject({ purchaseTotal: 480, store: '店' });
  expect(received.householdTools.shopping).toEqual([{
    key: 'stock:' + water.productId, date: today, count: 2, owner: 'A', price: 150,
  }]);
});

it('緊急時の使用記録は対象を毎回選び、残量ゼロでも次の備蓄を自動選択しない', () => {
  vi.stubGlobal('confirm', () => true);
  const props = setup();
  const { state } = props;
  state.inventory.push({ ...state.inventory[0], id: 'w2', location: '台所' });
  props.summary = inventorySummary(state.inventory, 2, today);
  const setState = vi.fn();
  const view = render(<Crisis {...props} setState={setState} />);
  const submit = screen.getByText('使用を記録して再計算');
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText('使用した備蓄'), { target: { value: 'w' } });
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '6' } });
  fireEvent.click(submit);
  const after = setState.mock.calls[0][0];
  expect(after.inventory.map((r) => r.quantity)).toEqual([0, 6]);
  expect(after.transactions[0]).toMatchObject({ type: 'consume', itemId: 'w', quantityDelta: -6 });
  view.rerender(<Crisis {...props} state={after} summary={inventorySummary(after.inventory, 2, today)} setState={setState} />);
  expect(screen.getByText(/残り0本/)).toBeInTheDocument();
  expect(submit).toBeDisabled();
  expect(screen.getByLabelText('使用した備蓄')).toHaveValue('');
});

it('緊急カードには選択欄だけを保存し、上書き中止時は元の内容を残す', () => {
  localStorage.clear();
  vi.stubGlobal('confirm', () => false);
  const props = setup();
  render(<><OfflineCard /><Crisis {...props} /></>);
  const save = screen.getByText('選んだ情報で端末のカードを上書き');
  fireEvent.click(screen.getByLabelText('連絡先'));
  fireEvent.click(save);
  const saved = screen.getByText('保存済みの緊急カードを開く').closest('details');
  expect(saved).toHaveTextContent('TEST-PHONE');
  expect(saved).not.toHaveTextContent('秘密の収納場所');
  fireEvent.click(screen.getByLabelText('備蓄'));
  fireEvent.click(save);
  expect(saved).not.toHaveTextContent('秘密の収納場所');
  localStorage.clear();
});

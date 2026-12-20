// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

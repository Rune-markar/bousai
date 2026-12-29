// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App.jsx';
import { createDefaultState, normalizeInventoryItem, STORAGE_KEY } from './state.js';

beforeEach(() => { localStorage.clear(); window.history.replaceState({}, '', '#/home'); window.scrollTo = vi.fn(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const seed = () => ({ ...createDefaultState(), onboarding: { completed: true } });
const navigate = (label) => fireEvent.click(within(screen.getByRole('navigation', { name: 'メインナビゲーション' })).getByRole('button', { name: label }));
it('preserves the emergency draft across navigation without saving it prematurely', () => {
  const state = seed();
  render(<App initialState={state} />);
  navigate('緊急メモ');
  fireEvent.click(screen.getByText('緊急メモを編集する'));
  fireEvent.change(screen.getByLabelText('避難・集合場所'), { target: { value: '草稿の集合場所' } });
  navigate('ホーム');
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).contact.shelter).toBe(state.contact.shelter);
  navigate('緊急メモ');
  fireEvent.click(screen.getByText('緊急メモを編集する'));
  expect(screen.getByLabelText('避難・集合場所')).toHaveValue('草稿の集合場所');
  expect(screen.getByText('未保存・画面移動後も草稿を保持')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'この端末に保存' }));
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).contact.shelter).toBe('草稿の集合場所');
  expect(screen.queryByText('未保存・画面移動後も草稿を保持')).not.toBeInTheDocument();
});
it('shows older operations and filters them by name and date', () => {
  const state = seed();
  state.transactions = Array.from({ length: 15 }, (_, index) => ({ id: String(index), name: `履歴品${index}`, unit: '本', quantityDelta: -1, type: 'consume', at: `2026-09-${String(20 - index).padStart(2, '0')}T00:00:00Z` }));
  render(<App initialState={state} />);
  navigate('備蓄');
  fireEvent.click(screen.getByText('消費履歴と傾向'));
  expect(screen.queryByText('履歴品14')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'さらに10件表示' }));
  expect(screen.getByText('履歴品14')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('履歴の品名'), { target: { value: '履歴品14' } });
  expect(screen.getByText('1 / 1件を表示')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('履歴の開始日'), { target: { value: '2026-09-10' } });
  expect(screen.getByText('該当する履歴はありません')).toBeInTheDocument();
});
it('distinguishes identical product lots and preserves shared preparation fields when editing', () => {
  const state = seed();
  state.inventory = [0, 1].map((index) => normalizeInventoryItem({ id: `lot-${index}`, productId: 'shared', name: '保存カレー', category: 'food', quantity: 4, target: 6, foodWeightG: 200, foodPreparation: 'heat', expiry: `${2028 + index}-09-05`, location: index ? '玄関' : '台所' }, index));
  render(<App initialState={state} />);
  navigate('備蓄');
  fireEvent.click(screen.getByRole('button', { name: /食料の備蓄を表示/ }));
  const edit = screen.getByRole('button', { name: /保存カレー.*2029-09-05.*玄関.*を編集/ });
  expect(screen.getByText(/期限：2028-09-05 ・保管場所：台所/)).toBeInTheDocument();
  fireEvent.click(edit);
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByLabelText('食品の調理条件')).toHaveValue('heat');
  fireEvent.change(within(dialog).getByLabelText('食品の調理条件'), { target: { value: 'ready' } });
  fireEvent.submit(dialog.closest('form'));
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  expect(saved.inventory.every((item) => item.foodPreparation === 'ready')).toBe(true);
  expect(saved.inventory.map((item) => item.expiry)).toEqual(['2028-09-05', '2029-09-05']);
});

it('津波のチェックから開いた緊急メモに初動を引き継ぎ、別の画面からは共通案内を表示する', () => {
  render(<App initialState={seed()} />);
  navigate('備えの計画');
  fireEvent.click(screen.getByRole('button', {name:'災害対策'}));
  fireEvent.click(screen.getByRole('button', { name: /^津波/ }));
  navigate('緊急メモ');
  const flow = screen.getByRole('region', { name: '緊急時に確認する順序' });
  expect(flow).toHaveTextContent('津波：強い揺れや長い揺れ');
  expect(flow).toHaveTextContent('津波の登録候補：未登録');
  navigate('ホーム');
  navigate('緊急メモ');
  expect(screen.getByRole('region', { name: '緊急時に確認する順序' })).toHaveTextContent('今いる場所で身の安全を確保し、災害の種類を確認');
});

it.each(['default', 'granted'])('keeps notification visits out of account writes (%s)', (permission) => {
  const initial = createDefaultState();
  const change = vi.fn();
  vi.stubGlobal('Notification', { permission });
  try {
    render(<App initialState={initial} onStateChange={change} />);
    expect(change).toHaveBeenCalledTimes(1);
    expect(change.mock.calls[0][0]).toBe(initial);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    const visit = localStorage.getItem(STORAGE_KEY + '-notification-visit');
    if (permission === 'granted') expect(Date.parse(visit)).toBeGreaterThan(0);
    else expect(visit).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

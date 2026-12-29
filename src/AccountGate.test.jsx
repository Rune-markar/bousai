// @vitest-environment jsdom
import React, { StrictMode, useEffect, useState } from 'react';
import { act, render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultState } from './state.js';
import { AccountWorkspace } from './AccountGate.jsx';
import { AccountTools } from './AccountTools.jsx';
vi.mock('./calendar.js', () => ({download: vi.fn(), calendarText: vi.fn()}));

vi.mock('./App.jsx', () => ({ default: function MockApp({ initialState, onStateChange }) {
  // Mirror App's single effect so a pending mount cannot report stale state after a click.
  const [state, setState] = useState(initialState);
  useEffect(() => { onStateChange(state); }, [state, onStateChange]);
  return <div><p>世帯人数:{state.household}</p><button onClick={() => setState({ ...state, household: 7 })}>編集</button></div>;
} }));
const user = { id: 'a'.repeat(32), name: 'A' };
const draftKey = `sonae-account-draft-${user.id}`;
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('account data synchronization', () => {
  it('saves first state under StrictMode, then serializes edits using the acknowledged revision', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn()
      .mockImplementation((url, options) => Promise.resolve(options.method === 'PUT' ? response({ userId: user.id, revision: JSON.parse(options.body).revision + 1 }) : response({ userId: user.id, revision: 0, state: null })));
    vi.stubGlobal('fetch', fetcher);
    render(<StrictMode><AccountWorkspace user={user} onAuthLost={vi.fn()} /></StrictMode>);
    await act(async () => vi.advanceTimersByTimeAsync(0));
    await act(async () => vi.advanceTimersByTimeAsync(400));
    expect(screen.getByRole('status').textContent).toBe('サーバーに保存済み');
    fireEvent.click(screen.getByText('編集'));
    await act(async () => vi.advanceTimersByTimeAsync(400));
    expect(JSON.parse(sessionStorage.getItem(draftKey)).dirty).toBe(false);
    const writes = fetcher.mock.calls.filter(([, o]) => o.method === 'PUT');
    expect(writes.map(([, o]) => JSON.parse(o.body).revision)).toEqual([0, 1]);
    expect(writes[1][1].headers['X-Sonae-User']).toBe(user.id);
    expect(JSON.parse(writes[1][1].body).state.household).toBe(7);
    expect(localStorage.getItem('sonae-note-state-v1')).toBeNull();
  });
  it('reads legacy server state without writing until the first edit', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ userId: user.id, revision: 2, state: { ...createDefaultState(), schemaVersion: 17, contact: { shelter: '旧避難先' } } }));
    vi.stubGlobal('fetch', fetcher);
    render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
    await screen.findByText('編集');
    const saved = JSON.parse(sessionStorage.getItem(draftKey));
    expect(saved.state.schemaVersion).toBe(createDefaultState().schemaVersion);
    expect(saved.state.contact).toMatchObject({ shelter: '旧避難先', meetingPlace: '', destinations: {} });
    expect(saved.dirty).toBe(false);
    expect(fetcher.mock.calls.some(([, options]) => options.method === 'PUT')).toBe(false);
  });
  it('keeps unsent edits when the server reports a revision conflict', async () => {
    vi.stubGlobal('fetch', vi.fn((url, options) => Promise.resolve(options.method === 'PUT' ? response({ error: 'revision_conflict' }, 409) : response({ userId: user.id, revision: 3, state: createDefaultState() }))));
    render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
    fireEvent.click(await screen.findByText('編集'));
    await screen.findByText('別端末の変更と競合しました。このタブの変更を保存してからサーバーのデータを読み直してください。');
    expect(JSON.parse(sessionStorage.getItem(draftKey))).toMatchObject({
      dirty: true, revision: 3, state: { household: 7 },
    });
    expect(screen.getByText('サーバーのデータを開く').disabled).toBe(true);
  });
  it('clears the saved tab copy when leaving but retains unsent edits', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ userId: user.id, revision: 2, state: createDefaultState() })));
    const first = render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
    await screen.findByText('編集');
    first.unmount();
    expect(sessionStorage.getItem(draftKey)).toBeNull();
    const second = render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
    fireEvent.click(await screen.findByText('編集'));
    second.unmount();
    expect(JSON.parse(sessionStorage.getItem(draftKey))).toMatchObject({ dirty: true, state: { household: 7 } });
  });
  it('explains the size limit without dropping the draft or reporting success', async () => {
    vi.stubGlobal('fetch', vi.fn((url, options) => Promise.resolve(options.method === 'PUT' ? response({ error: 'body_too_large' }, 413) : response({ userId: user.id, revision: 1, state: createDefaultState() }))));
    render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
    fireEvent.click(await screen.findByText('編集'));
    await screen.findByText(/保存できる容量/);
    expect(screen.getByText('このタブの変更を保存')).toBeTruthy();
    expect(JSON.parse(sessionStorage.getItem(draftKey)).dirty).toBe(true);
  });
  it('does not mount stale drafts or overwrite newer server data on reload', async () => {
    sessionStorage.setItem(draftKey, JSON.stringify({ revision: 1, dirty: true, state: { ...createDefaultState(), household: 9 } }));
    const fetcher = vi.fn().mockResolvedValue(response({ userId: user.id, revision: 2, state: createDefaultState() })); vi.stubGlobal('fetch', fetcher);
    render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
    await screen.findByText(/別端末に新しい保存があります/);
    expect(screen.queryByText('編集')).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(draftKey)).state.household).toBe(9);
    expect(fetcher.mock.calls.some(([, o]) => o.method === 'PUT')).toBe(false);
  });
  it.each([{}, { revision: 4 }, { revision: 4, userId: user.id, state: null },
    { revision: 3, userId: 'b'.repeat(32), state: createDefaultState() }])(
    'does not open an empty account or write after an invalid data response %#', async (data) => {
      const fetcher = vi.fn().mockResolvedValue(response(data));
      vi.stubGlobal('fetch', fetcher);
      render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
      await screen.findByText(/データを読み込めません/);
      expect(screen.queryByText('編集')).toBeNull();
      expect(sessionStorage.getItem(draftKey)).toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );
  it.each([{}, { userId: user.id, revision: 3 }, { userId: 'b'.repeat(32), revision: 4 }])(
    'retains the dirty draft until the server confirms this account and the next revision %#', async (data) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ userId: user.id, revision: 3, state: createDefaultState() }))
        .mockResolvedValue(response(data)));
      render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
      fireEvent.click(await screen.findByText('編集'));
      await screen.findByText(/サーバーに未送信/);
      expect(JSON.parse(sessionStorage.getItem(draftKey))).toMatchObject({ revision: 3, dirty: true, state: { household: 7 } });
    },
  );
  it('resends the latest draft on reconnect but stops at a revision conflict', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ userId: user.id, revision: 3, state: createDefaultState() }))
      .mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(response({ error: 'revision_conflict' }, 409));
    vi.stubGlobal('fetch', fetcher);
    render(<AccountWorkspace user={user} onAuthLost={vi.fn()} />);
    fireEvent.click(await screen.findByText('編集'));
    await screen.findByText(/サーバーに未送信/);
    fireEvent(window, new Event('online'));
    await screen.findByText(/別端末の変更と競合/);
    fireEvent(window, new Event('online'));
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(JSON.parse(fetcher.mock.calls[2][1].body)).toMatchObject({ revision: 3, state: { household: 7 } });
  });
  it('never loads another account draft and rejects a changed session', async () => {
    sessionStorage.setItem('sonae-account-draft-' + 'b'.repeat(32), JSON.stringify({ revision: 0, dirty: true, state: { ...createDefaultState(), household: 9 } }));
    const lost = vi.fn(); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: 'account_changed' }, 409)));
    render(<AccountWorkspace user={user} onAuthLost={lost} />);
    await waitFor(() => expect(lost).toHaveBeenCalledOnce());
    expect(screen.queryByText('編集')).toBeNull();
  });
});

it('requires a fresh export if an edit occurs while loading a backup', async () => {
  const snapshot = { current: { revision: 3, state: createDefaultState(), dirty: false } };
  let finish;
  const request = vi.fn(async (path, { body }) => {
    if (path === 'family') return { group: null };
    if (JSON.parse(body).action === 'backup') return new Promise((resolve) => { finish = resolve; });
    return { keys: [], devices: [], backups: [{ revision: 2, updatedAt: '2026-12-01' }] };
  });
  vi.stubGlobal('confirm', vi.fn(() => true));
  render(<AccountTools request={request} user={user} snapshot={snapshot} />);
  fireEvent.click(screen.getByText('家族共有・アカウント管理'));
  fireEvent.click(await screen.findByText('個人データを出力'));
  fireEvent.click(screen.getByText('復元'));
  expect(finish).toBeTypeOf('function');
  snapshot.current = { ...snapshot.current, revision: 4 };
  await act(async () => { finish({ state: createDefaultState() }); });
  expect(screen.getByText('復元').disabled).toBe(true);
  expect(screen.getByText('退会する').disabled).toBe(true);
  expect(window.confirm).not.toHaveBeenCalled();
  expect(request.mock.calls.some(([path]) => path === 'data')).toBe(false);
});

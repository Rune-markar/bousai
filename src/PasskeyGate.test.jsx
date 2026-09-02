// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PasskeyGate from './PasskeyGate.jsx';

vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: () => true,
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PasskeyGate', () => {
  it('does not gate the public demo environment', () => {
    render(<PasskeyGate enabled={false}><div>デモ本体</div></PasskeyGate>);
    expect(screen.getByText('デモ本体')).toBeInTheDocument();
  });

  it('keeps personal data unmounted until a passkey is configured and verified', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ enabled: true, configured: false, authenticated: false, bootstrapRequiresSecret: false }),
    }));
    render(<PasskeyGate enabled><div>個人データ</div></PasskeyGate>);

    await waitFor(() => expect(screen.getByRole('heading', { name: '個人管理をはじめる' })).toBeInTheDocument());
    expect(screen.queryByText('個人データ')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'パスキーを登録' })).toBeEnabled();
  });
});

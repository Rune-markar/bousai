import { spawnSync } from 'node:child_process';
import { it, expect } from 'vitest';
it.each([
  '',
  'sonae-memo-personal.other.workers.dev',
  'https://sonae-memo-personal.rune-markar.workers.dev/',
])('refuses unexpected personal deployment domain %s before launching any command', (domain) => {
  const result = spawnSync(process.execPath, ['scripts/publish-personal.mjs'], {
    encoding: 'utf8',
    env: { PATH: '', SONAE_DOMAIN: domain, REMOTE_HOST_ROLE: 'cloudflare-publisher' },
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('PASSKEY_ORIGIN');
});

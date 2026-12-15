import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const target = new URL(process.argv[2] || 'http://localhost:4175/');
const local = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
assert(target.protocol === 'https:' || (local && target.protocol === 'http:'), 'HTTPS required');
assert(!target.username && !target.password && !target.search && !target.hash && target.pathname === '/', 'Use the site origin only');

async function check(path, expected = 200) {
  const response = await fetch(new URL(path, target), { redirect: 'error', signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, expected, path + ' HTTP status');
  if (path.startsWith('/api/account/')) assert.match(response.headers.get('cache-control') || '', /no-store/);
  return response;
}

const status = await (await check('/api/account/status')).json();
assert(status.user === null && status.expiresAt === 0, 'Unexpected anonymous status');
await check('/api/account/data', 401);
const access = await (await check('/api/access-info')).json();
if (!local) assert.equal(access.primary, target.href, 'Wrong QR target');
const manifest = await (await check('/manifest.webmanifest')).json();
assert.equal(manifest.id, '/?app-environment=personal');
const html = await (await check('/')).text();
const script = html.match(/<script[^>]+src="(\/assets\/index-[^"]+\.js)"/)?.[1];
assert(script, 'Missing application bundle');
await check(script);
await check('/sw.js');
if (process.argv.includes('--match-build')) {
  const built = await readFile('dist-personal/index.html', 'utf8');
  assert(built.includes('src="' + script + '"'), 'Unexpected build on server');
}
console.log('個人用サイトを確認しました。未認証時の状態・データ保護・アクセス先・PWA・画面ファイル', script);

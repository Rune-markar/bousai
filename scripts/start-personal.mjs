import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createAppServer } from '../server.mjs';

const raw = process.env.PASSKEY_ORIGIN;
let origin;
try {
  const parsed = new URL(raw);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if ((!loopback && parsed.protocol !== 'https:') || !['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) throw new Error();
  origin = parsed.origin;
} catch {
  console.error('PASSKEY_ORIGIN に個人用サイトのHTTPSオリジンを設定してください。'); process.exit(1);
}
const root = resolve('dist-personal');
if (!existsSync(resolve(root, 'index.html'))) { console.error('先に npm run build:personal を実行してください。'); process.exit(1); }
process.env.PUBLIC_URL = origin;
const port = Number(process.env.PORT || 4175);
const host = process.env.HOST || '127.0.0.1';
createAppServer({ root, accountMode: true, accountOptions: { origin } }).listen(port, host, () => console.log(`そなえメモ 個人用: ${origin} (listen ${host}:${port})`));

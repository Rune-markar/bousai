import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

const config = 'wrangler.personal.jsonc';
const worker = JSON.parse(readFileSync(config, 'utf8'));
const domain = process.env.SONAE_DOMAIN;
if (
  domain !== 'sonae-memo-personal.rune-markar.workers.dev' ||
  worker.name !== 'sonae-memo-personal' ||
  worker.vars?.PASSKEY_ORIGIN !== 'https://' + domain
) {
  console.error('SONAE_DOMAIN、Worker名、PASSKEY_ORIGINを既存の個人用サイトと照合してください。');
  process.exit(1);
}
if (process.env.REMOTE_HOST_ROLE !== 'cloudflare-publisher' || process.argv.length > 2) {
  console.error('cloudflare-publisher で引数なしで実行してください。');
  process.exit(1);
}
function run(cmd, ...args) {
  const result = spawnSync(cmd, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
run('npm', 'run', 'remote:guard-deploy');
run('npm', 'run', 'build:personal');
const deploy = [
  '--yes',
  'wrangler@4.171.0',
  'deploy',
  '-c',
  config,
  '--var',
  'PASSKEY_ORIGIN:' + worker.vars.PASSKEY_ORIGIN,
];
run('npx', ...deploy, '--dry-run');
run('npx', ...deploy);
for (let i = 0; i < 4; i++) {
  if (
    spawnSync('npm', ['run', 'check:personal', '--', worker.vars.PASSKEY_ORIGIN + '/', '--match-build'], {
      stdio: 'inherit',
    }).status === 0
  )
    process.exit(0);
  if (i < 3) await wait(5000);
}
console.error('配備後の照合が完了していません。再配備の前に公開状況を確認してください。');
process.exit(1);

const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const ctx = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 375, height: 812 },
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(String(e));
    console.log(String(e));
  });
  p.on('dialog', (d) => d.accept());
  const btn = (name) => p.getByRole('button', { name, exact: true }),
    click = async (name) => {
      console.log(name);
      await btn(name).click();
    };
  const state = async () => p.evaluate(() => JSON.parse(localStorage.getItem('sonae-note-demo-state-v1')));
  const width = async (name) => {
    for (const w of [320, 1280, 375]) {
      await p.setViewportSize({ width: w, height: w === 320 ? 700 : 812 });
      await p.waitForTimeout(150);
      const sizes = await p.evaluate(() => [
        innerWidth,
        document.documentElement.scrollWidth,
        ...Array.from(document.querySelectorAll('main,.shopping-list,.emergency,.account-sync')).map(
          (el) => el.scrollWidth - el.clientWidth,
        ),
      ]);
      console.log(name, sizes);
      assert.equal(sizes[0], sizes[1]);
      assert.ok(sizes.slice(2).every((x) => x <= 1));
    }
  };
  const { createAppServer } = await import('../server.mjs');
  const fs = require('fs'),
    directory = fs.mkdtempSync('/tmp/sonae30-accounts-');
  const origin = 'http://localhost:14575';
  const server = createAppServer({
    root: 'dist-personal',
    accountMode: true,
    accountOptions: { origin, directory },
  });
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(14575, '127.0.0.1', resolve));
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    let previous;
    p.on('request', req => {
      if (!req.url().endsWith('/api/account/data') || req.method() !== 'PUT') return;
      const {revision,state} = req.postDataJSON();
      const fields = Object.keys(state).filter(k => JSON.stringify(previous?.[k]) !== JSON.stringify(state[k]));
      console.log('PUT revision',revision,'changed fields',previous ? fields.join(',') : 'initial');
      previous = state;
    });
    await p.goto(origin);
    await click('はじめての方 · 新規登録');
    await p.getByLabel('表示名').fill('検証用');
    await click('パスキーで新規登録');
    await click('復旧コードを保存');
    await click('自分のページへ');
    await click('次へ');
    await click('次へ');
    await p.getByLabel('家族の集合場所').fill('検証場所');
    await click('初期設定を完了');
    await p.getByText('サーバーに保存済み', { exact: true }).waitFor();
    await click('緊急モード');
    await p.getByLabel('避難先・集合場所', { exact: true }).check();
    await click('選んだ情報で端末のカードを上書き');
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await click('備蓄');
    await click('備蓄品を追加');
    await click('飲料水 2L');
    await p.getByLabel('在庫数', { exact: true }).fill('6');
    await p.locator('.essential-expiry-confirmation input[type=date]').fill('2028-01-01');
    await ctx.setOffline(true);
    await click('保存する');
    await p.getByText(/サーバーに未送信/).waitFor();
    await width('unsent');
    await ctx.setOffline(false);
    await p.getByText('サーバーに保存済み', { exact: true }).waitFor();
    const data = async (page) =>
      page.evaluate(async () => {
        const { user } = await (await fetch('/api/account/status')).json();
        const r = await (await fetch('/api/account/data', { headers: { 'X-Sonae-User': user.id } })).json();
        return [r.revision, r.state.inventory.map((x) => x.quantity)];
      });
    const [rev, qty] = await data(p);
    assert.deepEqual(qty, [6]);
    console.log('reconnected', rev, qty);
    await p.reload();
    await p.getByText('サーバーに保存済み', { exact: true }).waitFor();
    await p.waitForTimeout(1200);
    console.log('after refresh',await data(p));
    assert.deepEqual(await data(p), [rev, [6]]);
    const other = await ctx.newPage();
    await other.goto(origin);
    await other.getByText('サーバーに保存済み', { exact: true }).waitFor();
    await other.waitForTimeout(1000);
    assert.deepEqual(await data(other), [rev, [6]]);
    await other.close();
    console.log('second tab left the revision unchanged');
    await click('ホーム');
    await click('緊急モード');
    await p.locator('select[name=lot]').selectOption({ index: 1 });
    await click('使用を記録して再計算');
    await p.getByText('サーバーに保存済み', { exact: true }).waitFor();
    console.log('after consume',await data(p));
    assert.deepEqual(await data(p),[rev+1,[5]]);
    await click('ログアウト');
    await btn('パスキーでログイン').waitFor();
    await ctx.setOffline(true);
    await p.reload();
    await p.getByText('保存済みの緊急カードを開く').click();
    assert.ok((await p.locator('.offline-card').innerText()).includes('検証場所'));
    assert.equal(await p.locator('.app-shell').count(), 0);
    await ctx.setOffline(false);
    await click('パスキーでログイン');
    await p.getByText('サーバーに保存済み', { exact: true }).waitFor();
    await p.waitForTimeout(1200);
    console.log('after login',await data(p));
    assert.deepEqual(await data(p), [rev + 1, [5]]);
    assert.deepEqual(errors, []);
    console.log('personal OK');
  } catch (e) {
    console.log('personal check failed', e.message.split('\n')[0].slice(0, 140));
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
})();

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
  try {
    const demo = 'https://rune-markar.github.io/bousai/';
    const personal = 'https://sonae-memo-personal.rune-markar.workers.dev/';
    await p.goto(demo);
    const checkAsset = async (expected) => {
      const bundle = await p.locator('script[type="module"][src]').first().getAttribute('src');
      console.log('served bundle', bundle);
      assert.equal(bundle.split('/').at(-1), expected);
    };
    await checkAsset('index-JPEiiqdD.js');
    await p.getByRole('link', { name: '個人用を開く' }).click();
    await p.waitForURL(personal);
    await btn('パスキーでログイン').waitFor();
    assert.equal(await p.locator('.app-shell').count(), 0);
    await checkAsset(process.env.PERSONAL_SCRIPT);
    await width('personal-login');
    assert.equal((await ctx.request.get(personal + 'api/account/data')).status(), 401);
    console.log('production login and anonymous data denial OK');
    await p.goto(demo);
    assert.equal(
      await p.getByRole('link', { name: '個人用を開く' }).getAttribute('href'),
      'https://sonae-memo-personal.rune-markar.workers.dev/',
    );
    await click('次へ');
    await click('次へ');
    await p.getByLabel('家族の集合場所').fill('検証広場');
    await p.getByLabel('緊急連絡先').fill('000-000-000');
    await click('初期設定を完了');
    await click('備蓄');
    await click('備蓄品を追加');
    await click('飲料水 2L');
    await p.getByLabel('在庫数', { exact: true }).fill('6');
    await p.locator('.essential-expiry-confirmation input[type=date]').fill('2028-01-01');
    await click('保存する');
    await click('買い物');
    await p.getByLabel('飲料水 2Lの購入数').fill('4');
    await p.getByLabel('購入済み', { exact: true }).check();
    await p.getByLabel('新しい期限').fill('2029-01-01');
    await p.getByLabel('購入単価', { exact: true }).fill('120');
    await p.getByLabel('購入店', { exact: true }).fill('検証店');
    await click('棚卸し');
    await p.getByPlaceholder('確認した数量').fill('21');
    await click('確認した数量を保存');
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('sonae-note-demo-state-v1')).inventory[0].quantity === 21,
    );
    await p.reload();
    await click('買い物');
    assert.equal(await p.getByLabel('飲料水 2Lの購入数').inputValue(), '4');
    assert.ok(!(await p.locator('.family-share pre').first().textContent()).includes('飲料水 2L'));
    await width('receipt');
    await click('個別に入庫');
    assert.equal(
      await p.locator('.essential-expiry-confirmation input[type=date]').inputValue(),
      '2029-01-01',
    );
    await click('キャンセル');
    await click('購入済み 1件を一括入庫');
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('sonae-note-demo-state-v1')).inventory.length === 2,
    );
    const received = await state();
    assert.equal(received.transactions[0].purchaseTotal, 480);
    assert.deepEqual(
      received.inventory.map((r) => r.quantity),
      [21, 4],
    );
    console.log('stocktake and receipt OK');
    await click('ホーム');
    await click('緊急モード');
    await width('crisis');
    await p.getByLabel('避難先・集合場所', { exact: true }).check();
    await click('選んだ情報で端末のカードを上書き');
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await p.reload();
    await p.locator('.offline-card summary').first().click();
    assert.match(await p.locator('.offline-card').first().innerText(), /検証広場/);
    assert.doesNotMatch(await p.locator('.offline-card').first().innerText(), /000-000/);
    await p.locator('select[name=lot]').selectOption(received.inventory[1].id);
    await p.locator('input[name=amount]').fill('4');
    await click('使用を記録して再計算');
    await p.getByText(/残り0本/).waitFor();
    assert.ok(await btn('使用を記録して再計算').isDisabled());
    await p.reload();
    await p.locator('select[name=lot]').waitFor();
    assert.deepEqual(
      (await state()).inventory.map((r) => r.quantity),
      [21, 0],
    );
    await click('備蓄');
    await click('履歴');
    await click('記録を取り消す');
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('sonae-note-demo-state-v1')).inventory[1].quantity === 4,
    );
    console.log('offline emergency and undo OK');
    await ctx.setOffline(false);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log('error', e.message, (await p.locator('body').innerText()).slice(-850));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();

// Read-only checks against a deployed EAR. No request interception or role injection.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const root = new URL(process.env.UI_ORIGIN || 'http://127.0.0.1:18380/concordia/');
const endpoint = new URL('api/v1', root);
async function call(operation, status = 200) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Concordia': '1' },
    body: JSON.stringify({ operation, data: {} }),
  });
  assert.equal(res.status, status, operation);
  return res.json();
}
(async () => {
  assert.equal((await call('auth.session')).status, 'ANONYMOUS');
  for (const op of [
    'profile.get',
    'hosting.list',
    'moderation.list',
    'categories.save',
    'games.start',
    'records.list',
    'policies.get',
    'wallet.summary',
    'support.evidence',
  ])
    await call(op, 401);
  const catalog = await call('catalog.list');
  assert.deepEqual(catalog.favorites, []);
  assert(Array.isArray(catalog.categories));
  for (const e of catalog.events) {
    assert(e.id && e.title && e.status === 'APPROVED');
    if (e.hideVenue) assert(!e.venue);
  }
  const browser = await chromium.launch(
    process.env.CHROME_CHANNEL === 'bundled' ? {} : { channel: process.env.CHROME_CHANNEL || 'chrome' },
  );
  try {
    const p = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(15000);
    const dialog = p.locator('dialog[open]');
    for (const width of [1360, 390, 320]) {
      await p.setViewportSize({ width, height: 850 });
      await p.goto(root.href);
      await p.waitForSelector('h1');
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'home overflow ' + width,
      );
      await p.goto(root.href + '#/member/games');
      await dialog.locator('[name=currentPassword]').waitFor();
      assert.equal(await dialog.count(), 1);
      await dialog.locator('[data-do=recover]').click();
      await dialog.locator('[data-form=resetRequest]').waitFor();
      assert.equal(await dialog.count(), 1);
      await dialog.locator('[data-do=auth]').first().click();
      await dialog.locator('[data-id=register]').click();
      await dialog.locator('input[name=username]').waitFor();
      assert(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'dialog overflow ' + width);
    }
    for (const route of ['member/create', 'moderator/categories', 'admin/overview']) {
      await p.goto(root.href + '?preview=member#/' + route);
      await dialog.locator('[name=currentPassword]').waitFor();
      assert.equal(await p.locator('#staff-nav:visible').count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log('Live catalog, 9 protected operations, auth screens and 3 viewport widths passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

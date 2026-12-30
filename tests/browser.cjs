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
async function checkShowcase(page, width) {
  const hero = page.locator('#hero-top');
  const steps = hero.locator('.showcase-steps button');
  await hero.waitFor();
  assert.equal(await steps.count(), 3);
  await steps.first().focus();
  for (const i of [0, 1, 2]) {
    if (i) await page.keyboard.press('ArrowRight');
    assert.equal(await steps.nth(i).getAttribute('aria-current'), 'true');
    assert.equal(await hero.locator('h1 span:visible').count(), 1);
    assert.equal(await hero.locator('.showcase-actions:visible').count(), 1);
    await hero.locator('.showcase-art img.is-current').evaluate((img) => img.decode());
    assert(
      await hero.evaluate((box) => {
        const { left, right } = box.getBoundingClientRect();
        return [...box.querySelectorAll('a,button')].every((item) => {
          const b = item.getBoundingClientRect();
          return !b.width || (b.left >= left && b.right <= right);
        });
      }),
      'Hero controls clipped at ' + width,
    );
  }
  await hero.getByRole('button', { name: 'Next slide' }).click();
  assert.equal(await steps.first().getAttribute('aria-current'), 'true');
  await hero.getByRole('button', { name: 'Explore events', exact: true }).click();
  const search = page.locator('#event-filters input[name=query]');
  await search.fill('no-such-event-'.repeat(20));
  await page.locator('.no-upcoming').waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Filter overflow ' + width);
  await page.locator('#active-filter-chips [data-do=reset]').click();
  assert.equal(await search.inputValue(), '');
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
      await p.waitForSelector('#hero-top h1');
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'home overflow ' + width,
      );
      await checkShowcase(p, width);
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
    console.log('Live catalog, hero controls, Discover, 9 protected operations, auth screens and 3 viewport widths passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

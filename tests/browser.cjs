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
async function checkQuickSearch(page, width) {
  const search = page.locator('dialog.member-search[open]');
  const input = search.getByRole('combobox');
  const options = search.getByRole('option');
  const trigger = page.locator('#bar .command-open');
  await trigger.click();
  await input.waitFor();
  assert(await input.evaluate((node) => node === document.activeElement));
  assert(await search.evaluate((d) => [d, ...d.querySelectorAll('#matches, .search-filters')]
    .every((el) => el.scrollWidth <= el.clientWidth + 1)), 'Quick search overflow ' + width);
  const shortcuts = search.locator('.quick-links [role=option]');
  assert.equal(await shortcuts.count(), 3);
  assert(await shortcuts.evaluateAll((items) => items.every((el) => el.offsetTop === items[0].offsetTop)),
    'Quick links wrapped at ' + width);
  await input.press('ArrowUp');
  await input.press('ArrowRight');
  assert.equal(await input.getAttribute('aria-activedescendant'), await shortcuts.first().getAttribute('id'));
  await input.press('ArrowLeft');
  assert.equal(await input.getAttribute('aria-activedescendant'), await shortcuts.last().getAttribute('id'));
  const filtersTop = () => search.locator('.search-filters').evaluate((el) => el.offsetTop);
  const initialTop = await filtersTop();
  await search.getByRole('button', { name: 'Events', exact: true }).click();
  const event = options.first().locator('strong');
  if (await event.count()) {
    const name = await event.textContent();
    await input.fill(name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd'));
    assert.equal(await event.textContent(), name);
    assert(await options.first().locator('.search-place').isVisible());
  }
  await input.fill('no-such-event-'.repeat(15));
  assert.equal(await filtersTop(), initialTop, 'Search field shifted while typing at ' + width);
  assert.equal(await options.count(), 0);
  assert.equal(await input.getAttribute('aria-activedescendant'), null);
  await search.getByRole('button', { name: 'Clear search' }).click();
  await search.getByRole('button', { name: 'Shortcuts' }).click();
  await input.press('ArrowUp');
  assert.equal(await input.getAttribute('aria-activedescendant'), await options.last().getAttribute('id'));
  await input.fill('trang chu');
  assert.equal(await options.count(), 1);
  await input.press('Enter');
  await page.locator('#hero-top').waitFor();
  await page.keyboard.press('Control+k');
  await search.getByRole('button', { name: 'Clear recent' }).click();
  assert.equal(await search.locator('.forget-recent:visible').count(), 0);
  await input.press('Escape');
  await search.waitFor({ state: 'hidden' });
}
async function checkAccountDialog(dialog, width) {
  await dialog.locator('[name=currentPassword]').waitFor();
  assert.equal(await dialog.count(), 1);
  const logo = dialog.locator('.account-brand img');
  await logo.evaluate((img) => img.decode());
  assert.equal(await logo.getAttribute('src'), 'resources/assets/cc.svg');
  // The decorative layer also covers the form, even with reduced motion enabled.
  await dialog.page().waitForFunction(() => {
    const wave = document.querySelector('dialog[open] .account-wave');
    if (!wave || !wave.clientWidth) return false;
    const form = wave.parentElement.querySelector('form').getBoundingClientRect();
    const bounds = wave.getBoundingClientRect();
    if (bounds.right < form.right || bounds.bottom < form.bottom) return false;
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.drawImage(wave, 0, 0, 1, 1);
    return ctx.getImageData(0, 0, 1, 1).data[3] > 0;
  });
  assert.equal(await dialog.locator('input:focus').getAttribute('name'), 'email');
  const address = 'interface@example.invalid';
  await dialog.getByLabel('Username or email').fill(address);
  await dialog.getByRole('button', { name: 'Show password' }).click();
  assert.equal(await dialog.locator('[name=currentPassword]').getAttribute('type'), 'text');
  await dialog.getByRole('button', { name: 'Hide password' }).click();
  assert.equal(await dialog.locator('[name=currentPassword]').getAttribute('type'), 'password');
  await dialog.locator('[data-do=recover]').click();
  await dialog.locator('[data-form=resetRequest]').waitFor();
  assert.equal(await dialog.getByLabel('Email address').inputValue(), address);
  assert.equal(await dialog.locator('input:focus').getAttribute('name'), 'email');
  assert.equal(await dialog.count(), 1);
  await dialog.locator('[data-do=auth]').first().click();
  await dialog.locator('[data-id=register]').click();
  await dialog.locator('input[name=username]').waitFor();
  const password = dialog.locator('[name=password]');
  assert.equal((await password.inputValue()).length, 0);
  await password.fill('aA1');
  assert.equal(await dialog.locator('#account-rules [data-met]').count(), 3);
  await password.fill('aA1'.padEnd(8, 'x'));
  assert.equal(await dialog.locator('#account-rules [data-met]').count(), 4);
  await password.clear();
  assert.equal(await dialog.locator('#account-rules [data-met]').count(), 0);
  assert(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'dialog overflow ' + width);
}

async function checkTicketView(page, width) {
  // Exercise the list component with public event fields only. No login or booking is simulated.
  const checks = await page.evaluate(async () => {
    const { memberPage } = await import('./resources/js/community.js');
    const { mountTicketList } = await import('./resources/js/ticket-view.js');
    const { catalog } = await import('./resources/js/data.js');
    const host = document.createElement('div');
    host.innerHTML = memberPage('tickets');
    const list = host.querySelector('#my-tickets');
    const search = host.querySelector('[name=ticketSearch]');
    const filter = (value) => host.querySelector(`[data-status="${value}"],[data-type="${value}"]`).click();
    const controller = new AbortController();
    mountTicketList(list, [], () => {}, controller.signal);
    const tests = { empty: !!list.querySelector('.ticket-empty [data-period="ALL"]') };
    controller.abort();
    if (!catalog.length) return tests;
    const rows = catalog.slice(0, 12).sort((a, b) => Date.parse(a.startDate) - Date.parse(b.startDate)).map(({ id, title, startDate, venue }, i) => ({
      title, startDate, venue, eventId: id, action: 'View ticket', actionIcon: 'ticket',
      status: i ? 'ADMITTED' : 'WAITLISTED', statusLabel: i ? 'Admitted' : 'On the waitlist',
    }));
    let selected;
    const distinct = new AbortController();
    mountTicketList(list, rows, (index) => { selected = index; }, distinct.signal);
    tests.sizing = list.querySelectorAll('.is-featured').length === (rows.length === 1 ? 1 : 0);
    tests.pageSize = list.querySelectorAll('[data-ticket]').length === Math.min(10, rows.length);
    if (rows.length > 10) {
      list.querySelector('[data-tk-page="2"]').click();
      list.querySelector('.ticket-calendar').click();
      tests.nextPage = selected === 10;
    }
    filter('pending');
    tests.pending = list.querySelectorAll('[data-ticket]').length === 1;
    search.value = 'no matching ticket '.repeat(24);
    search.dispatchEvent(new Event('input'));
    list.querySelector('[data-tk-reset-filter]').click();
    tests.clear = !search.value && !!host.querySelector('[data-status=all][aria-pressed=true]');
    if (rows.length > 1) {
      filter('checked');
      list.querySelector('.ticket-calendar').click();
      tests.sourceIndex = selected === 1 && list.querySelector('[data-ticket]').dataset.ticket === '1';
    }
    distinct.abort();

    // Several orders for the same event can lie on opposite sides of a page boundary.
    const personal = { ...rows[0], status: 'VALID', statusLabel: 'Valid', hasQr: true, action: 'Show QR code', actionIcon: 'qr-code' };
    const guest = { ...rows[0], forGuest: true, venue: null, action: 'View order', number: '9801' };
    const orders = [guest, ...rows.slice(1), personal, { ...guest, number: '9802' }];
    const grouped = new AbortController();
    mountTicketList(list, orders, (index) => { selected = index; }, grouped.signal);
    const first = list.querySelector('.ticket-card');
    const more = first.querySelector('.ticket-more');
    const extras = first.querySelector('.ticket-extras');
    tests.grouping = first.querySelectorAll('[data-ticket]').length === 3 &&
      list.querySelectorAll('.ticket-card').length === Math.min(10, rows.length);
    tests.primary = first.querySelector('[data-ticket]').dataset.ticket === String(rows.length);
    first.querySelector('.ticket-calendar').click();
    tests.groupCalendar = selected === rows.length;
    tests.autoExpand = extras.inert === (rows.length > 1);
    more.click();
    tests.toggle = extras.inert === (rows.length === 1) && more.getAttribute('aria-expanded') === String(!extras.inert);
    filter('qr');
    tests.qrFilter = list.querySelectorAll('[data-ticket]').length === 1 &&
      list.querySelector('[data-ticket]').dataset.ticket === String(rows.length) && !list.querySelector('.is-featured');
    filter('guest');
    tests.guestFilter = list.querySelectorAll('[data-ticket]').length === 2 && !list.querySelector('.ticket-extras').inert;
    search.value = '#9802';
    search.dispatchEvent(new Event('input'));
    tests.ticketNumber = list.querySelectorAll('[data-ticket]').length === 1 &&
      list.querySelector('[data-ticket]').dataset.ticket === String(orders.length - 1);
    grouped.abort();
    search.value = '';

    // Check the period and pagination controls independently of the size of the live catalog.
    const large = new AbortController();
    const dates = Array.from({ length: 231 }, (_, i) => ({
      ...rows[0], eventId: null, startDate: new Date(Date.UTC(2024, 0, i * 10 + 1, 18)).toISOString(),
    }));
    mountTicketList(list, dates, (index) => { selected = index; }, large.signal);
    const jump = host.querySelector('[data-tk-jump]');
    tests.large = jump.max === '24' && list.querySelectorAll('.ticket-card').length === 10;
    jump.value = '17';
    jump.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    list.querySelector('.ticket-calendar').click();
    tests.jump = selected === 160;
    host.querySelector('[data-limit="50"]').click();
    tests.limit = list.querySelectorAll('.ticket-card').length === 50;
    const year = host.querySelector('.ticket-year input');
    year.value = '2024';
    year.dispatchEvent(new Event('input'));
    host.querySelector('[data-period="2024-01"]').click();
    tests.month = list.querySelectorAll('.ticket-card').length === 3 && !list.textContent.includes('undefined');
    year.value = '2026';
    year.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    tests.year = list.dataset.date === '2026' && list.querySelectorAll('.ticket-card').length > 30;
    large.abort();
    return tests;
  });
  for (const [name, passed] of Object.entries(checks)) assert(passed, 'tickets ' + name + ' ' + width);
}

async function checkShowcase(page, width) {
  const hero = page.locator('#hero-top');
  const steps = hero.locator('.showcase-steps button');
  await hero.waitFor();
  const box = await hero.boundingBox();
  assert(Math.abs(box.y) < 1 && Math.abs(box.height - page.viewportSize().height) < 1,
    'Home hero should fill the initial viewport at ' + width);
  assert.equal(await hero.locator('.showcase-frame canvas:visible').count(), 0);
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
        const { left, right, bottom } = box.getBoundingClientRect();
        return [...box.querySelectorAll('a,button')].every((item) => {
          const b = item.getBoundingClientRect();
          return !b.width || (b.left >= left && b.right <= right && b.bottom <= bottom);
        });
      }),
      'Hero controls clipped at ' + width,
    );
  }
  assert.equal(await hero.locator('.showcase-controls button').count(), 3);
  await steps.first().click();
  assert.equal(await steps.first().getAttribute('aria-current'), 'true');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await steps.nth(1).dblclick();
  assert.equal(await steps.nth(1).getAttribute('aria-current'), 'true');
  const playback = () => hero.locator('.showcase-steps [aria-current]').evaluate((el) =>
    getComputedStyle(el, '::after').animationPlayState);
  assert.equal(await playback(), 'paused');
  await steps.nth(1).click();
  assert.equal(await playback(), 'running');
  const lights = hero.locator('.showcase-frame:has(img.is-current) canvas');
  await page.waitForFunction((canvas) => {
    const sample = document.createElement('canvas').getContext('2d');
    sample.drawImage(canvas, 0, 0, 32, 18);
    return sample.getImageData(0, 0, 32, 18).data.some((value) => value > 0);
  }, await lights.elementHandle());
  assert.equal(await lights.evaluate((el) => getComputedStyle(el).animationPlayState), 'running');
  const x = box.x + box.width * .75;
  const y = box.y + box.height * .45;
  await page.mouse.dblclick(x, y);
  assert.equal(await playback(), 'paused');
  assert.equal(await lights.evaluate((el) => getComputedStyle(el).animationPlayState), 'paused');
  for (const [from, to, index] of [[x, x / 2, 2], [x / 2, x, 1]]) {
    await page.mouse.move(from, y);
    await page.mouse.down();
    await page.mouse.move(to, y, { steps: 5 });
    await page.mouse.up();
    assert.equal(await steps.nth(index).getAttribute('aria-current'), 'true');
    assert.equal(await playback(), 'paused');
  }
  await page.mouse.click(x, y);
  assert.equal(await playback(), 'running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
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
    'tickets.list',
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
      await checkQuickSearch(p, width);
      await checkTicketView(p, width);
      await p.goto(root.href + '#/member/games');
      await checkAccountDialog(dialog, width);
    }
    for (const route of ['member/create', 'moderator/categories', 'admin/overview']) {
      await p.goto(root.href + '?preview=member#/' + route);
      await dialog.locator('[name=currentPassword]').waitFor();
      assert.equal(await p.locator('#staff-nav:visible').count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log('Live catalog, hero controls, Discover, quick search, tickets, 10 protected operations, auth screens and 3 viewport widths passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

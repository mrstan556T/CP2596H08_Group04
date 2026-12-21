const assert = require('node:assert/strict');
const root = new URL(process.env.UI_ORIGIN || 'http://127.0.0.1:18380/concordia/');

(async () => {
  const health = await fetch(new URL('api/health', root));
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, 'UP');
  for (const role of ['member', 'moderator', 'admin']) {
    const response = await fetch(new URL('api/' + role + '/probe', root));
    assert.equal(response.status, 401, role);
  }
  const page = await fetch(root);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /<title>Concordia — Events in Can Tho<\/title>/);
  assert.match(html, /<template id="home-hero">/);
  assert.doesNotMatch(html, /#\{qtPortalBean/);
  const internal = await fetch(new URL('WEB-INF/templates/UI_QT_Home.xhtml', root));
  assert([403, 404].includes(internal.status));
  const { resolveCheckoutPath } = await import('../Concordia-war/src/main/webapp/resources/js/gateway.js');
  global.document = { baseURI: root.href };
  for (const path of ['checkout/42', '/checkout/42', new URL('checkout/42', root).href]) {
    assert.equal(resolveCheckoutPath(path), new URL('checkout/42', root).href);
  }
  assert.throws(() => resolveCheckoutPath('https://example.com/checkout/42'));
  assert.throws(() => resolveCheckoutPath('/checkout/../admin'));
  console.log('JSF rendering, EJB health, protected routes and checkout paths passed');
})();

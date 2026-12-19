// Loads the go and typescript Pages builds in headless Chromium under their
// real origins, served by server.cjs with the candidate ruleset headers, and
// records every CSP violation, failed request and console error.
// Run by entry.sh inside the container that run.sh starts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const SITES = {
  'go.durable-workflow.com': {port: 8101, root: '/sites/go'},
  'typescript.durable-workflow.com': {port: 8102, root: '/sites/ts'},
};
const BEACON = fs.readFileSync('/fixtures/beacon.min.js');
const out = {browser: null, sites: {}, negative_controls: {}, analytics: {beacon_loads: 0, rum_requests: 0}, external_blocked: []};

function pagePaths(root) {
  const paths = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith('.html') && !(dir === root && entry.name === '404.html')) {
        const relative = '/' + path.relative(root, file).split(path.sep).join('/');
        paths.push(relative.endsWith('/index.html') ? relative.slice(0, -'index.html'.length) : relative);
      }
    }
  };
  walk(root);
  return paths.sort();
}

async function main() {
  const browser = await chromium.launch({headless: true});
  out.browser = `Chromium ${browser.version()}`;
  const context = await browser.newContext({serviceWorkers: 'block'});
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: 'https://go.durable-workflow.com'});
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: 'https://typescript.durable-workflow.com'});
  context.setDefaultTimeout(15000);
  // analytics.js skips the beacon under automation; present a normal browser.
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', {get: () => false, configurable: true});
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (event) => window.__violations.push({
      directive: event.effectiveDirective, blocked: event.blockedURI, line: event.lineNumber, sample: event.sample,
    }));
  });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const site = SITES[url.host];
    if (site && url.protocol === 'https:') {
      const response = await route.fetch({url: `http://127.0.0.1:${site.port}${url.pathname}${url.search}`, maxRedirects: 0});
      return route.fulfill({response});
    }
    if (url.host === 'static.cloudflareinsights.com' && url.pathname === '/beacon.min.js') {
      out.analytics.beacon_loads += 1;
      return route.fulfill({status: 200, contentType: 'application/javascript', body: BEACON});
    }
    if (url.host === 'cloudflareinsights.com' || (SITES[url.host] && url.pathname.startsWith('/cdn-cgi/rum'))) {
      out.analytics.rum_requests += 1;
      return route.fulfill({status: 204, body: ''});
    }
    if (url.host === 'frame-test.invalid') {
      return route.fulfill({status: 200, contentType: 'text/html',
        body: `<!doctype html><title>frame</title><iframe id="f" src="${url.searchParams.get('src')}"></iframe>`});
    }
    out.external_blocked.push(url.href);
    return route.abort();
  });

  const page = await context.newPage();
  let consoleErrors = [];
  let failed = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    // The beacon's unload report is cancelled when the next page loads.
    if (request.url() === 'https://cloudflareinsights.com/cdn-cgi/rum' && request.failure()?.errorText === 'net::ERR_ABORTED') {
      out.analytics.rum_cancelled_on_unload = (out.analytics.rum_cancelled_on_unload || 0) + 1;
      return;
    }
    failed.push(`${request.url()} ${request.failure()?.errorText}`);
  });

  async function settle() {
    await page.waitForLoadState('networkidle').catch(() => {});
  }
  async function violations() {
    return page.evaluate(() => window.__violations.splice(0));
  }
  async function check(site, label) {
    await settle();
    const found = await violations();
    const record = site.results;
    record.checks += 1;
    if (found.length) record.violations.push({label, found});
    if (consoleErrors.length) record.console_errors.push({label, errors: consoleErrors});
    if (failed.length) record.failed_requests.push({label, failed});
    consoleErrors = [];
    failed = [];
  }
  async function visit(host, pathname, expectStatus = 200) {
    const site = SITES[host];
    const response = await page.goto(`https://${host}${pathname}`, {waitUntil: 'load'});
    assert.equal(response.status(), expectStatus, pathname);
    const csp = response.headers()['content-security-policy'];
    assert.equal(csp, site.csp, `CSP on ${pathname}`);
    assert.equal(response.headers()['x-frame-options'], 'DENY');
    await check(site, pathname);
    return response;
  }
  const {expectedHeaders} = require('/docs/scripts/docs-security-headers.js');
  const rules = JSON.parse(fs.readFileSync('/docs/security/browser-headers/zone-rules.json', 'utf8'));
  for (const [host, site] of Object.entries(SITES)) {
    site.csp = expectedHeaders(rules, host)['content-security-policy'];
    site.results = {csp: site.csp, pages: 0, checks: 0, journeys: [], violations: [], console_errors: [], failed_requests: []};
    out.sites[host] = site.results;
  }

  // Every page of both builds, plus each site's 404 page.
  for (const [host, site] of Object.entries(SITES)) {
    for (const pathname of pagePaths(site.root)) {
      await visit(host, pathname);
      site.results.pages += 1;
    }
    await visit(host, '/no-such-page/', 404);
    // Chromium logs the 404 status of the page itself as a console error.
    site.results.console_errors = site.results.console_errors.filter((entry) => !(entry.label === '/no-such-page/'
      && entry.errors.every((text) => text.includes('status of 404'))));
    assert.ok(await page.locator('.dw-site-header').count());
    site.results.pages += 1;
    site.results.journeys.push('every page and the 404 page');
  }

  // Shared header: theme toggle, persisted choice, SDK switcher, copy button.
  for (const [host, site] of Object.entries(SITES)) {
    await visit(host, '/');
    await page.locator('[data-dw-theme-toggle]').first().click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await page.reload();
    await check(site, '/ reload');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await page.locator('[data-dw-theme-toggle]').first().click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
    await page.locator('.dw-sdk-switcher summary').click();
    assert.equal(await page.locator('.dw-sdk-switcher').getAttribute('open'), '');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.dw-sdk-switcher').getAttribute('open'), null);
    await page.locator('[data-dw-copy]').first().click();
    await page.waitForFunction(() => document.querySelector('[data-dw-copy]').textContent === 'Copied');
    await check(site, '/ header controls');
    site.results.journeys.push('theme toggle (dark, reload keeps it, back to light), SDK switcher, copy button');
  }

  // Go: navigation into the API reference and the go-get metadata pages.
  {
    const host = 'go.durable-workflow.com';
    const site = SITES[host];
    await visit(host, '/');
    await page.locator('a.dw-button--primary', {hasText: 'Browse the API reference'}).click();
    await page.waitForURL(`https://${host}/sdk/`);
    await check(site, 'landing -> /sdk/');
    await page.locator('a[href="workflow/"]').first().click();
    await page.waitForURL(/\/sdk\/workflow\/$/);
    await check(site, '/sdk/ -> /sdk/workflow/');
    const anchor = page.locator('main a[href^="#"]').nth(3);
    const hash = await anchor.getAttribute('href');
    await anchor.click();
    await page.waitForURL(new RegExp(`${hash}$`));
    await check(site, `/sdk/workflow/ -> ${hash}`);
    site.results.journeys.push(`landing -> API reference -> package workflow -> ${hash}`);

    const build = JSON.parse(fs.readFileSync(`${site.root}/build.json`, 'utf8'));
    const goGet = [];
    const targets = [...build.modules.map((module) => module.path), 'go.durable-workflow.com/sdk/workflow', 'go.durable-workflow.com/sdk/client'];
    for (const importPath of targets) {
      const pathname = importPath.slice(host.length);
      // Pages redirects the path to its trailing slash and keeps the query;
      // the redirect response carries the same headers.
      const first = await fetch(`http://127.0.0.1:${site.port}${pathname}?go-get=1`, {redirect: 'manual'});
      assert.equal(first.status, 301);
      assert.equal(first.headers.get('location'), `https://${host}${pathname}/?go-get=1`);
      assert.equal(first.headers.get('content-security-policy'), site.csp);
      const response = await page.goto(first.headers.get('location'), {waitUntil: 'load'});
      assert.equal(response.status(), 200);
      assert.equal(response.headers()['content-security-policy'], site.csp);
      const meta = await page.evaluate(() => ({
        goImport: document.querySelector('meta[name="go-import"]')?.content,
        goSource: document.querySelector('meta[name="go-source"]')?.content,
      }));
      assert.match(meta.goImport, /^go\.durable-workflow\.com\/sdk\S* git https:\/\/github\.com\/durable-workflow\/sdk-go$/);
      assert.ok(meta.goSource);
      await check(site, `${pathname}?go-get=1`);
      goGet.push({request: `${pathname}?go-get=1`, redirect: `301 -> ${pathname}/?go-get=1`,
        status: response.status(), go_import: meta.goImport});
    }
    site.results.go_get = goGet;
    site.results.journeys.push(`go-get metadata for ${targets.length} import paths (301 to the trailing slash keeps ?go-get=1)`);
  }

  // TypeScript: TypeDoc navigation, search, theme setting, hierarchy, compact menu.
  {
    const host = 'typescript.durable-workflow.com';
    const site = SITES[host];
    await visit(host, '/');
    await page.locator('a[href="/api/sdk/"]').first().click();
    await page.waitForURL(`https://${host}/api/sdk/`);
    await page.waitForFunction(() => document.querySelectorAll('#tsd-nav-container a').length > 5);
    const navLinks = await page.locator('#tsd-nav-container a').count();
    await check(site, 'landing -> /api/sdk/ (navigation tree)');
    const summary = page.locator('#tsd-nav-container details > summary').first();
    if (await summary.count()) {
      const before = await summary.evaluate((element) => element.parentElement.open);
      await summary.click({position: {x: 4, y: 8}});
      assert.notEqual(await summary.evaluate((element) => element.parentElement.open), before);
      await summary.click({position: {x: 4, y: 8}});
      await check(site, 'navigation accordion toggle');
    }
    const navTarget = page.locator('#tsd-nav-container a[href*="client/Client/"]').first();
    await navTarget.evaluate((element) => { for (let node = element.parentElement; node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true; });
    await navTarget.click();
    await page.waitForURL(/\/api\/sdk\/client\/Client\/$/);
    await check(site, `navigation -> ${new URL(page.url()).pathname}`);
    site.results.journeys.push(`landing -> /api/sdk/, ${navLinks} navigation links rendered, accordion toggle, navigation link -> ${new URL(page.url()).pathname}`);

    await page.locator('#tsd-search-trigger').click();
    await page.locator('#tsd-search-input').fill('Client');
    await page.waitForFunction(() => document.querySelectorAll('#tsd-search-results li').length > 0);
    const hits = await page.locator('#tsd-search-results li').count();
    await check(site, 'search "Client"');
    await page.locator('#tsd-search-input').press('Enter');
    await page.waitForLoadState('load');
    await check(site, `search result -> ${new URL(page.url()).pathname}`);
    site.results.journeys.push(`search "Client": ${hits} results, Enter opened ${new URL(page.url()).pathname}`);

    await visit(host, '/api/sdk/client/Client/');
    const member = page.locator('a.tsd-index-link:visible').first();
    const memberHash = await member.getAttribute('href');
    await member.click();
    await page.waitForURL(new RegExp(`${memberHash}$`));
    await check(site, `member anchor ${memberHash}`);
    // TypeDoc's member filters write the hashed <style data-for="filters">.
    const filterStyle = await page.evaluate(() => document.querySelector('style[data-for="filters"]').sheet.cssRules.length);
    assert.equal(filterStyle, 2);
    const inherited = await page.evaluate(() => [...document.querySelectorAll('.tsd-is-inherited')].length);
    await page.locator('#tsd-filter-inherited').evaluate((element) => { for (let node = element.parentElement; node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true; });
    await page.locator('label:has(#tsd-filter-inherited)').click();
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('filter-inherited')), false);
    const hidden = await page.evaluate(() => [...document.querySelectorAll('.tsd-is-inherited')].every((element) => getComputedStyle(element).display === 'none'));
    assert.equal(hidden, true);
    await page.locator('label:has(#tsd-filter-inherited)').click();
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('filter-inherited')), true);
    await check(site, 'member filter inherited off and on');
    site.results.journeys.push(`/api/sdk/client/Client/ member anchor ${memberHash}; Inherited filter hides ${inherited} inherited members and restores them`);

    await visit(host, '/api/sdk/');
    await page.locator('#tsd-theme').selectOption('dark', {force: true});
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await check(site, 'TypeDoc theme dark');
    await page.locator('#tsd-theme').selectOption('light', {force: true});
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
    await check(site, 'TypeDoc theme light');
    // The shared header toggle owns the persisted theme on API pages too.
    await page.locator('[data-dw-theme-toggle]').first().click();
    await page.reload();
    await check(site, 'header toggle dark on an API page, reload');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await page.locator('[data-dw-theme-toggle]').first().click();
    site.results.journeys.push('TypeDoc theme setting (dark, light); header toggle on an API page persists dark across reload');

    await visit(host, '/api/hierarchy.html');
    site.results.journeys.push('class hierarchy page');

    await page.setViewportSize({width: 375, height: 800});
    await visit(host, '/api/sdk/');
    await page.locator('#tsd-toolbar-menu-trigger').click();
    await check(site, 'compact toolbar menu');
    await page.setViewportSize({width: 1280, height: 800});
    site.results.journeys.push('375px viewport with the toolbar menu');
  }
  await page.setViewportSize({width: 375, height: 800});
  await visit('go.durable-workflow.com', '/sdk/client/');
  await page.setViewportSize({width: 1280, height: 800});
  SITES['go.durable-workflow.com'].results.journeys.push('375px viewport on /sdk/client/');

  // Negative controls: the policy is in force, so an unhashed inline script,
  // an inline style attribute and a cross-origin frame are refused.
  for (const [host] of Object.entries(SITES)) {
    await page.goto(`https://${host}/`, {waitUntil: 'load'});
    await settle();
    await violations();
    const ran = await page.evaluate(async () => {
      const script = document.createElement('script');
      script.textContent = 'window.__inlineRan = true';
      document.head.appendChild(script);
      const holder = document.createElement('div');
      holder.innerHTML = '<p style="color: red">x</p>';
      document.body.appendChild(holder);
      await new Promise((resolve) => setTimeout(resolve, 200));
      return window.__inlineRan === true;
    });
    const refused = (await violations()).map((entry) => entry.directive);
    const frame = await context.newPage();
    const frameErrors = [];
    frame.on('console', (message) => frameErrors.push(message.text()));
    await frame.goto(`https://frame-test.invalid/?src=${encodeURIComponent(`https://${host}/`)}`, {waitUntil: 'load'});
    await frame.waitForTimeout(500);
    const child = frame.frames().find((candidate) => candidate !== frame.mainFrame());
    const framedTitle = await child.evaluate(() => document.title).catch(() => null);
    await frame.close();
    out.negative_controls[host] = {inline_script_ran: ran, refused_directives: refused,
      framed_title: framedTitle, frame_console: frameErrors.filter((text) => /frame/i.test(text))};
    assert.equal(ran, false);
    assert.ok(refused.includes('script-src-elem'));
    assert.ok(refused.includes('style-src-attr'));
    assert.ok(!framedTitle || !framedTitle.includes('Durable Workflow'));
  }
  // These rejections come from the negative controls, not the site.
  consoleErrors = [];
  failed = [];

  await browser.close();
  for (const site of Object.values(SITES)) {
    assert.deepEqual(site.results.violations, [], 'CSP violations');
    assert.deepEqual(site.results.console_errors, [], 'console errors');
    assert.deepEqual(site.results.failed_requests, [], 'failed requests');
  }
  assert.ok(out.analytics.beacon_loads > 0, 'beacon loaded');
  assert.deepEqual(out.external_blocked, []);
}

main().then(() => {
  out.result = 'pass';
}, (error) => {
  out.result = 'fail';
  out.error = error.stack;
  process.exitCode = 1;
}).finally(() => {
  fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
  console.log(JSON.stringify({result: out.result, error: out.error, analytics: out.analytics,
    sites: Object.fromEntries(Object.entries(out.sites).map(([host, site]) => [host, {pages: site.pages, checks: site.checks,
      violations: site.violations.length, console_errors: site.console_errors.length, failed: site.failed_requests.length}]))}, null, 2));
  // A failed run leaves the browser open; exit instead of waiting on it.
  process.exit(process.exitCode || 0);
});

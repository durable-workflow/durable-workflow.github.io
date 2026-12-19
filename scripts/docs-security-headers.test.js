const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const {HOSTS, RULES_PATH, expectedHeaders, validateRules, checkLive, livePasses, hostsIn} = require('./docs-security-headers');

const rules = () => JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
const header = (ruleset, ref, name) => ruleset.rules.find((rule) => rule.ref === ref).action_parameters.headers[name];
const GO_IMPORT = '<meta name="go-import" content="go.durable-workflow.com/sdk git https://github.com/durable-workflow/sdk-go">';
const goGet = (body = GO_IMPORT, status = 200) => async () => ({url: 'https://go.durable-workflow.com/sdk/workflow?go-get=1', status,
  final_url: 'https://go.durable-workflow.com/sdk/workflow/?go-get=1', body: `<head>${body}</head>`});

test('the ruleset covers the apex, www and every SDK documentation hostname', () => {
  assert.deepEqual([...HOSTS].sort(), ['durable-workflow.com', 'go.durable-workflow.com', 'php.durable-workflow.com',
    'python.durable-workflow.com', 'rust.durable-workflow.com', 'typescript.durable-workflow.com', 'www.durable-workflow.com']);
  assert.deepEqual(hostsIn(rules().rules[0].expression).sort(), [...HOSTS].sort());
});

test('the SDK sites allow inline scripts only by hash', () => {
  for (const host of HOSTS.filter((name) => !['durable-workflow.com', 'www.durable-workflow.com'].includes(name))) {
    const policy = expectedHeaders(rules(), host)['content-security-policy'];
    assert.doesNotMatch(policy, /'unsafe-inline'|'unsafe-hashes'/, host);
    assert.match(policy, /script-src 'self'( 'sha256-[A-Za-z0-9+/]+=')* https:\/\/static\.cloudflareinsights\.com;/, host);
    assert.match(policy, /connect-src 'self' https:\/\/cloudflareinsights\.com[ ;]/, host);
  }
  assert.match(expectedHeaders(rules(), 'go.durable-workflow.com')['content-security-policy'], /script-src 'self' https:/);
  assert.match(expectedHeaders(rules(), 'typescript.durable-workflow.com')['content-security-policy'],
    /script-src 'self' 'sha256-10m9WSfFWWa1qM9Z5\+4hPCEFJP7DRPogeAkaBk\+dSEo=' https:/);
});

test('the committed ruleset sets every required header on every hostname', () => {
  assert.deepEqual(validateRules(rules()), []);
  for (const host of HOSTS) {
    const headers = expectedHeaders(rules(), host);
    assert.equal(headers['strict-transport-security'], 'max-age=300');
    assert.match(headers['content-security-policy'], /default-src 'self'.*frame-ancestors 'none'/);
    assert.equal(headers['content-security-policy-report-only'], undefined);
  }
});

test('each hostname gets exactly one enforced resource policy after the common policy', () => {
  for (const host of HOSTS) {
    const matching = rules().rules.slice(1).filter((rule) => rule.enabled && hostsIn(rule.expression).includes(host)
      && rule.action_parameters.headers['content-security-policy']);
    assert.equal(matching.length, 1, host);
  }
});

test('refuses HSTS beyond max-age, a broad enforced CSP and unscoped expressions', () => {
  const cases = [
    [(r) => { header(r, 'docs-security-headers-v1', 'strict-transport-security').value = 'max-age=300; includeSubDomains'; }, /HSTS must be max-age only/],
    [(r) => { header(r, 'docs-security-headers-v1', 'strict-transport-security').value = 'max-age=300; preload'; }, /HSTS must be max-age only/],
    [(r) => { header(r, 'docs-csp-report-only-rust-v1', 'content-security-policy').value = "frame-ancestors 'none'"; }, /CSP default-src must be 'self'/],
    [(r) => {
      const headers = r.rules.find((rule) => rule.ref === 'docs-csp-report-only-rust-v1').action_parameters.headers;
      headers['content-security-policy-report-only'] = headers['content-security-policy'];
      delete headers['content-security-policy'];
    }, /resource policy must be enforced/],
    [(r) => { r.rules[0].expression = '(http.host eq "durable-workflow.com")'; }, /HTTPS requests to named hosts only/],
    [(r) => { r.rules[0].expression = r.rules[0].expression.replace('(ssl and ', '(http.request.scheme eq "https" and '); }, /HTTPS requests to named hosts only/],
    [(r) => { r.rules[0].expression = r.rules[0].expression.replace('(ssl and ', '(not ssl and '); }, /HTTPS requests to named hosts only/],
    [(r) => { r.rules[0].expression = r.rules[0].expression.replace('"php.durable-workflow.com"', '"example.com"'); }, /example.com is not a documentation hostname/],
    [(r) => { r.rules[0].enabled = false; }, /x-content-type-options is not set/],
    [(r) => { header(r, 'docs-security-headers-v1', 'x-frame-options').operation = 'add'; }, /must use the set operation/],
    [(r) => { header(r, 'docs-security-headers-v1', 'permissions-policy').value = 'camera=()'; }, /must disable microphone/],
    [(r) => { header(r, 'docs-security-headers-v1', 'referrer-policy').value = 'unsafe-url'; }, /unexpected Referrer-Policy/],
  ];
  for (const [mutate, message] of cases) {
    const ruleset = rules();
    mutate(ruleset);
    assert.match(validateRules(ruleset).join('\n'), message);
  }
});

test('refuses resource policies that allow eval, any origin, objects or framing', () => {
  const ref = 'docs-csp-report-only-rust-v1';
  const name = 'content-security-policy';
  const cases = [
    [(value) => value.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'"), /allows eval/],
    [(value) => value.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"), /rust.durable-workflow.com: CSP style-src allows unsafe-inline/],
    [(value) => value.replace("img-src 'self'", "img-src 'self' https:"), /allows any origin/],
    [(value) => value.replace("connect-src 'self'", "connect-src *"), /allows any origin/],
    [(value) => value.replace("object-src 'none'", "object-src 'self'"), /object-src must be 'none'/],
    [(value) => value.replace("frame-ancestors 'none'", "frame-ancestors 'self'"), /frame-ancestors must be 'none'/],
    [(value) => `${value}; img-src ${'https://a.example '.repeat(300)}`, /exceeds 4096 bytes/],
    [(value) => `${value}\r\nx-injected: yes`, /invalid value/],
  ];
  for (const [mutate, message] of cases) {
    const ruleset = rules();
    const target = header(ruleset, ref, name);
    target.value = mutate(target.value);
    assert.match(validateRules(ruleset).join('\n'), message);
  }
});

test('live check passes only when every hostname returns the ruleset headers', async () => {
  const ruleset = rules();
  const serving = (drop) => async (host) => {
    const headers = {...expectedHeaders(ruleset, host), server: 'cloudflare'};
    if (host === drop) delete headers['x-frame-options'];
    return {status: host.startsWith('www.') ? 301 : 200, location: null, server: 'cloudflare', headers};
  };
  let results = await checkLive(ruleset, serving(null), goGet());
  assert.equal(results.length, HOSTS.length);
  assert.ok(results.every(livePasses));
  assert.equal(results.find((result) => result.host === 'go.durable-workflow.com').go_get.go_import, true);
  assert.equal(results.filter((result) => result.go_get).length, 1);
  results = await checkLive(ruleset, serving('typescript.durable-workflow.com'), goGet());
  const typescript = results.find((result) => result.host === 'typescript.durable-workflow.com');
  assert.deepEqual(typescript.headers.filter((entry) => !entry.matches).map((entry) => entry.name), ['x-frame-options']);
  results = await checkLive(ruleset, serving('php.durable-workflow.com'), goGet());
  const php = results.find((result) => result.host === 'php.durable-workflow.com');
  assert.deepEqual(php.headers.filter((entry) => !entry.matches).map((entry) => entry.name), ['x-frame-options']);
  results = await checkLive(ruleset, async (host) => {
    const response = await serving(null)(host);
    if (host === 'rust.durable-workflow.com') response.headers['content-security-policy-report-only'] = "default-src 'self'";
    return response;
  }, goGet());
  const rust = results.find((result) => result.host === 'rust.durable-workflow.com');
  assert.deepEqual(rust.headers.filter((entry) => !entry.matches).map((entry) => entry.name), ['content-security-policy-report-only']);
  results = await checkLive(ruleset, async () => ({status: 200, location: null, server: 'GitHub.com', headers: {}}), goGet());
  assert.ok(results.every((result) => result.headers.every((entry) => entry.matches === (entry.expected === null) && entry.actual === null)));
});

test('live check fails when go.durable-workflow.com stops serving go-import metadata', async () => {
  const ruleset = rules();
  const serving = async (host) => ({status: 200, location: null, server: 'cloudflare', headers: expectedHeaders(ruleset, host)});
  for (const stub of [goGet(''), goGet(GO_IMPORT, 404), goGet(GO_IMPORT.replace('sdk-go', 'sdk-php'))]) {
    const results = await checkLive(ruleset, serving, stub);
    const go = results.find((result) => result.host === 'go.durable-workflow.com');
    assert.equal(go.go_get.go_import, false);
    assert.equal(livePasses(go), false);
    assert.ok(results.filter((result) => result !== go).every(livePasses));
  }
});

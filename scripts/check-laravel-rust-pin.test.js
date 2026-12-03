const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const {
  docPins,
  pinsInText,
  pinFailures,
  newestStableVersion,
  exactRequirement,
  publishedPin,
} = require('./check-laravel-rust-pin');

const root = path.resolve(__dirname, '..');
const guide = 'docs/polyglot/rust-coming-from-laravel-workflows.md';

test('a stale exact pin fails against the published requirement', () => {
  const pins = pinsInText('cargo add laravel-rust@=0.1.2 --rename laravel\n', guide);
  assert.deepEqual(pinFailures(pins, '0.1.4'), [
    `${guide}:1: installs laravel-rust@=0.1.2, but durable-workflow-laravel requires laravel-rust =0.1.4`,
  ]);
});

test('a matching exact pin passes', () => {
  const pins = pinsInText('cargo add laravel-rust@=0.1.4 --rename laravel\n', guide);
  assert.deepEqual(pinFailures(pins, '0.1.4'), []);
});

test('compatible Cargo requirements accept the published exact release', () => {
  for (const requirement of ['0.1', '0.1.3', '^0.1', '~0.1.3']) {
    const pins = pinsInText(`cargo add laravel-rust@${requirement} --rename laravel\n`, guide);
    assert.deepEqual(pinFailures(pins, '0.1.4'), []);
  }
});

test('an incompatible Cargo series fails', () => {
  const pins = pinsInText('cargo add laravel-rust@0.2 --rename laravel\n', guide);
  assert.equal(pinFailures(pins, '0.1.4').length, 1);
});

test('an npm-only requirement is refused', () => {
  const pins = pinsInText('cargo add laravel-rust@0.1||0.2 --rename laravel\n', guide);
  assert.equal(pinFailures(pins, '0.1.4').length, 1);
});

test('docs without a pin fail', () => {
  assert.equal(pinFailures([], '0.1.4').length, 1);
});

test('the English guide and every translation carry the same pin', () => {
  const pins = docPins(root);
  const files = new Set(pins.map(pin => pin.file));
  assert.ok(files.has(guide), `${guide} has no laravel-rust pin`);
  for (const locale of ['de', 'es', 'fr', 'ja', 'pt-BR', 'uk', 'zh-Hans']) {
    assert.ok(files.has(`i18n/${locale}/docusaurus-plugin-content-docs/current/polyglot/rust-coming-from-laravel-workflows.md`),
      `${locale} guide has no laravel-rust pin`);
  }
  const english = pins.find(pin => pin.file === guide);
  assert.deepEqual(new Set(pins.map(pin => pin.requirement)), new Set([english.requirement]));
  assert.deepEqual(pinFailures(pins, '0.1.4'), []);
});

test('the newest stable, unyanked release is compared', () => {
  assert.equal(newestStableVersion([
    {num: '0.10.0', yanked: true},
    {num: '0.4.0-rc.1', yanked: false},
    {num: '0.3.0', yanked: false},
    {num: '0.2.0', yanked: false},
  ]), '0.3.0');
});

test('only an exact normal dependency is accepted', () => {
  assert.equal(exactRequirement([
    {crate_id: 'laravel-rust', req: '^0.1', kind: 'dev'},
    {crate_id: 'laravel-rust', req: '=0.1.4', kind: 'normal'},
  ]), '0.1.4');
  assert.throws(() => exactRequirement([{crate_id: 'laravel-rust', req: '^0.1.4', kind: 'normal'}]), /not one exact release/);
  assert.throws(() => exactRequirement([]), /does not depend/);
});

test('the published pin is read from the newest crate release', async () => {
  const requested = [];
  const fetchImpl = async url => {
    requested.push(url);
    const body = url.endsWith('/dependencies')
      ? {dependencies: [{crate_id: 'laravel-rust', req: '=0.1.4', kind: 'normal'}]}
      : {versions: [{num: '0.3.0', yanked: false}, {num: '0.2.0', yanked: false}]};
    return {ok: true, json: async () => body};
  };
  assert.deepEqual(await publishedPin(fetchImpl), {crateVersion: '0.3.0', version: '0.1.4'});
  assert.deepEqual(requested, [
    'https://crates.io/api/v1/crates/durable-workflow-laravel',
    'https://crates.io/api/v1/crates/durable-workflow-laravel/0.3.0/dependencies',
  ]);
});

test('an unreachable crates.io fails after bounded retries with a clear message', async () => {
  let attempts = 0;
  const fetchImpl = async (_url, options) => {
    attempts += 1;
    assert.ok(options.signal, 'each request has a timeout');
    return {ok: false, status: 503, json: async () => ({})};
  };
  await assert.rejects(publishedPin(fetchImpl, {retryDelayMs: 0}),
    /Could not read the published durable-workflow-laravel release from crates\.io: GET https:\/\/crates\.io\/api\/v1\/crates\/durable-workflow-laravel failed after 3 attempts: HTTP 503/);
  assert.equal(attempts, 3);
});

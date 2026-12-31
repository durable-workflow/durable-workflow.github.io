const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {FEATURE_LABELS, SDKS, support} = require('../src/components/SdkSupport/support');
const {expandSdkSupport} = require('./render-sdk-support');

const root = path.join(__dirname, '..');

function olderOrEqual(left, right) {
  const [a, b] = [left, right].map(version => version.split('.').map(Number));
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] < b[i];
  return true;
}

const releases = JSON.parse(fs.readFileSync(path.join(root, 'static/stable-releases.json'), 'utf8')).artifacts;
const component = fs.readFileSync(path.join(root, 'src/components/SdkSupport/index.js'), 'utf8');

assert.deepEqual(Object.keys(support.features).sort(), Object.keys(FEATURE_LABELS).sort());
for (const [feature, entries] of Object.entries(support.features)) {
  assert.deepEqual(Object.keys(entries), Object.keys(SDKS), `${feature} must name every SDK in reader order`);
  assert.ok(component.includes(`message: '${FEATURE_LABELS[feature]}'`), `${feature} needs its label in the component`);
  for (const [sdk, entry] of Object.entries(entries)) {
    for (const key of Object.keys(entry)) assert.ok(['since', 'opt_in', 'supported'].includes(key), `${feature}.${sdk}.${key}`);
    if (entry.since === undefined) continue;
    assert.match(entry.since, /^\d+\.\d+\.\d+$/);
    assert.ok(olderOrEqual(entry.since, releases[`sdk-${sdk}`]), `${feature}.${sdk} names unreleased ${entry.since}`);
  }
}

// Every locale translates every message the component shows.
const ids = [...component.matchAll(/id: '(sdkSupport\.[A-Za-z]+)'/g)].map(match => match[1]);
assert.equal(ids.length, 9 + Object.keys(FEATURE_LABELS).length);
for (const locale of fs.readdirSync(path.join(root, 'i18n'))) {
  const file = path.join(root, 'i18n', locale, 'code.json');
  if (!fs.existsSync(file)) continue;
  const messages = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const id of ids) assert.ok(messages[id]?.message, `${locale} lacks ${id}`);
  assert.ok(messages['sdkSupport.since'].message.includes('{version}'), `${locale} sdkSupport.since needs {version}`);
}

// The capability table and at least one other page render each feature.
const users = {};
for (const name of fs.readdirSync(path.join(root, 'docs'), {recursive: true})) {
  if (!name.endsWith('.md')) continue;
  const text = fs.readFileSync(path.join(root, 'docs', name), 'utf8');
  for (const [, list] of text.matchAll(/<SdkSupport\s+features?="([^"]+)"/g)) {
    assert.ok(text.includes("import SdkSupport from '@site/src/components/SdkSupport';"), `${name} must import SdkSupport`);
    for (const feature of list.split(/\s+/)) (users[feature] ??= new Set()).add(name);
  }
  expandSdkSupport(text);
}
for (const feature of Object.keys(support.features)) {
  assert.ok(users[feature]?.has('capabilities.md'), `capabilities.md must render ${feature}`);
  assert.ok(users[feature].size > 1, `${feature} is rendered on one page only`);
}

assert.equal(
  expandSdkSupport('Support: <SdkSupport feature="service_calls" />.'),
  `Support: Go (${support.features.service_calls.go.since} and later), PHP (yes), Python (yes), Rust (${support.features.service_calls.rust.since} and later), TypeScript (${support.features.service_calls.typescript.since} and later).`,
);
assert.match(expandSdkSupport('<SdkSupport features="local_activities sticky_execution" />'),
  /^\| SDK \| Local activities \| Sticky execution \|\n\| --- \| --- \| --- \|\n\| Go \| [\d.]+ and later \| [\d.]+ and later, opt-in: `worker\.Config\.StickyExecution` \|/);
assert.throws(() => expandSdkSupport('<SdkSupport feature="nope" />'), /unknown feature nope/);
assert.throws(() => expandSdkSupport('<SdkSupport />'), /SdkSupport takes one/);
console.log(`SDK support: ${Object.keys(support.features).length} features checked`);

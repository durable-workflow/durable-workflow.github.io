#!/usr/bin/env node

// Keeps the TypeScript SDK conformance catalog consistent with itself, with
// the SDK neutrality contract and with the Platform Conformance page: every
// receipt and npm link names the qualified release, every GitHub link is
// pinned to a commit or a run, every scenario names its Native Server, and
// the page names the release the catalog qualifies.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const catalog = JSON.parse(read('static/platform-conformance/typescript-sdk-runtime-scenarios.json'));
const contract = JSON.parse(read('static/sdk-neutrality-contract.json'));
const conformance = contract.sdk_breadth_policy.first_party.typescript_sdk.conformance;

assert.strictEqual(catalog.category, conformance.category);
assert.deepStrictEqual(catalog.scenarios.map((scenario) => scenario.id), conformance.scenario_ids);

const {typescript_sdk: sdk, native_servers: servers} = catalog.published_artifacts;
assert.match(sdk.version, /^\d+\.\d+\.\d+$/);
assert.match(sdk.integrity, /^sha512-[A-Za-z0-9+/]+={0,2}$/);
assert.match(sdk.tarball_sha256, /^[0-9a-f]{64}$/);
assert.match(sdk.source_revision, /^[0-9a-f]{40}$/);

const ids = new Set(conformance.scenario_ids);
const served = new Set();
for (const server of servers) {
  assert.match(server.image_index, /^sha256:[0-9a-f]{64}$/, server.version);
  for (const id of server.scenarios) {
    assert.ok(ids.has(id), `${server.version} names unknown scenario ${id}`);
    served.add(id);
  }
}
assert.deepStrictEqual([...ids].filter((id) => !served.has(id)), [], 'every scenario names the Native Server it ran on');

for (const scenario of catalog.scenarios) {
  for (const [name, url] of Object.entries(scenario.evidence)) {
    const where = `${scenario.id} ${name}`;
    const receipt = /\/conformance\/receipts\/([^/]+)\//.exec(url);
    if (receipt) assert.strictEqual(receipt[1], sdk.version, `${where} names the receipts of another release`);
    const npm = /npmjs\.(?:org|com)\/(?:package\/)?@durable-workflow\/sdk\/(?:v\/)?([^/#]+)/.exec(url);
    if (npm) assert.strictEqual(npm[1], sdk.version, `${where} names another npm release`);
    if (url.startsWith('https://github.com/')) {
      assert.match(url, /\/(?:blob|tree)\/[0-9a-f]{40}\/|\/actions\/runs\/\d+$/, `${where} is not pinned to a commit or a run`);
    }
  }
}

const page = read('docs/platform-conformance.md').replace(/\s+/g, ' ');
assert.ok(page.includes(`TypeScript ${sdk.version} passed every scenario`), 'the Platform Conformance page names the qualified release');

console.log(`TypeScript conformance catalog: ${catalog.scenarios.length} scenarios for ${sdk.version}`);

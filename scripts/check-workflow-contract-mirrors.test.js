#!/usr/bin/env node

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {MIRRORS, checkWorkflowContractMirrors} = require('./check-workflow-contract-mirrors');

assert.deepStrictEqual(
  MIRRORS.map(entry => entry.mirror),
  [
    'static/compatibility-contract.json',
    'static/platform-conformance-contract.json',
    'static/platform-protocol-specs.json',
    'static/sdk-neutrality-contract.json',
  ],
);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-contract-mirrors-'));
const siteRoot = path.join(scratch, 'site');
const workflowRoot = path.join(scratch, 'workflow');
const mirrors = [
  {mirror: 'static/a.json', packaged: 'resources/a.json', owner: 'A'},
  {mirror: 'static/b.json', packaged: 'resources/b.json', owner: 'B'},
];

function write(root, relative, contents) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target, contents);
}

try {
  write(siteRoot, 'static/a.json', '{"version": 1}\n');
  write(workflowRoot, 'resources/a.json', '{"version": 1}\n');
  write(siteRoot, 'static/b.json', '{"version": 2}\n');
  write(workflowRoot, 'resources/b.json', '{"version": 2}\n');
  assert.deepStrictEqual(checkWorkflowContractMirrors({siteRoot, workflowRoot, mirrors}), []);

  // Same JSON value, different bytes: the mirror must be a byte copy.
  write(siteRoot, 'static/b.json', '{"version":2}\n');
  let failures = checkWorkflowContractMirrors({siteRoot, workflowRoot, mirrors});
  assert.strictEqual(failures.length, 1);
  assert.match(failures[0], /^static\/b\.json \(sha256 [0-9a-f]{64}\) differs from workflow resources\/b\.json/);
  assert.match(failures[0], /owned by B/);

  fs.rmSync(path.join(workflowRoot, 'resources/a.json'));
  failures = checkWorkflowContractMirrors({siteRoot, workflowRoot, mirrors});
  assert.strictEqual(failures.length, 2);
  assert.match(failures[0], /resources\/a\.json is missing from the workflow checkout \(A\)/);

  fs.rmSync(path.join(siteRoot, 'static/a.json'));
  failures = checkWorkflowContractMirrors({siteRoot, workflowRoot, mirrors});
  assert.match(failures[0], /static\/a\.json is missing from this site/);
} finally {
  fs.rmSync(scratch, {recursive: true, force: true});
}

console.log('Workflow contract mirror check tests passed.');

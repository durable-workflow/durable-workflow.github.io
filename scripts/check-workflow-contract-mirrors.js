#!/usr/bin/env node

// Checks that every workflow contract mirror under static/ is byte-identical
// to the packaged document in a checkout of durable-workflow/workflow.
//
// The workflow package owns these contracts and pins each packaged document
// to a MIRROR_SHA256 in its PHP class. This site publishes the same bytes.
// CI runs this against the workflow main branch, so a contract change merges
// in the workflow repository first and the mirror follows.
//
// Usage: node scripts/check-workflow-contract-mirrors.js <workflow checkout>

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');

const MIRRORS = [
  {
    mirror: 'static/compatibility-contract.json',
    packaged: 'resources/compatibility-contract.json',
    owner: 'Workflow\\V2\\Support\\SurfaceStabilityContract',
  },
  {
    mirror: 'static/platform-conformance-contract.json',
    packaged: 'resources/platform-conformance-contract.json',
    owner: 'Workflow\\V2\\Support\\PlatformConformanceSuite',
  },
  {
    mirror: 'static/platform-protocol-specs.json',
    packaged: 'resources/platform-protocol-specs.json',
    owner: 'Workflow\\V2\\Support\\PlatformProtocolSpecs',
  },
  {
    mirror: 'static/sdk-neutrality-contract.json',
    packaged: 'resources/sdk-neutrality-contract.json',
    owner: 'Workflow\\V2\\Support\\SdkNeutralityContract',
  },
];

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function checkWorkflowContractMirrors({siteRoot, workflowRoot, mirrors = MIRRORS}) {
  const failures = [];

  for (const {mirror, packaged, owner} of mirrors) {
    const mirrorPath = path.join(siteRoot, mirror);
    const packagedPath = path.join(workflowRoot, packaged);

    if (!fs.existsSync(mirrorPath)) {
      failures.push(`${mirror} is missing from this site.`);
      continue;
    }
    if (!fs.existsSync(packagedPath)) {
      failures.push(`${packaged} is missing from the workflow checkout (${owner}).`);
      continue;
    }

    const mirrorBytes = fs.readFileSync(mirrorPath);
    const packagedBytes = fs.readFileSync(packagedPath);
    if (!mirrorBytes.equals(packagedBytes)) {
      failures.push(
        `${mirror} (sha256 ${sha256(mirrorBytes)}) differs from workflow ` +
          `${packaged} (sha256 ${sha256(packagedBytes)}), owned by ${owner}. ` +
          `Copy the workflow file byte for byte; change the contract in the ` +
          `workflow repository first.`,
      );
    }
  }

  return failures;
}

function main(argv) {
  const workflowRoot = argv[2];
  if (!workflowRoot) {
    console.error('Usage: node scripts/check-workflow-contract-mirrors.js <workflow checkout>');
    return 2;
  }

  const failures = checkWorkflowContractMirrors({
    siteRoot: repoRoot,
    workflowRoot: path.resolve(workflowRoot),
  });
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`- ${failure}`);
    }
    return 1;
  }

  console.log(`Workflow contract mirrors match: ${MIRRORS.map(m => m.mirror).join(', ')}.`);
  return 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv);
}

module.exports = {MIRRORS, checkWorkflowContractMirrors};

#!/usr/bin/env node

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const repoRoot = path.join(__dirname, '..');
const catalog = require('../static/platform-protocol-specs.json');
const compatibility = require('../static/compatibility-contract.json');
const workerEntry = catalog.specs.worker_protocol_api;
const specUrl = new URL(workerEntry.spec_url);

assert.strictEqual(specUrl.origin, 'https://durable-workflow.github.io');
assert.strictEqual(
  specUrl.pathname,
  '/platform-protocol-specs/worker-protocol-api.openapi.yaml',
);

const specPath = path.join(repoRoot, 'static', specUrl.pathname.replace(/^\/+/, ''));
assert(fs.existsSync(specPath), 'the worker protocol catalog URL must resolve to a published file');

const spec = yaml.load(fs.readFileSync(specPath, 'utf8'));
assert.strictEqual(spec.info.title, workerEntry.spec_id);
assert.match(
  spec.info.version,
  /^[1-9][0-9]*$/,
  'the current worker OpenAPI document must have a positive integer identity',
);
assert(
  spec.components.responses.WorkflowTaskPollConflict.content['application/json']
    .schema.oneOf.some(
      branch => branch.$ref === '#/components/schemas/CachedPollTaskKindConflict',
    ),
  'the current worker OpenAPI must include the cached-poll conflict union branch',
);
const heartbeatDetails = spec.components.schemas.LocalActivityHeartbeatReport
  .properties.details;
assert.deepStrictEqual(
  heartbeatDetails.oneOf.map(branch => branch.type),
  ['array', 'object'],
  'local activity heartbeat details must preserve list and map JSON shapes',
);
assert.strictEqual(heartbeatDetails.oneOf[1].additionalProperties, true);

const localActivities =
  spec['x-durable-workflow-portable-worker-affinity-contract'].local_activities;
assert.strictEqual(
  localActivities.attempt_reports_required_from_protocol_version,
  '1.19',
);
assert.strictEqual(localActivities.retained_nested_object_unknown_fields, 'ignore');
assert.strictEqual(
  localActivities.strict_nested_object_shape_from_protocol_version,
  '1.19',
);

const localActivityCommand = spec.components.schemas.WorkflowCommand.allOf.find(
  branch => branch.if?.properties?.type?.const === 'record_local_activity',
);
assert(
  localActivityCommand,
  'the current worker OpenAPI must publish record_local_activity',
);
assert.strictEqual(
  localActivityCommand.then.properties.attempts[
    'x-durable-workflow-minimum-protocol-version'
  ],
  '1.19',
);
for (const schemaName of [
  'LocalActivityAttemptReport',
  'LocalActivityHeartbeatReport',
  'LocalActivityRetryPolicy',
]) {
  assert.strictEqual(
    spec.components.schemas[schemaName][
      'x-durable-workflow-minimum-protocol-version'
    ],
    '1.19',
    `${schemaName} must publish its protocol 1.19 field gate`,
  );
}

const negotiation = spec['x-durable-workflow-worker-protocol-negotiation'];
const contractNegotiation = compatibility.surface_families.worker_protocol.negotiation;
assert.strictEqual(
  negotiation.default_advertised_version,
  contractNegotiation.default_advertised_version,
);
assert.deepStrictEqual(
  negotiation.accepted_request_versions_by_default,
  contractNegotiation.accepted_request_versions_by_default,
);
assert.deepStrictEqual(negotiation.fail_closed_on, contractNegotiation.fail_closed_on);
assert.deepStrictEqual(
  negotiation.fail_closed_on,
  ['missing_header', 'malformed_version', 'different_major', 'minor_greater_than_advertised'],
);

console.log('Worker OpenAPI catalog resolution and document version passed.');

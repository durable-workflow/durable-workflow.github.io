// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { charge, fulfil } from './workflows.ts';

test('an order is charged', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);

  const handle = await env.start(fulfil, { args: ['order-7', 1999] });
  assert.deepEqual(await handle.result(), { orderId: 'order-7', receipt: 'receipt-order-7' });
});

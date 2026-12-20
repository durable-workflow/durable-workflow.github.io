// Extracted from docs/features/memo.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertMemo({ stage: 'charging', lines: [{ sku: 'sku-1', quantity: 2 }] });
  const receipt = await ctx.activity(charge, orderId);
  // A null value removes the key; other keys stay as they are.
  ctx.upsertMemo({ stage: 'charged', lines: null });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  memo: { source: 'checkout' },
});
console.log((await handle.describe()).raw['memo']);

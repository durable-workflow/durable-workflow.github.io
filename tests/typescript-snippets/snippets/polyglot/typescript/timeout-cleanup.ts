// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const releaseHold = defineActivity<[orderId: string], void>('orders.release-hold');

export const awaitPayment = defineWorkflow('orders.await-payment', async (ctx, orderId: string) => {
  try {
    await ctx.sleep(86_400);
    return 'expired';
  } catch (error) {
    if (error instanceof CancelledError && error.cancellationCause === 'timeout') {
      await ctx.activity(releaseHold, orderId);
    }
    throw error;
  }
});

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
await client.start(awaitPayment, {
  workflowId: 'order-42',
  taskQueue: 'orders',
  args: ['order-42'],
  runTimeoutSeconds: 3_600,
  timeoutCleanupSeconds: 300,
});

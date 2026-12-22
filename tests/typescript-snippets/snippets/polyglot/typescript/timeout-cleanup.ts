// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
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

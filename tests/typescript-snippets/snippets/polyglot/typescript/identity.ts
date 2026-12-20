// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const bill = defineActivity<[orderId: string], string>('orders.bill');

export const billing = defineWorkflow('orders.billing', async (ctx, orderId: string) => {
  ctx.logger.info('billing order', { orderId });
  const invoice = await ctx.activity(bill, orderId);
  ctx.logger.info('billed', { invoice });
  return { invoice, workflowId: ctx.workflowId, runId: ctx.runId };
});

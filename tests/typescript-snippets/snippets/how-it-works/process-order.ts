// Extracted from docs/how-it-works.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});

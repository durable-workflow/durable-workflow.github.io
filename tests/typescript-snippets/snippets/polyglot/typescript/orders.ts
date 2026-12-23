// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export type Order = { order_id: string };

export const ship = defineActivity<[order: Order], string>('orders.ship', {
  startToCloseTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [2] },
});

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  return await ctx.activity(ship, order);
});

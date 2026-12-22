// Extracted from docs/polyglot/cancellation.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  return await ctx.saga().run(async (saga) => {
    saga.addCompensation(releaseStock, orderId);
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  });
});

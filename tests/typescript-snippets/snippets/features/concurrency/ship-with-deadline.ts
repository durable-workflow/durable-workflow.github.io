// Extracted from docs/features/concurrency.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});

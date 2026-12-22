// Extracted from docs/polyglot/staged-patches.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});

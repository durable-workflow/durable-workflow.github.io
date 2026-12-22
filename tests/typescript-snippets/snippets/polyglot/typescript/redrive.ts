// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);

// Extracted from docs/testing.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { readFile } from 'node:fs/promises';
import { fromEnvelope } from '@durable-workflow/sdk';
import { type HistoryEvent, replay } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
});

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return await ctx.activity(charge, orderId, amount);
});

// An export calls the field `type`; replay() reads `event_type`.
const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
const events: HistoryEvent[] = run.history_events.map((event: { type: string }) => ({
  ...event,
  event_type: event.type,
}));
const result = await replay(chargeOrder, events, {
  input: ['1042', 4200],
  decodePayload: (payload) => fromEnvelope(payload),
});
if (result.outcome === 'nondeterminism') {
  throw new Error(result.nondeterminism.message);
}

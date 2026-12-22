// Extracted from docs/queues-vs-workflows.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ signal: AbortSignal.timeout(60_000) }), calls);
} finally {
  stop.abort();
  await running;
}

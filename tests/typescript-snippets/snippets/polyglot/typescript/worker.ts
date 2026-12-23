// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { processOrder, ship } from './orders.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  namespace: process.env.DURABLE_WORKFLOW_NAMESPACE ?? 'default',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(ship, async (_ctx, order) => `label for ${order.order_id}`),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
process.once('SIGTERM', () => stop.abort());
await worker.run({ signal: stop.signal });

// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';
import { fulfil } from './workflows.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const handle = await client.start(fulfil, {
  workflowId: 'order-42',
  taskQueue: 'orders',
  args: ['order-42', 1999],
  executionTimeoutSeconds: 86_400,
});
const { receipt } = await handle.result();
console.log(receipt); // 'receipt-order-42-1999'

const description = await handle.describe();
console.log(description.status, description.runId);

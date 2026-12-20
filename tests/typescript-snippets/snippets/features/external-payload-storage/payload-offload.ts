// Extracted from docs/features/external-payload-storage.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';
import { Worker } from '@durable-workflow/sdk/worker';

export const client = new Client({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_OPERATOR_TOKEN,
  externalPayloads: { offload: true },
});

export const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  taskQueue: 'billing',
  externalPayloads: { offload: true },
});

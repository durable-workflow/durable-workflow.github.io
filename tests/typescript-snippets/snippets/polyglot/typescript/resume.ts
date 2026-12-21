// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importRows = defineActivity<[rows: string[]], number>('imports.import-rows', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5 },
});

export const importRowsActivity = implementActivity(importRows, async (ctx, rows) => {
  const details = ctx.lastHeartbeatCheckpoint()?.details();
  const start = details !== undefined && !Array.isArray(details) && typeof details['next'] === 'number' ? details['next'] : 0;
  for (let index = start; index < rows.length; index++) {
    // Write rows[index] idempotently, then record the next row to import.
    await ctx.heartbeat({ current: index + 1, total: rows.length, details: { next: index + 1 } });
  }
  return rows.length;
});

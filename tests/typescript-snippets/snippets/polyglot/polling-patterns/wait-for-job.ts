// Extracted from docs/polyglot/polling-patterns.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

type Status = { done: false } | { done: true; result: string };

const checkJob = defineActivity<[jobId: string], Status>('jobs.check', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 5 },
});

export const waitForJob = defineWorkflow('jobs.wait', async (ctx, jobId: string) => {
  for (let check = 0; check < 100; check++) {
    const status = await ctx.activity(checkJob, jobId);
    if (status.done) {
      return status.result;
    }
    await ctx.sleep(30);
  }
  return ctx.continueAsNew([jobId]);
});

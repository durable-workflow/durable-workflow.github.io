// Extracted from docs/polyglot/polling-patterns.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const changed = defineSignal<[revision: number]>('changed');
export const applyRevision = defineActivity<[entityId: string, revision: number], void>('entities.apply-revision');

export const refreshEntity = defineWorkflow(
  'entities.refresh',
  async (ctx, entityId: string, applied: number = 0, pending: number = 0) => {
    let latest = pending;
    let changes = 0;
    ctx.setSignalHandler(changed, (revision) => {
      latest = Math.max(latest, revision);
      changes += 1;
    });
    for (let batch = 0; batch < 50; batch++) {
      await ctx.condition('first-change', () => latest > applied);
      // Wait until no new "changed" signal arrives for one minute.
      for (;;) {
        const seen = changes;
        const changedAgain = await ctx.condition('quiet-window', () => changes > seen, { timeout: 60 });
        if (!changedAgain) {
          break;
        }
      }
      applied = latest;
      await ctx.activity(applyRevision, entityId, applied);
    }
    return ctx.continueAsNew([entityId, applied, latest]);
  },
  { signals: [changed] },
);

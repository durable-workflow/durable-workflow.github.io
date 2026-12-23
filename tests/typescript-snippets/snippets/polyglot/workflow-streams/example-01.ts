// Extracted from docs/polyglot/workflow-streams.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const report = defineWorkflow('reports.daily', async (ctx) => {
  ctx.appendWorkflowStream('progress', [{ payload: { percent: 50 } }]);
  ctx.closeWorkflowStream('progress');
});

// Extracted from docs/defining-workflows/workflow-status.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';

export async function observe(client: Client): Promise<unknown> {
  const handle = client.handle('order-1042');
  const description = await handle.describe();
  console.log(description.runId, description.status, description.closedReason, description.isTerminal);
  return handle.result({ signal: AbortSignal.timeout(20_000) });
}

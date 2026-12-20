// Extracted from docs/features/cancel-and-terminate.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}

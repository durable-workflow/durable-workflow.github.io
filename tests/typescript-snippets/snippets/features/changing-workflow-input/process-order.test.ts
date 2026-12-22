// Extracted from docs/features/changing-workflow-input.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fromEnvelope } from '@durable-workflow/sdk';
import { type HistoryEvent, replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
  // An export calls the field `type`; replay() reads `event_type`.
  const events: HistoryEvent[] = run.history_events.map((event: { type: string }) => ({
    ...event,
    event_type: event.type,
  }));

  // Compares each step and the final result with the recording.
  const result = await replay(processOrder, events, {
    input: [{ id: '1042', amount: 4200 }],
    decodePayload: (payload) => fromEnvelope(payload),
  });
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});

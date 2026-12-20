// Extracted from docs/features/updates.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addNote = defineUpdate<[text: string], number>('add-note');
export const closeOrder = defineSignal<[]>('close');

export const collectOrder = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setUpdateHandler(
      addNote,
      (text) => {
        notes.push(text.trim());
        return notes.length;
      },
      {
        // Runs before the Server accepts the update. Throwing refuses it.
        validator: (text) => {
          if (text.trim() === '') {
            throw new Error('note text is required');
          }
        },
      },
    );
    await ctx.waitForSignal(closeOrder);
    return notes;
  },
  { signals: [closeOrder], updates: [addNote], updateValidators: [addNote] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const noteCount = await client
  .handle<string[]>('order-1042')
  .update(addNote, ['gift wrap'], { requestId: 'order-1042-gift-note' });

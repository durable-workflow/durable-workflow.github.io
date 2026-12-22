// Extracted from docs/polyglot/typescript.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);

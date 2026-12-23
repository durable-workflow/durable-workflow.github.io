// Extracted from docs/defining-workflows/activities.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');

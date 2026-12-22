// @ts-check

// Every page of docs/ is listed here. scripts/check-navigation.js checks it.

/**
 * @param {string} label
 * @param {string} description
 * @param {any[]} items
 */
const category = (label, description, items) => ({
  type: 'category',
  label,
  link: {type: 'generated-index', description},
  items,
});

/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
const sidebars = {
  tutorialSidebar: [
    'introduction',
    'quickstart',
    'second-workflow',
    'sample-app',
    'how-it-works',
    'queues-vs-workflows',
    'workflow-patterns',
    'comparing-workflow-engines',
    'capabilities',
    'laravel-adoption',
    category('Building workflows', 'Write workflows and activities in Go, PHP, Python, Rust or TypeScript, and test them.', [
      'defining-workflows/workflows',
      'defining-workflows/activities',
      'defining-workflows/starting-workflows',
      'defining-workflows/passing-data',
      'defining-workflows/workflow-id',
      'defining-workflows/workflow-status',
      'defining-workflows/workflow-api',
      'failures-and-recovery',
      'testing',
      category('Signals, updates and queries', 'Send data to a running workflow, wait for it, and read its state.', [
        'features/signals',
        'features/updates',
        'features/queries',
        'features/signal+timer',
        'features/debouncing',
        'features/message-streams',
        'polyglot/workflow-streams',
        'polyglot/workflow-signals',
      ]),
      category('Timers and schedules', 'Wait, set time limits, and start workflows on a schedule.', [
        'features/timers',
        'features/condition-waits',
        'features/timeouts',
        'features/schedules',
        'polyglot/polling-patterns',
      ]),
      category('Larger workflows', 'Run steps in parallel, split work into child workflows, undo steps, and keep histories short.', [
        'features/concurrency',
        'features/child-workflows',
        'features/sagas',
        'features/cancel-and-terminate',
        'polyglot/cancellation',
        'features/continue-as-new',
        'features/side-effects',
        'features/changing-workflow-input',
        'polyglot/service-operations',
      ]),
      category('Activities in depth', 'Heartbeats, options, and where an activity runs.', [
        'features/activity-execution-model',
        'polyglot/activity-options',
        'features/heartbeats',
        'features/local-activities',
        'features/worker-sessions',
        'polyglot/portable-worker-affinity',
        'features/sticky-execution',
      ]),
      category('Data and search', 'Find runs again, attach notes to them, and store or encrypt large values.', [
        'features/search-attributes',
        'polyglot/visibility-query-language',
        'features/memo',
        'features/external-payload-storage',
        'polyglot/payload-protection',
      ]),
      category('Changing running workflows', 'Deploy new workflow code while old runs are still open.', [
        'features/versioning',
        'polyglot/staged-patches',
        'polyglot/worker-compatibility-routing',
        'polyglot/worker-build-id-rollout',
      ]),
      category('Rules and limits', 'What workflow code may do, what is guaranteed, and how large a run may get.', [
        'constraints/overview',
        'constraints/workflow-constraints',
        'constraints/activity-constraints',
        'constraints/idempotent-vs-deterministic',
        'constraints/execution-guarantees',
        'constraints/structural-limits',
        'constraints/constraints-summary',
      ]),
    ]),
    category('SDKs', 'Guides for the Go, PHP, Python, Rust and TypeScript SDKs.', [
      'polyglot/go',
      'polyglot/php',
      'polyglot/python',
      'polyglot/rust',
      'polyglot/rust-coming-from-laravel-workflows',
      'polyglot/rust-migrate-4-to-5',
      'polyglot/rust-migrate-5-to-6',
      'polyglot/typescript',
      'polyglot/sdk-environment',
    ]),
    category('CLI', 'Install the dw operator client and look up its complete command surface.', [
      'polyglot/cli',
      'polyglot/cli-reference',
      'polyglot/cli-python-parity',
    ]),
    category('Running the Server', 'Install, configure, secure, watch, upgrade and repair the Server.', [
      'polyglot/server',
      'deployment',
      'polyglot/deployment-modes',
      'polyglot/database-support',
      'multi-node-checklist',
      'rolling-upgrades',
      'monitoring',
      'retention',
      'polyglot/namespace-auth-workers',
      'polyglot/task-queue-admission',
      'polyglot/runtime-migration',
      'polyglot/embedded-to-server',
      'waterline-operator-api',
      'waterline-migration',
      'compatibility',
      'support',
      category('Reference', 'Every setting and API endpoint of the Server.', [
        'polyglot/server-config-reference',
        'polyglot/server-api-reference',
        'polyglot/discover-server-support',
      ]),
    ]),
    category('External workers and protocol', 'Expose HTTP ingress, external workers, task queues, and protocol-level integrations.', [
      'polyglot/external-execution',
      'polyglot/invocable-carrier',
      'polyglot/invocable-php-handler',
      'polyglot/worker-protocol',
      'polyglot/workflow-task-commands',
      'polyglot/history-events',
      'polyglot/avro-value-protocol',
      'polyglot/avro-json-workers',
      'polyglot/prerelease-history-migration',
      'polyglot/task-matching-dispatch',
      'platform-protocol-specs',
      'platform-conformance',
      'sdk-neutrality',
    ]),
    category('AI and automation', 'Give coding agents and automation stable docs, manifests, commands, and workflow tools.', [
      'ai-agent-workflow-engine',
      'ai-assisted-development',
      'agent-operating-loop',
      'agent-tooling-contract',
    ]),
    'sponsors',
  ],
};

module.exports = sidebars;

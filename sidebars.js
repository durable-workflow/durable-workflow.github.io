// @ts-check

/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
const sidebars = {
  tutorialSidebar: [
    'introduction',
    'quickstart',
    'queues-vs-workflows',
    'workflow-patterns',
    'comparing-workflow-engines',
    'capabilities',
    'laravel-adoption',
    {
      type: 'category',
      label: 'Service Mode',
      link: {
        type: 'generated-index',
        description: 'Connect first-party Go, PHP, Python, Rust, or TypeScript clients and workers to a self-hosted Server. Turn on the Waterline operator UI built into the Server.',
      },
      items: [
        'polyglot/deployment-modes',
        'polyglot/runtime-migration',
        'polyglot/server',
        'polyglot/database-support',
        'polyglot/cancellation',
        'polyglot/workflow-streams',
        'polyglot/service-operations',
        'polyglot/payload-protection',
        'polyglot/workflow-signals',
        'polyglot/polling-patterns',
        {
          type: 'category',
          label: 'CLI',
          link: {
            type: 'generated-index',
            description: 'Install the dw operator client and look up its complete command surface.',
          },
          items: [
            'polyglot/cli',
            'polyglot/cli-reference',
          ],
        },
        {
          type: 'category',
          label: 'SDKs',
          link: {
            type: 'generated-index',
            description: 'Build service-mode clients and workers with the first-party Go, PHP, Python, Rust, and TypeScript SDKs.',
          },
          items: [
            'polyglot/go',
            'polyglot/php',
            'polyglot/python',
            'polyglot/rust',
            'polyglot/typescript',
            'polyglot/sdk-environment',
            'polyglot/activity-options',
          ],
        },
        'polyglot/cli-python-parity',
        'polyglot/server-config-reference',
        'polyglot/server-api-reference',
        'polyglot/discover-server-support',
        'polyglot/server-role-topology',
        'polyglot/namespace-auth-workers',
        'polyglot/worker-compatibility-routing',
        'polyglot/staged-patches',
        'polyglot/portable-worker-affinity',
        'polyglot/embedded-to-server',
      ],
    },
    {
      type: 'category',
      label: 'Run And Operate',
      link: {
        type: 'generated-index',
        description: 'Deploy, observe, diagnose, recover, and support running workflow fleets.',
      },
      items: [
        'deployment',
        'multi-node-checklist',
        'rolling-upgrades',
        'monitoring',
        'operator-operating-envelope',
        'waterline-operator-api',
        'waterline-migration',
        'compatibility',
        'platform-protocol-specs',
        'platform-conformance',
        'sdk-neutrality',
        'support',
      ],
    },
    {
      type: 'category',
      label: 'External Execution And Ingress',
      link: {
        type: 'generated-index',
        description: 'Expose HTTP ingress, external workers, task queues, and protocol-level integrations.',
      },
      items: [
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
        'polyglot/task-queue-admission',
        'polyglot/worker-build-id-rollout',
      ],
    },
    {
      type: 'category',
      label: 'AI And Automation',
      link: {
        type: 'generated-index',
        description: 'Give coding agents and automation stable docs, manifests, commands, and workflow tools.',
      },
      items: [
        'ai-agent-workflow-engine',
        'ai-assisted-development',
        'agent-operating-loop',
        'agent-tooling-contract',
      ],
    },
    'sponsors',
  ],
};

module.exports = sidebars;

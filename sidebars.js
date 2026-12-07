// @ts-check

/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
const sidebars = {
  tutorialSidebar: [
    'introduction',
    'quickstart',
    'capabilities',
    'laravel-adoption',
    {
      type: 'category',
      label: 'Service Mode',
      link: {
        type: 'generated-index',
        description: 'Connect first-party PHP, Python, or Rust clients and workers, or the Go SDK preview, to a self-hosted Server. Deploy Waterline separately against a Server-owned namespace.',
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
            description: 'Build service-mode clients and workers with the first-party PHP, Python, and Rust SDKs and the Go SDK preview.',
          },
          items: [
            'polyglot/php',
            'polyglot/python',
            'polyglot/rust',
            'polyglot/go',
            'polyglot/activity-options',
          ],
        },
        'polyglot/cli-python-parity',
        'polyglot/server-config-reference',
        'polyglot/server-api-reference',
        'polyglot/server-role-topology',
        'polyglot/namespace-auth-workers',
        'polyglot/worker-compatibility-routing',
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
        'rolling-upgrades',
        'monitoring',
        'operator-operating-envelope',
        'waterline-operator-api',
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
        'polyglot/avro-value-protocol',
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
        'mcp-workflows',
        'agent-tooling-contract',
      ],
    },
    'sponsors',
  ],
};

module.exports = sidebars;

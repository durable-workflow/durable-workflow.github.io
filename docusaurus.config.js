// @ts-check
// Note: type annotations allow type checking and IDEs autocompletion

const identityLinks = require('./static/identity/links.json');
const codeTheme = {
  plain: {color: '#E8EDEA', backgroundColor: '#0F1513'},
  styles: [
    {types: ['comment', 'prolog', 'doctype', 'cdata'], style: {color: '#9AA6A1'}},
    {types: ['keyword', 'selector', 'string', 'attr-value'], style: {color: '#5FE0A6'}},
    {types: ['function', 'class-name', 'number', 'boolean'], style: {color: '#B7C2BD'}},
  ],
};
const { artifactVersionRemarkPlugin } = require('./scripts/public-artifact-versions');

const cloudflareWebAnalytics = Object.freeze({
  provider: 'cloudflare-web-analytics',
  beaconUrl: 'https://static.cloudflareinsights.com/beacon.min.js',
  productionHostname: 'durable-workflow.com',
  cookieFree: true,
});
const cloudflareWebAnalyticsToken =
  process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN || '__CLOUDFLARE_WEB_ANALYTICS_TOKEN__';

function mobileNavigationReachabilityPlugin() {
  return {
    name: 'mobile-navigation-reachability',
    getClientModules() {
      return [require.resolve('./src/clientModules/mobileNavigationReachability')];
    },
  };
}

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'Durable Workflow',
  tagline: 'Durable execution for Go, PHP, Python, Rust, and TypeScript.',
  url: 'https://durable-workflow.com',
  baseUrl: '/',
  trailingSlash: true,
  onBrokenAnchors: 'throw',
  onBrokenLinks: 'throw',
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },
  favicon: 'img/favicon.ico',
  customFields: {
    analytics: cloudflareWebAnalytics,
  },
  scripts: [
    {
      src: '/analytics/cloudflare-web-analytics.js',
      type: 'module',
      'data-cloudflare-web-analytics-token': cloudflareWebAnalyticsToken,
    },
  ],

  organizationName: 'durable-workflow',
  projectName: 'durable-workflow.github.io',

  i18n: {
    defaultLocale: 'en',
    // Keep English first, then order languages by their displayed native names.
    locales: ['en', 'de', 'es', 'fr', 'pt-BR', 'uk', 'ja', 'zh-Hans'],
    localeConfigs: {
      en: {label: 'English', htmlLang: 'en'},
      de: {label: 'Deutsch', htmlLang: 'de'},
      es: {label: 'Español', htmlLang: 'es'},
      fr: {label: 'Français', htmlLang: 'fr'},
      'pt-BR': {label: 'Português (Brasil)', htmlLang: 'pt-BR'},
      uk: {label: 'Українська', htmlLang: 'uk'},
      ja: {label: '日本語', htmlLang: 'ja'},
      'zh-Hans': {label: '简体中文', htmlLang: 'zh-Hans'},
    },
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: require.resolve('./sidebars.js'),
          beforeDefaultRemarkPlugins: [artifactVersionRemarkPlugin],
          editUrl:
            'https://github.com/durable-workflow/durable-workflow.github.io/edit/main/',
          editLocalizedFiles: true,
        },
        blog: {
          showReadingTime: true,
          editUrl:
            'https://github.com/durable-workflow/durable-workflow.github.io/edit/main/',
        },
        sitemap: {
          // Docusaurus derives this from each route's source commit. The
          // post-build discovery patch adds the same signal to generated
          // artifacts and accounts for structured rendering dependencies.
          lastmod: 'date',
        },
        theme: {
          customCss: require.resolve('./src/css/custom.css'),
        },
      }),
    ],
  ],

  themes: [
    [
      require.resolve('./plugins/local-search'),
      {
        hashed: 'filename',
        indexBlog: false,
      },
    ],
  ],

  plugins: [
    mobileNavigationReachabilityPlugin,
    './plugins/keep-package-versions.js',
    [
      '@docusaurus/plugin-client-redirects',
      {
        // The docs are no longer versioned. Old /docs/2.0/ and /docs/1.x/
        // URLs open the current page with the same slug.
        createRedirects(existingPath) {
          if (existingPath.startsWith('/docs/')) {
            return [
              existingPath.replace('/docs/', '/docs/2.0/'),
              existingPath.replace('/docs/', '/docs/1.x/'),
            ];
          }

          return undefined;
        },
        redirects: [
          {from: '/blog/what-we-learned-testing-server-stacks', to: '/docs/polyglot/server/'},
          {from: '/blog/extending-laravel-workflow-to-support-spatie-laravel-tags', to: '/docs/features/search-attributes/'},
          // Categories of the navigation that were renamed or split.
          ...Object.entries({
            'service-mode': 'building-workflows',
            'embedded': 'building-workflows',
            'defining-workflows': 'building-workflows',
            'features': 'building-workflows',
            'constraints': 'building-workflows',
            'configuration': 'running-the-server',
            'run-and-operate': 'running-the-server',
            'external-execution-and-ingress': 'external-workers-and-protocol',
          }).map(([category, to]) => ({
            from: [`/docs/category/${category}`, `/docs/2.0/category/${category}`],
            to: `/docs/category/${to}`,
          })),
          {
            from: ['/docs/mcp-workflows', '/docs/2.0/mcp-workflows'],
            to: '/docs/agent-operating-loop#mcp-tool-design',
          },
          {
            from: [
              '/docs/contribute-a-sample',
              '/docs/2.0/contribute-a-sample',
              '/docs/conversational-workflows',
              '/docs/2.0/conversational-workflows',
            ],
            to: '/docs/sample-app',
          },
          {
            from: [
              '/docs/polyglot/server-role-topology',
              '/docs/2.0/polyglot/server-role-topology',
            ],
            to: '/docs/deployment#small-clustered-deployments',
          },
          {
            from: [
              '/docs/operator-operating-envelope',
              '/docs/2.0/operator-operating-envelope',
            ],
            to: '/docs/monitoring',
          },
          {
            from: '/docs',
            to: '/docs/introduction/',
          },
          {
            from: '/docs/2.0',
            to: '/docs/introduction/',
          },
          {
            from: [
              '/docs/1.x',
              '/docs/1.x/category/configuration',
              '/docs/1.x/category/constraints',
              '/docs/1.x/category/defining-workflows',
              '/docs/1.x/category/features',
            ],
            to: '/docs/introduction/',
          },
          {
            from: '/docs/2.0/server-setup',
            to: '/docs/polyglot/server',
          },
          {
            from: '/docs/2.0/cli',
            to: '/docs/polyglot/cli',
          },
          {
            from: '/docs/2.0/sdks/python',
            to: '/docs/polyglot/python',
          },
          {
            from: '/docs/2.0/configuration/worker-protocol',
            to: '/docs/polyglot/worker-protocol',
          },
          {
            from: [
              '/docs/configuration/pruning-workflows',
              '/docs/2.0/configuration/pruning-workflows',
              '/docs/1.x/configuration/pruning-workflows',
            ],
            to: '/docs/retention',
          },
          // Pages that became a section of another page.
          ...Object.entries({
            'features/changing-workflow-input': '/docs/features/versioning#decide',
            'polyglot/staged-patches': '/docs/features/versioning#staged-patches',
            'features/signal+timer': '/docs/features/condition-waits#wait-with-a-time-limit',
            'polyglot/activity-options': '/docs/defining-workflows/activities#options',
            'features/activity-execution-model': '/docs/defining-workflows/activities#choosing-a-primitive',
            'constraints/overview': '/docs/constraints/workflow-constraints',
            'constraints/constraints-summary': '/docs/constraints/workflow-constraints#replacements',
            'constraints/idempotent-vs-deterministic': '/docs/constraints/workflow-constraints',
            'constraints/activity-constraints': '/docs/constraints/execution-guarantees#activity-execution-is-at-least-once',
            'defining-workflows/workflow-id': '/docs/defining-workflows/starting-workflows#instance-ids-and-run-ids',
            'polyglot/workflow-signals': '/docs/features/signals#signal-with-start',
            'features/debouncing': '/docs/polyglot/polling-patterns#quiet-window',
            'polyglot/cancellation': '/docs/features/cancel-and-terminate',
            'polyglot/portable-worker-affinity': '/docs/capabilities',
            'features/portable-worker-affinity': '/docs/capabilities',
            'multi-node-checklist': '/docs/deployment#small-clustered-deployments',
            'polyglot/database-support': '/docs/deployment#database',
            'polyglot/worker-compatibility-routing': '/docs/polyglot/worker-build-id-rollout#build-ids',
            'rolling-upgrades': '/docs/polyglot/worker-build-id-rollout',
            'polyglot/task-matching-dispatch': '/docs/polyglot/task-queue-admission#task-matching',
            'waterline-operator-api': '/docs/polyglot/server-api-reference#waterline',
            'polyglot/discover-server-support': '/docs/compatibility#ask-the-server',
            'polyglot/deployment-modes': '/docs/laravel-adoption',
            'polyglot/prerelease-history-migration': '/docs/laravel-adoption',
            'polyglot/embedded-to-server': '/docs/laravel-adoption#from-embedded-v2',
            'polyglot/cli-python-parity': '/docs/capabilities',
            'sponsors': '/docs/support#sponsors',
            'waterline-migration': '/docs/monitoring#from-the-image',
            'agent-tooling-contract': '/docs/agent-operating-loop',
            'ai-assisted-development': '/docs/agent-operating-loop',
            'polyglot/external-execution': '/docs/polyglot/invocable-carrier',
            'polyglot/avro-json-workers': '/docs/polyglot/worker-without-sdk',
            'polyglot/invocable-php-handler': '/docs/polyglot/invocable-carrier#answer-the-request',
            'platform-conformance': 'https://github.com/durable-workflow/.github/blob/main/CONTRIBUTING.md#which-tests-a-change-has-to-pass',
            'sdk-neutrality': 'https://github.com/durable-workflow/.github/blob/main/CONTRIBUTING.md#which-tests-a-change-has-to-pass',
            'polyglot/rust-migrate-4-to-5': '/docs/polyglot/rust',
            'polyglot/rust-migrate-5-to-6': '/docs/polyglot/rust',
          }).map(([page, to]) => ({
            from: [`/docs/${page}`, `/docs/2.0/${page}`, `/docs/1.x/${page}`],
            to,
          })),
          // Pages that documented only the embedded Laravel library
          // (durable-workflow/workflow) point at the page that replaced them.
          ...Object.entries({
            'installation': '/docs/quickstart',
            'migration': '/docs/laravel-adoption',
            'configuration/options': '/docs/polyglot/server-config-reference',
            'configuration/publishing-config': '/docs/polyglot/server-config-reference',
            'configuration/database-connection': '/docs/polyglot/server-config-reference',
            'configuration/customization-matrix': '/docs/polyglot/server-config-reference',
            'configuration/ensuring-same-server': '/docs/capabilities',
            'configuration/microservices': '/docs/laravel-adoption',
            'features/events': '/docs/laravel-adoption',
            'features/webhooks': '/docs/polyglot/server-api-reference',
            'features/payload-protection': '/docs/polyglot/payload-protection',
            'features/service-operations': '/docs/polyglot/service-operations',
            'features/compensation-scopes': '/docs/features/sagas',
            'features/business-state-machines': '/docs/laravel-adoption',
          }).map(([page, to]) => ({
            from: [`/docs/${page}`, `/docs/2.0/${page}`, `/docs/1.x/${page}`],
            to,
          })),
        ],
      },
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      colorMode: {
        defaultMode: 'light',
        disableSwitch: false,
        respectPrefersColorScheme: true,
      },
      navbar: {
        title: 'Durable Workflow',
        logo: {
          alt: 'Workflow Logo',
          src: 'img/logo.svg',
        },
        items: [
          {type: 'doc', docId: 'introduction', position: 'left', label: 'Docs'},
          {
            type: 'custom-sdkSwitcher', position: 'left', label: 'SDKs',
            items: [
              {label: 'Go', href: identityLinks.go},
              {label: 'PHP', href: identityLinks.php},
              {label: 'Python', href: identityLinks.python},
              {label: 'Rust', href: identityLinks.rust},
              {label: 'TypeScript', href: identityLinks.typescript},
            ],
          },
          {to: '/blog', label: 'Blog', position: 'left'},
          {type: 'localeDropdown', position: 'right'},
          {href: identityLinks.github, label: 'GitHub', position: 'right'},
          {
            to: '/docs/introduction/', label: 'Get started', position: 'right',
            className: 'button button--primary dw-nav-cta',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Docs',
            items: [
              {
                label: 'Introduction',
                to: '/docs/introduction',
              },
              {
                label: 'Quickstart',
                to: '/docs/quickstart',
              },
            ],
          },
          {
            title: 'Community',
            items: [
              {
                label: 'Discord',
                href: 'https://discord.gg/xu5aDDpqVy',
              },
              {
                label: 'X',
                href: 'https://x.com/DurableWorkflow',
              },
            ],
          },
          {
            title: 'More',
            items: [
              {
                label: 'LLM Docs',
                href: 'https://durable-workflow.com/llms-full.txt',
              },
            ],
          },
        ],
        copyright: `Copyright © ${new Date().getFullYear()} <a href="https://durable-workflow.com">Durable Workflow</a>.`,
      },
      prism: {
        theme: codeTheme,
        darkTheme: codeTheme,
        additionalLanguages: ['php'],
      },
      image: 'img/social-card.png',
    }),
};

module.exports = config;

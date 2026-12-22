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
          ignorePatterns: [
            '/docs/constraints/idempotent-vs-deterministic',
            '/docs/constraints/idempotent-vs-deterministic/**',
          ],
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
          {
            from: [
              '/docs/category/service-mode',
              '/docs/2.0/category/service-mode',
              '/docs/category/embedded',
              '/docs/2.0/category/embedded',
              '/docs/category/defining-workflows',
              '/docs/2.0/category/defining-workflows',
              '/docs/category/features',
              '/docs/2.0/category/features',
              '/docs/category/constraints',
              '/docs/2.0/category/constraints',
            ],
            to: '/docs/category/building-workflows',
          },
          {
            from: [
              '/docs/category/run-and-operate',
              '/docs/2.0/category/run-and-operate',
              '/docs/category/configuration',
              '/docs/2.0/category/configuration',
            ],
            to: '/docs/category/running-the-server',
          },
          {
            from: [
              '/docs/category/external-execution-and-ingress',
              '/docs/2.0/category/external-execution-and-ingress',
            ],
            to: '/docs/category/external-workers-and-protocol',
          },
          {
            from: ['/docs/mcp-workflows', '/docs/2.0/mcp-workflows'],
            to: '/docs/agent-tooling-contract',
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
              '/docs/features/portable-worker-affinity',
              '/docs/2.0/features/portable-worker-affinity',
            ],
            to: '/docs/polyglot/portable-worker-affinity',
          },
          {
            from: [
              '/docs/polyglot/server-role-topology',
              '/docs/2.0/polyglot/server-role-topology',
            ],
            to: '/docs/multi-node-checklist',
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
          // Pages that documented only the embedded Laravel library
          // (durable-workflow/workflow) point at the page that replaced them.
          ...Object.entries({
            'installation': '/docs/quickstart',
            'migration': '/docs/laravel-adoption',
            'configuration/options': '/docs/polyglot/server-config-reference',
            'configuration/publishing-config': '/docs/polyglot/server-config-reference',
            'configuration/database-connection': '/docs/polyglot/server-config-reference',
            'configuration/customization-matrix': '/docs/polyglot/server-config-reference',
            'configuration/ensuring-same-server': '/docs/polyglot/portable-worker-affinity',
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
        respectPrefersColorScheme: false,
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
      },
      image: 'img/durable-workflow-2.0.png',
    }),
};

module.exports = config;

const stableReleaseSource = require('../static/stable-releases.json');

const STABLE_RELEASE_SCHEMA = 'durable-workflow.docs.stable-releases';
const STABLE_VERSION_PATTERN_SOURCE = '\\d+\\.\\d+\\.\\d+';
const REQUIRED_ARTIFACTS = Object.freeze([
  'cli',
  'helm-chart',
  'sdk-go',
  'sdk-php',
  'sdk-python',
  'sdk-rust',
  'sdk-typescript',
  'server',
  'waterline',
  'workflow',
]);

function readStableReleases(source = stableReleaseSource) {
  if (source?.schema !== STABLE_RELEASE_SCHEMA || source.schema_version !== 1) {
    throw new Error('stable-releases.json must use the Durable Workflow stable release schema v1');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(source.updated_at || '')) {
    throw new Error('stable-releases.json updated_at must use YYYY-MM-DD format');
  }

  const artifacts = source.artifacts || {};
  for (const name of REQUIRED_ARTIFACTS) {
    if (!new RegExp(`^${STABLE_VERSION_PATTERN_SOURCE}$`).test(artifacts[name] || '')) {
      throw new Error(`stable-releases.json artifacts.${name} must use MAJOR.MINOR.PATCH`);
    }
  }

  const unknown = Object.keys(artifacts).filter(name => !REQUIRED_ARTIFACTS.includes(name));
  if (unknown.length > 0) {
    throw new Error(`stable-releases.json contains unknown artifacts: ${unknown.join(', ')}`);
  }

  const chart = source.helm_chart;
  if (chart?.app_version !== artifacts.server) {
    throw new Error('stable-releases.json Helm app_version must match the selected Server version');
  }
  if (chart.repository !== 'oci://ghcr.io/durable-workflow/charts/durable-workflow') {
    throw new Error('stable-releases.json must identify the published Helm OCI repository');
  }
  for (const key of ['oci_manifest_digest', 'package_digest']) {
    if (!/^sha256:[a-f0-9]{64}$/.test(chart[key] || '')) {
      throw new Error(`stable-releases.json helm_chart.${key} must be a SHA256 digest`);
    }
  }
  if (!/^[a-f0-9]{40}$/.test(chart.source_commit || '')
      || !/^https:\/\/github\.com\/durable-workflow\/.+/.test(chart.qualification_url || '')) {
    throw new Error('stable-releases.json Helm pairing needs immutable source and qualification evidence');
  }

  return Object.freeze({...artifacts});
}

const ARTIFACT_VERSIONS = readStableReleases();
const HELM_CHART = Object.freeze({...stableReleaseSource.helm_chart});
const PUBLISHED_ARTIFACT_VERSIONS = ARTIFACT_VERSIONS;
const ARTIFACT_RELEASE_POLICY = Object.freeze({
  schema: STABLE_RELEASE_SCHEMA,
  schema_version: 1,
  product_train: '2.0.0',
  release_phase: 'stable',
  authorized_channels: Object.freeze(['stable']),
});

function assertStableVersion(artifact, version) {
  if (!new RegExp(`^${STABLE_VERSION_PATTERN_SOURCE}$`).test(version || '')) {
    throw new Error(`${artifact} must use a stable MAJOR.MINOR.PATCH version: ${version}`);
  }
  return version;
}

function productTrainVersionDetails(version) {
  return new RegExp(`^${STABLE_VERSION_PATTERN_SOURCE}$`).test(version || '')
    ? Object.freeze({channel: 'stable', sequence: null})
    : null;
}

function isAuthorizedProductTrainVersion(version) {
  return productTrainVersionDetails(version) !== null;
}

function assertAuthorizedProductTrainVersion(artifact, version) {
  return assertStableVersion(artifact, version);
}

function authorizedProductTrainVersionFormat() {
  return 'MAJOR.MINOR.PATCH';
}

function composerPrereleaseStability(version) {
  assertStableVersion('Composer package', version);
  return null;
}

function composerPackagePin(packageName, version) {
  return `${packageName}:${assertStableVersion(packageName, version)}`;
}

function pypiRegistryVersion(version) {
  return assertStableVersion('Python SDK', version);
}

function buildPythonPackageAuthority(versions = ARTIFACT_VERSIONS) {
  const version = pypiRegistryVersion(versions['sdk-python']);
  const exactReleaseUrl = `https://pypi.org/project/durable-workflow/${version}/`;
  return Object.freeze({
    package: 'durable-workflow',
    version,
    registryVersion: version,
    releasePhase: 'stable',
    exactReleaseUrl,
    exactReleaseJsonUrl: `https://pypi.org/pypi/durable-workflow/${version}/json`,
    canonicalProjectUrl: 'https://pypi.org/project/durable-workflow/',
    authorityUrl: exactReleaseUrl,
  });
}

function buildGoModuleAuthority(versions = ARTIFACT_VERSIONS) {
  const version = assertStableVersion('Go SDK', versions['sdk-go']);
  const moduleVersion = `v${version}`;
  return Object.freeze({
    module: 'go.durable-workflow.com/sdk',
    version,
    moduleVersion,
    readerReleaseUrl: `https://pkg.go.dev/go.durable-workflow.com/sdk@${moduleVersion}`,
    proxyInfoUrl: `https://proxy.golang.org/go.durable-workflow.com/sdk/@v/${moduleVersion}.info`,
  });
}

function buildRustPackageAuthority(versions = ARTIFACT_VERSIONS) {
  const version = assertStableVersion('Rust SDK', versions['sdk-rust']);
  return Object.freeze({
    crate: 'durable-workflow',
    version,
    readerReleaseUrl: `https://docs.rs/crate/durable-workflow/${version}`,
    registryReleaseUrl: `https://crates.io/api/v1/crates/durable-workflow/${version}`,
  });
}

function buildTypeScriptPackageAuthority(versions = ARTIFACT_VERSIONS) {
  const version = assertStableVersion('TypeScript SDK', versions['sdk-typescript']);
  return Object.freeze({
    package: '@durable-workflow/sdk',
    version,
    readerReleaseUrl: `https://www.npmjs.com/package/@durable-workflow/sdk/v/${version}`,
    registryReleaseUrl: `https://registry.npmjs.org/@durable-workflow/sdk/${version}`,
  });
}

// Native Server releases 3.0.0 through 3.0.2 are tagged `native-X.Y.Z` in the
// Server repository. PHP 2.x releases and later native releases (the next is
// 3.0.4) use the plain version as their Git tag.
const NATIVE_PREFIXED_SERVER_TAGS = Object.freeze(['3.0.0', '3.0.1', '3.0.2']);

// The takeover runbook rewrite qualified for the published 3.0.4 image landed
// after the 3.0.4 tag (server#992, merged with Security clearance), so it is
// linked at that merge commit rather than at the selected release tag.
const SERVER_TAKEOVER_RUNBOOK_COMMIT = 'a051f57fcc7e3605b301581ee9105461b3ef5815';

function serverGitTag(version) {
  assertStableVersion('Server', version);
  return NATIVE_PREFIXED_SERVER_TAGS.includes(version) ? `native-${version}` : version;
}

function productTrainVersion(versions = ARTIFACT_VERSIONS) {
  return assertStableVersion('Python SDK', versions['sdk-python']);
}

function buildArtifactPins(versions = ARTIFACT_VERSIONS, helmChart = HELM_CHART) {
  if (versions.server !== helmChart.app_version) {
    throw new Error('Artifact pins require a Helm appVersion paired with the selected Server');
  }
  const go = buildGoModuleAuthority(versions);
  const python = buildPythonPackageAuthority(versions);
  const rust = buildRustPackageAuthority(versions);
  const typescript = buildTypeScriptPackageAuthority(versions);
  const serverTag = serverGitTag(versions.server);

  return Object.freeze({
    cliPackageUrl: `https://github.com/durable-workflow/cli/releases/tag/${versions.cli}`,
    cliInstallerCommand: `curl -fsSL https://durable-workflow.com/install.sh | VERSION=${versions.cli} sh`,
    cliInstallerEnv: `VERSION=${versions.cli}`,
    cliPowerShellVersion: `$env:VERSION = "${versions.cli}"`,
    cliUpgradeCommand: `dw upgrade --tag=${versions.cli}`,
    cliUpgradeTag: `--tag=${versions.cli}`,
    cliVersion: versions.cli,
    goSdkVersion: go.version,
    goModuleVersion: go.moduleVersion,
    goModulePin: `${go.module}@${go.moduleVersion}`,
    goGetCommand: `go get ${go.module}@${go.moduleVersion}`,
    goPackageUrl: go.readerReleaseUrl,
    goReleaseUrl: `https://github.com/durable-workflow/sdk-go/releases/tag/${go.moduleVersion}`,
    phpSdkVersion: versions['sdk-php'],
    phpSdkPackageUrl: `https://packagist.org/packages/durable-workflow/sdk#${versions['sdk-php']}`,
    phpSdkComposerPackage: composerPackagePin('durable-workflow/sdk', versions['sdk-php']),
    phpSdkComposerInstallCommand: `composer require ${composerPackagePin('durable-workflow/sdk', versions['sdk-php'])}`,
    productTrainVersion: productTrainVersion(versions),
    releasePhase: 'stable',
    pythonSdkVersion: versions['sdk-python'],
    pythonQualifiedPackageUrl: python.exactReleaseUrl,
    pythonRegistryVersion: python.registryVersion,
    pythonPackagePin: `durable-workflow==${versions['sdk-python']}`,
    pythonPipInstallCommand: `pip install durable-workflow==${versions['sdk-python']}`,
    rustSdkVersion: versions['sdk-rust'],
    rustCrate: rust.crate,
    rustPackageUrl: rust.readerReleaseUrl,
    rustRegistryReleaseUrl: rust.registryReleaseUrl,
    rustCargoAddCommand: `cargo add durable-workflow@=${versions['sdk-rust']}`,
    rustCargoRequirement: `durable-workflow = "=${versions['sdk-rust']}"`,
    rustCratesIoUrl: 'https://crates.io/crates/durable-workflow',
    rustRepositoryUrl: 'https://github.com/durable-workflow/sdk-rust',
    rustDocumentationUrl: 'https://rust.durable-workflow.com/',
    typescriptSdkVersion: typescript.version,
    typescriptPackage: typescript.package,
    typescriptPackagePin: `${typescript.package}@${typescript.version}`,
    typescriptNpmInstallCommand: `npm install --save-exact ${typescript.package}@${typescript.version}`,
    typescriptPackageUrl: typescript.readerReleaseUrl,
    typescriptRegistryReleaseUrl: typescript.registryReleaseUrl,
    typescriptNpmUrl: 'https://www.npmjs.com/package/@durable-workflow/sdk',
    typescriptRepositoryUrl: 'https://github.com/durable-workflow/sdk-typescript',
    typescriptDocumentationUrl: 'https://typescript.durable-workflow.com/',
    serverVersion: versions.server,
    helmChartVersion: versions['helm-chart'],
    helmChartAppVersion: helmChart.app_version,
    helmChartRepository: helmChart.repository,
    helmChartInstallIdentity: `${helmChart.repository} --version ${versions['helm-chart']}`,
    helmChartSourceUrl: `https://github.com/durable-workflow/server/blob/${helmChart.source_commit}/k8s/helm/durable-workflow/Chart.yaml`,
    helmChartUpgradeUrl: `https://github.com/durable-workflow/server/blob/${helmChart.source_commit}/k8s/helm/durable-workflow/docs/UPGRADING.md`,
    helmChartQualificationUrl: helmChart.qualification_url,
    serverPackageUrl: `https://hub.docker.com/r/durableworkflow/server/tags?name=${versions.server}`,
    serverDockerHubImage: `durableworkflow/server:${versions.server}`,
    serverGhcrImage: `ghcr.io/durable-workflow/server:${versions.server}`,
    serverImageEnv: `DW_SERVER_IMAGE=durableworkflow/server:${versions.server}`,
    serverGitTag: serverTag,
    serverTakeoverRunbookUrl: `https://github.com/durable-workflow/server/blob/${SERVER_TAKEOVER_RUNBOOK_COMMIT}/docs/rust-server-upgrade-takeover.md`,
    serverComposeUrl: `https://raw.githubusercontent.com/durable-workflow/server/${serverTag}/docker-compose.published.yml`,
    serverComposeSourceUrl: `https://github.com/durable-workflow/server/blob/${serverTag}/docker-compose.published.yml`,
    waterlineVersion: versions.waterline,
    waterlinePackageUrl: `https://packagist.org/packages/durable-workflow/waterline#${versions.waterline}`,
    waterlineComposerPackage: composerPackagePin('durable-workflow/waterline', versions.waterline),
    workflowVersion: versions.workflow,
    workflowPackageUrl: `https://packagist.org/packages/durable-workflow/workflow#${versions.workflow}`,
    workflowComposerPackage: composerPackagePin('durable-workflow/workflow', versions.workflow),
    cliChannelInstallerCommand: 'curl -fsSL https://durable-workflow.com/install.sh | sh',
    cliChannelPowerShellCommand: 'irm https://durable-workflow.com/install.ps1 | iex',
  });
}

const PUBLISHED_ARTIFACT_PINS = buildArtifactPins();
const PYTHON_PACKAGE_AUTHORITY = buildPythonPackageAuthority();
const QUALIFIED_PYTHON_PACKAGE_AUTHORITY = PYTHON_PACKAGE_AUTHORITY;
const ARTIFACT_PINS = Object.freeze({
  ...PUBLISHED_ARTIFACT_PINS,
  qualificationAuthorityUrl: '/stable-releases.json',
  qualificationDate: stableReleaseSource.updated_at,
  pythonPublishedSdkVersion: PYTHON_PACKAGE_AUTHORITY.version,
  pythonPublishedRegistryVersion: PYTHON_PACKAGE_AUTHORITY.registryVersion,
  pythonPypiExactReleaseUrl: PYTHON_PACKAGE_AUTHORITY.exactReleaseUrl,
  pythonPypiExactReleaseJsonUrl: PYTHON_PACKAGE_AUTHORITY.exactReleaseJsonUrl,
  pythonPypiCanonicalProjectUrl: PYTHON_PACKAGE_AUTHORITY.canonicalProjectUrl,
  pythonPypiAuthorityUrl: PYTHON_PACKAGE_AUTHORITY.authorityUrl,
  publishedCliInstallerCommand: PUBLISHED_ARTIFACT_PINS.cliInstallerCommand,
  publishedCliUpgradeCommand: PUBLISHED_ARTIFACT_PINS.cliUpgradeCommand,
  publishedCliVersion: PUBLISHED_ARTIFACT_PINS.cliVersion,
  publishedPhpSdkComposerInstallCommand: PUBLISHED_ARTIFACT_PINS.phpSdkComposerInstallCommand,
  publishedPhpSdkComposerPackage: PUBLISHED_ARTIFACT_PINS.phpSdkComposerPackage,
  publishedPhpSdkPackageUrl: PUBLISHED_ARTIFACT_PINS.phpSdkPackageUrl,
  publishedPhpSdkVersion: PUBLISHED_ARTIFACT_PINS.phpSdkVersion,
  publishedRustCargoAddCommand: PUBLISHED_ARTIFACT_PINS.rustCargoAddCommand,
  publishedRustCargoRequirement: PUBLISHED_ARTIFACT_PINS.rustCargoRequirement,
  publishedRustSdkVersion: PUBLISHED_ARTIFACT_PINS.rustSdkVersion,
});

const SERVICE_MODE_SDK_ARTIFACTS = Object.freeze(['sdk-go', 'sdk-php', 'sdk-python', 'sdk-rust', 'sdk-typescript']);
const QUALIFIED_ARTIFACT_DEPLOYMENT_PATHS = Object.freeze([
  Object.freeze({id: 'self_hosted_service', label: 'Self-hosted service mode', required_artifacts: Object.freeze(['server']), choose_one_artifacts: SERVICE_MODE_SDK_ARTIFACTS, optional_artifacts: Object.freeze(['cli', 'helm-chart']), provisioned_components: Object.freeze([]), separately_deployed_components: Object.freeze(['waterline_service'])}),
  Object.freeze({id: 'embedded_laravel', label: 'Embedded Laravel', required_artifacts: Object.freeze(['workflow']), choose_one_artifacts: Object.freeze([]), optional_artifacts: Object.freeze(['waterline']), provisioned_components: Object.freeze([]), separately_deployed_components: Object.freeze([])}),
]);

const applicability = (service, embedded) => Object.freeze({self_hosted_service: service, embedded_laravel: embedded});
const QUALIFIED_ARTIFACT_MATRIX = Object.freeze([
  Object.freeze({artifact: 'server', label: 'Server', role: 'service_runtime', identity: ARTIFACT_PINS.serverDockerHubImage, packageUrl: ARTIFACT_PINS.serverPackageUrl, applicability: applicability('required', 'not_used')}),
  Object.freeze({artifact: 'helm-chart', label: 'Helm chart', role: 'optional_kubernetes_deployment', identity: ARTIFACT_PINS.helmChartInstallIdentity, packageUrl: ARTIFACT_PINS.helmChartSourceUrl, applicability: applicability('optional', 'not_used')}),
  Object.freeze({artifact: 'cli', label: 'CLI', role: 'service_operator_tool', identity: ARTIFACT_PINS.cliInstallerEnv, packageUrl: ARTIFACT_PINS.cliPackageUrl, applicability: applicability('optional', 'not_used')}),
  Object.freeze({artifact: 'workflow', label: 'Workflow', role: 'embedded_laravel_engine', identity: ARTIFACT_PINS.workflowComposerPackage, packageUrl: ARTIFACT_PINS.workflowPackageUrl, applicability: applicability('not_used', 'required')}),
  Object.freeze({artifact: 'waterline', label: 'Waterline Composer package', role: 'embedded_laravel_operator_ui', identity: ARTIFACT_PINS.waterlineComposerPackage, packageUrl: ARTIFACT_PINS.waterlinePackageUrl, applicability: applicability('separate_service_identity', 'optional')}),
  Object.freeze({artifact: 'sdk-go', label: 'Go SDK', role: 'service_mode_sdk', identity: ARTIFACT_PINS.goModulePin, packageUrl: ARTIFACT_PINS.goPackageUrl, applicability: applicability('choose_one', 'not_used')}),
  Object.freeze({artifact: 'sdk-php', label: 'PHP SDK', role: 'service_mode_sdk', identity: ARTIFACT_PINS.phpSdkComposerPackage, packageUrl: ARTIFACT_PINS.phpSdkPackageUrl, applicability: applicability('choose_one', 'not_used')}),
  Object.freeze({artifact: 'sdk-python', label: 'Python SDK', role: 'service_mode_sdk', identity: ARTIFACT_PINS.pythonPackagePin, packageUrl: ARTIFACT_PINS.pythonQualifiedPackageUrl, applicability: applicability('choose_one', 'not_used')}),
  Object.freeze({artifact: 'sdk-rust', label: 'Rust SDK', role: 'service_mode_sdk', identity: ARTIFACT_PINS.rustCargoRequirement, packageUrl: ARTIFACT_PINS.rustPackageUrl, applicability: applicability('choose_one', 'not_used')}),
  Object.freeze({artifact: 'sdk-typescript', label: 'TypeScript SDK', role: 'service_mode_sdk', identity: ARTIFACT_PINS.typescriptPackagePin, packageUrl: ARTIFACT_PINS.typescriptPackageUrl, applicability: applicability('choose_one', 'not_used')}),
]);

const QUALIFIED_ARTIFACT_TUPLE_AUTHORITY = Object.freeze({
  schema: STABLE_RELEASE_SCHEMA,
  schemaVersion: 1,
  meaning: 'stable_release_line',
  qualifiedOn: stableReleaseSource.updated_at,
  authorityUrl: '/stable-releases.json',
  artifactVersions: ARTIFACT_VERSIONS,
});

function buildArtifactDistributionSurfaces(versions = ARTIFACT_VERSIONS) {
  const python = buildPythonPackageAuthority(versions);
  const go = buildGoModuleAuthority(versions);
  return Object.freeze({
    'sdk-go': Object.freeze([
      Object.freeze({surface: 'go_module_proxy', module: go.module, version: go.moduleVersion, url: go.proxyInfoUrl}),
      Object.freeze({surface: 'source_repository', repository: 'durable-workflow/sdk-go', url: 'https://github.com/durable-workflow/sdk-go'}),
      Object.freeze({surface: 'api_documentation', url: 'https://pkg.go.dev/go.durable-workflow.com/sdk'}),
    ]),
    'sdk-php': Object.freeze([
      Object.freeze({surface: 'packagist_package', package: 'durable-workflow/sdk', version: versions['sdk-php'], url: 'https://packagist.org/packages/durable-workflow/sdk'}),
      Object.freeze({surface: 'source_repository', repository: 'durable-workflow/sdk-php', url: 'https://github.com/durable-workflow/sdk-php'}),
      Object.freeze({surface: 'api_documentation', url: 'https://php.durable-workflow.com/api/'}),
    ]),
    server: Object.freeze([
      Object.freeze({surface: 'docker_hub_container_image', registry: 'docker_hub', image: 'durableworkflow/server', tag: versions.server, reference: `durableworkflow/server:${versions.server}`}),
      Object.freeze({surface: 'ghcr_container_image', registry: 'ghcr', image: 'ghcr.io/durable-workflow/server', tag: versions.server, reference: `ghcr.io/durable-workflow/server:${versions.server}`}),
    ]),
    'helm-chart': Object.freeze([
      Object.freeze({surface: 'oci_helm_chart', repository: HELM_CHART.repository, version: versions['helm-chart'], app_version: HELM_CHART.app_version, manifest_digest: HELM_CHART.oci_manifest_digest, package_digest: HELM_CHART.package_digest, source_commit: HELM_CHART.source_commit, qualification_url: HELM_CHART.qualification_url}),
    ]),
    'sdk-python': Object.freeze([
      Object.freeze({surface: 'pypi_exact_release', package: python.package, version: python.version, registry_version: python.registryVersion, url: python.exactReleaseUrl, json_url: python.exactReleaseJsonUrl}),
      Object.freeze({surface: 'pypi_canonical_project_identity', package: python.package, url: python.canonicalProjectUrl, authority_role: 'project_identity_only'}),
      Object.freeze({surface: 'source_repository', repository: 'durable-workflow/sdk-python', url: 'https://github.com/durable-workflow/sdk-python'}),
      Object.freeze({surface: 'api_documentation', url: 'https://python.durable-workflow.com/'}),
    ]),
    waterline: Object.freeze([
      Object.freeze({surface: 'github_release', repository: 'durable-workflow/waterline', tag: versions.waterline, url: `https://github.com/durable-workflow/waterline/releases/tag/${versions.waterline}`}),
      Object.freeze({surface: 'packagist_package', package: 'durable-workflow/waterline', version: versions.waterline, url: 'https://packagist.org/packages/durable-workflow/waterline'}),
      Object.freeze({surface: 'docker_hub_container_image', registry: 'docker_hub', image: 'durableworkflow/waterline', tag: versions.waterline, reference: `durableworkflow/waterline:${versions.waterline}`}),
    ]),
    'sdk-rust': Object.freeze([
      Object.freeze({surface: 'crates_io_package', package: 'durable-workflow', version: versions['sdk-rust'], url: 'https://crates.io/crates/durable-workflow'}),
      Object.freeze({surface: 'source_repository', repository: 'durable-workflow/sdk-rust', url: 'https://github.com/durable-workflow/sdk-rust'}),
      Object.freeze({surface: 'api_documentation', url: 'https://rust.durable-workflow.com/'}),
    ]),
    'sdk-typescript': Object.freeze([
      Object.freeze({surface: 'npm_package', package: '@durable-workflow/sdk', version: versions['sdk-typescript'], url: 'https://www.npmjs.com/package/@durable-workflow/sdk'}),
      Object.freeze({surface: 'source_repository', repository: 'durable-workflow/sdk-typescript', url: 'https://github.com/durable-workflow/sdk-typescript'}),
      Object.freeze({surface: 'api_documentation', url: 'https://typescript.durable-workflow.com/'}),
    ]),
  });
}

const ARTIFACT_DISTRIBUTION_SURFACES = buildArtifactDistributionSurfaces();
const PUBLIC_ARTIFACT_SCAN_VERSION_PATTERN_SOURCE = STABLE_VERSION_PATTERN_SOURCE;
const ARTIFACT_PIN_PATTERNS = Object.freeze([]);
const ARTIFACT_TOKEN_PATTERN = /%%artifact\.([A-Za-z0-9]+)%%/g;

function resolveArtifactAlias(alias) {
  if (typeof alias !== 'string' || !alias.startsWith('$artifact.')) return alias;
  const pin = ARTIFACT_PINS[alias.slice('$artifact.'.length)];
  if (!pin) throw new Error(`Unknown artifact alias token: ${alias}`);
  return pin;
}

function replaceArtifactTokens(content, label = 'content', pins = ARTIFACT_PINS) {
  return String(content).replace(ARTIFACT_TOKEN_PATTERN, (token, pinName) => {
    if (!pins[pinName]) throw new Error(`${label} contains unknown artifact token ${token}`);
    return pins[pinName];
  });
}

function replaceArtifactTokensInMarkdownAst(node) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.value === 'string') node.value = replaceArtifactTokens(node.value, `markdown ${node.type || 'node'}`);
  if (typeof node.url === 'string') node.url = replaceArtifactTokens(node.url, `markdown ${node.type || 'node'} URL`);
  if (Array.isArray(node.children)) node.children.forEach(replaceArtifactTokensInMarkdownAst);
}

function artifactVersionRemarkPlugin() {
  return tree => replaceArtifactTokensInMarkdownAst(tree);
}

module.exports = {
  ARTIFACT_DISTRIBUTION_SURFACES,
  ARTIFACT_PIN_PATTERNS,
  ARTIFACT_PINS,
  ARTIFACT_RELEASE_POLICY,
  ARTIFACT_VERSIONS,
  PUBLISHED_ARTIFACT_PINS,
  PUBLISHED_ARTIFACT_VERSIONS,
  PUBLIC_ARTIFACT_SCAN_VERSION_PATTERN_SOURCE,
  PYTHON_PACKAGE_AUTHORITY,
  QUALIFIED_ARTIFACT_DEPLOYMENT_PATHS,
  QUALIFIED_ARTIFACT_MATRIX,
  QUALIFIED_ARTIFACT_TUPLE_AUTHORITY,
  QUALIFIED_PYTHON_PACKAGE_AUTHORITY,
  REQUIRED_ARTIFACTS,
  STABLE_RELEASE_SCHEMA,
  assertAuthorizedProductTrainVersion,
  artifactVersionRemarkPlugin,
  authorizedProductTrainVersionFormat,
  buildArtifactDistributionSurfaces,
  buildArtifactPins,
  buildGoModuleAuthority,
  buildPythonPackageAuthority,
  buildRustPackageAuthority,
  buildTypeScriptPackageAuthority,
  composerPrereleaseStability,
  isAuthorizedProductTrainVersion,
  productTrainVersion,
  productTrainVersionDetails,
  pypiRegistryVersion,
  readArtifactVersions: readStableReleases,
  readPublishedArtifactVersions: readStableReleases,
  readStableReleases,
  replaceArtifactTokens,
  resolveArtifactAlias,
  serverGitTag,
};

// The Rust Laravel guide installs `laravel-rust` alongside
// `durable-workflow-laravel`, whose normal dependency pins the framework.
// Each documented Cargo requirement must accept that published pin.
const fs = require('node:fs');
const path = require('node:path');
const semver = require('semver');

const INTEGRATION_CRATE = 'durable-workflow-laravel';
const PINNED_CRATE = 'laravel-rust';
const CRATES_API = 'https://crates.io/api/v1/crates';
const USER_AGENT = 'durable-workflow-docs-qualification (https://github.com/durable-workflow/durable-workflow.github.io)';
const PIN_PATTERN = /laravel-rust@([^\s`'"]+)/g;
const CARGO_REQUIREMENT = /^(?<operator>[=~^]?)(?<version>\d+(?:\.\d+){0,2})$/;
const STABLE_VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

function docRoots(root) {
  const roots = [path.join(root, 'docs'), path.join(root, 'versioned_docs')];
  const i18n = path.join(root, 'i18n');
  if (fs.existsSync(i18n)) {
    for (const locale of fs.readdirSync(i18n)) {
      roots.push(path.join(i18n, locale, 'docusaurus-plugin-content-docs'));
    }
  }
  return roots.filter(directory => fs.existsSync(directory));
}

function pinsInText(text, file) {
  const pins = [];
  text.split('\n').forEach((line, index) => {
    for (const match of line.matchAll(PIN_PATTERN)) {
      pins.push({file, line: index + 1, requirement: match[1]});
    }
  });
  return pins;
}

function docPins(root) {
  const pins = [];
  const visit = directory => {
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(file);
      } else if (/\.mdx?$/.test(entry.name)) {
        const relative = path.relative(root, file).split(path.sep).join('/');
        pins.push(...pinsInText(fs.readFileSync(file, 'utf8'), relative));
      }
    }
  };
  docRoots(root).forEach(visit);
  return pins;
}

function pinFailures(pins, expected) {
  if (pins.length === 0) {
    return [`no ${PINNED_CRATE}@<requirement> install example found in the docs`];
  }
  return pins
    .filter(pin => !acceptsPublishedPin(pin.requirement, expected))
    .map(pin => `${pin.file}:${pin.line}: installs ${PINNED_CRATE}@${pin.requirement}, `
      + `but ${INTEGRATION_CRATE} requires ${PINNED_CRATE} =${expected}`);
}

function acceptsPublishedPin(requirement, expected) {
  const match = CARGO_REQUIREMENT.exec(requirement);
  if (!match) return false;
  const {operator, version} = match.groups;
  // Cargo treats a bare requirement as a caret range, including a full version.
  return semver.satisfies(expected, `${operator || '^'}${version}`);
}

// Rebuilding a registry version from its numeric parts keeps only digits and dots.
function versionParts(version) {
  return STABLE_VERSION.exec(version).slice(1).map(Number);
}

function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function newestStableVersion(versions) {
  const stable = versions
    .filter(version => !version.yanked && STABLE_VERSION.test(version.num))
    .map(version => version.num)
    .sort(compareVersions);
  if (stable.length === 0) {
    throw new Error(`${INTEGRATION_CRATE} has no published stable release`);
  }
  return versionParts(stable.at(-1)).join('.');
}

function exactRequirement(dependencies) {
  const dependency = dependencies.find(entry => entry.crate_id === PINNED_CRATE && entry.kind === 'normal');
  if (!dependency) {
    throw new Error(`${INTEGRATION_CRATE} does not depend on ${PINNED_CRATE}`);
  }
  const match = /^=\s*(\d+\.\d+\.\d+)$/.exec(dependency.req.trim());
  if (!match) {
    throw new Error(`${INTEGRATION_CRATE} requires ${PINNED_CRATE} ${dependency.req}, not one exact release`);
  }
  return versionParts(match[1]).join('.');
}

const REQUEST_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 15000;

// crates.io is outside this repository, so a slow or failing registry gets a bounded number of
// attempts, each with its own timeout, and then a failure that says what could not be read.
async function getJson(url, fetchImpl, retryDelayMs, attempt = 1) {
  try {
    const response = await fetchImpl(url, {
      headers: {'User-Agent': USER_AGENT, Accept: 'application/json'},
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    if (attempt < REQUEST_ATTEMPTS) {
      await new Promise(resolve => setTimeout(resolve, attempt * retryDelayMs));
      return getJson(url, fetchImpl, retryDelayMs, attempt + 1);
    }
    const cause = error.cause?.message ? ` (${error.cause.message})` : '';
    throw new Error(`Could not read the published ${INTEGRATION_CRATE} release from crates.io: `
      + `GET ${url} failed after ${REQUEST_ATTEMPTS} attempts: ${error.message}${cause}. `
      + 'Re-run the job when crates.io is reachable.');
  }
}

async function publishedPin(fetchImpl = fetch, {retryDelayMs = 2000} = {}) {
  const crate = await getJson(`${CRATES_API}/${INTEGRATION_CRATE}`, fetchImpl, retryDelayMs);
  const crateVersion = newestStableVersion(crate.versions || []);
  const {dependencies} = await getJson(`${CRATES_API}/${INTEGRATION_CRATE}/${crateVersion}/dependencies`,
    fetchImpl, retryDelayMs);
  return {crateVersion, version: exactRequirement(dependencies || [])};
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const {crateVersion, version} = await publishedPin();
  const pins = docPins(root);
  const failures = pinFailures(pins, version);
  if (failures.length) {
    console.error(`${INTEGRATION_CRATE} ${crateVersion} requires ${PINNED_CRATE} =${version}.`);
    console.error(failures.join('\n'));
    process.exitCode = 1;
    return;
  }
  console.log(`${pins.length} documented requirements accept ${INTEGRATION_CRATE} ${crateVersion}: ${PINNED_CRATE} =${version}.`);
}

module.exports = {docPins, pinsInText, pinFailures, newestStableVersion, exactRequirement, publishedPin};

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

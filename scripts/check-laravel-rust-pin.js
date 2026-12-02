// The Rust Laravel guide tells readers to install `laravel-rust@=X` next to
// `durable-workflow-laravel`. That crate pins one exact `laravel-rust` release, and
// Cargo accepts only one 0.1.x release per build, so a stale pin breaks the install.
// This check compares every docs pin with the pin in the newest published crate.
const fs = require('node:fs');
const path = require('node:path');

const INTEGRATION_CRATE = 'durable-workflow-laravel';
const PINNED_CRATE = 'laravel-rust';
const CRATES_API = 'https://crates.io/api/v1/crates';
const USER_AGENT = 'durable-workflow-docs-qualification (https://github.com/durable-workflow/durable-workflow.github.io)';
const PIN_PATTERN = /laravel-rust@(=?)([^\s`'"]+)/g;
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
      pins.push({file, line: index + 1, exact: match[1] === '=', version: match[2]});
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
    return [`no ${PINNED_CRATE}@=<version> install pin found in the docs`];
  }
  return pins
    .filter(pin => !pin.exact || pin.version !== expected)
    .map(pin => `${pin.file}:${pin.line}: installs ${PINNED_CRATE}@${pin.exact ? '=' : ''}${pin.version}, `
      + `but ${INTEGRATION_CRATE} requires ${PINNED_CRATE} =${expected}`);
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

async function getJson(url, fetchImpl, attempt = 1, attempts = 3) {
  try {
    const response = await fetchImpl(url, {headers: {'User-Agent': USER_AGENT, Accept: 'application/json'}});
    if (!response.ok) {
      throw new Error(`GET ${url} returned ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    if (attempt >= attempts) {
      throw error;
    }
    await new Promise(resolve => setTimeout(resolve, attempt * 2000));
    return getJson(url, fetchImpl, attempt + 1, attempts);
  }
}

async function publishedPin(fetchImpl = fetch) {
  const crate = await getJson(`${CRATES_API}/${INTEGRATION_CRATE}`, fetchImpl);
  const crateVersion = newestStableVersion(crate.versions || []);
  const {dependencies} = await getJson(`${CRATES_API}/${INTEGRATION_CRATE}/${crateVersion}/dependencies`, fetchImpl);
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
  console.log(`${pins.length} docs pins match ${INTEGRATION_CRATE} ${crateVersion}: ${PINNED_CRATE} =${version}.`);
}

module.exports = {docPins, pinsInText, pinFailures, newestStableVersion, exactRequirement, publishedPin};

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

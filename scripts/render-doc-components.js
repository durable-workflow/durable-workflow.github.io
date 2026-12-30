const protocolCatalog = require('../static/platform-protocol-specs.json');
const {PLATFORMS} = require('../src/components/CliInstall/platforms');
const {expandPlatformProtocolCatalog} = require('./render-platform-protocol-catalog');
const {expandSdkSupport} = require('./render-sdk-support');
const {expandCliCommands} = require('./update-cli-commands');

// Lists each install command once, with every platform it is for.
function renderCliInstall() {
  const commands = new Map();
  for (const {label, shell, command} of PLATFORMS) {
    const entry = commands.get(command) ?? {shell, labels: []};
    entry.labels.push(label);
    commands.set(command, entry);
  }
  return [...commands].map(([command, {shell, labels}]) => [
    `**${labels.join(', ')}**`, '', `\`\`\`${shell}`, command, '```',
  ].join('\n')).join('\n\n');
}

function renderAuthorityIdentity(manifestUrl) {
  return `The machine-readable authority is published at ${manifestUrl} with schema \`${
    protocolCatalog.schema}\`, version \`${protocolCatalog.version}\`.`;
}

// Writes what page components show into Markdown, for readers that don't run them.
function expandDocComponents(content) {
  return expandCliCommands(expandSdkSupport(expandPlatformProtocolCatalog(content)))
    .replace(/^<CliInstall\s*\/>/gm, () => renderCliInstall())
    .replace(/^<PublicAuthorityIdentity\b[^>]*?manifestUrl="([^"]+)"\s*\/>/gm,
      (_, manifestUrl) => renderAuthorityIdentity(manifestUrl))
    .replace(/^<ThemedImage\b[^>]*?\balt="([^"]+)"\s*\/>/gm, (_, alt) => alt);
}

module.exports = {expandDocComponents};

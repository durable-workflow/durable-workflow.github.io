const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
// The settings of the published Server: SETTINGS in its src/settings.rs.
const published = require('../tests/fixtures/server-settings-3.79.0.json');
const locales = ['en', 'uk', 'es', 'pt-BR', 'zh-Hans', 'ja', 'fr', 'de'];

function referenceRows(markdown, locale) {
  const rows = new Map();
  for (const line of markdown.split('\n')) {
    const match = /^\|\s*`(DW_[A-Z0-9_]+)`\s*\|/.exec(line);
    if (!match) continue;
    const name = match[1];
    if (rows.has(name)) throw new Error(`${locale}: duplicate configuration row ${name}`);
    const cells = line.split(/(?<!\\)\|/).slice(1, -1).map(cell => cell.trim());
    if (cells.length !== 3 || cells.some(cell => !cell || cell === '-')) {
      throw new Error(`${locale}: ${name} needs its default and its purpose`);
    }
    rows.set(name, cells);
  }
  return rows;
}

// Checks one language and returns the names that its table describes.
function checkReference(markdown, locale = 'en', settings = published.settings) {
  const rows = referenceRows(markdown, locale);
  for (const [, name] of markdown.matchAll(/`(DW_[A-Z0-9_]*[A-Z0-9])`/g)) {
    if (!settings.includes(name)) {
      throw new Error(`${locale}: Server ${published.server_version} has no setting ${name}`);
    }
  }
  return [...rows.keys()];
}

function checkAllReferences() {
  let english;
  for (const locale of locales) {
    const filename = locale === 'en'
      ? path.join(root, 'docs/polyglot/server-config-reference.md')
      : path.join(root, 'i18n', locale, 'docusaurus-plugin-content-docs/current/polyglot/server-config-reference.md');
    const names = checkReference(fs.readFileSync(filename, 'utf8'), locale);
    english ??= names;
    if (names.join() !== english.join()) {
      throw new Error(`${locale}: the table must have the same settings in the same order as the English one`);
    }
    console.log(`${locale}: ${names.length} Server ${published.server_version} settings`);
  }
}

if (require.main === module) {
  try {
    checkAllReferences();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {checkReference};

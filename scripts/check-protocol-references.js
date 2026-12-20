#!/usr/bin/env node

// Checks that the workflow-task command reference and the history event
// reference name exactly what Native Server records and accepts.
//
// scripts/validation/native-protocol-inventory.json lists the event types a
// Native run's history can hold and the workflow-task commands Native
// advertises in `supported_workflow_task_commands`. The check fails when:
//
// - an English reference page lacks a heading for a listed name, or has a
//   heading for a name the inventory does not list;
// - a translated reference page lacks a heading the English page has;
// - with a Server checkout (.server-authority inside this checkout, as CI
//   makes it, or ../server beside it), the inventory differs from what the
//   Server source declares:
//   `HISTORY_EVENT_TYPES` in src/runtime/workflow_import.rs, and the
//   `supported_workflow_task_commands` list built in src/runtime/store.rs.
//
// - the published history event schema
//   (static/platform-protocol-specs/history-event-payloads.schema.json) does
//   not list every event type in the inventory in its
//   `$defs.historyEventType` enum, or pins a payload under `$defs.payloads`
//   for a type the enum lacks;
// - with a Server checkout that carries the schema
//   (resources/platform-protocol-specs/history-event-payloads.schema.json),
//   the two copies differ.
//
// So a new Native event type or command fails this check until the
// inventory, both reference pages and the published schema describe it.
//
// Usage: node scripts/check-protocol-references.js [--require-server]
//
// --require-server fails when neither Server checkout exists.

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const INVENTORY = 'scripts/validation/native-protocol-inventory.json';
const PAGES = {
  history_event_types: 'polyglot/history-events.md',
  workflow_task_commands: 'polyglot/workflow-task-commands.md',
};
const LOCALES = ['de', 'es', 'fr', 'ja', 'pt-BR', 'uk', 'zh-Hans'];
const HISTORY_SCHEMA = 'platform-protocol-specs/history-event-payloads.schema.json';

// A reference entry is a level-3 heading holding one code span, with an
// optional explicit anchor: ### `SignalReceived` {#signalreceived}
const ENTRY_HEADING = /^### `([A-Za-z_]+)`(?:\s+\{#[a-z0-9_-]+\})?\s*$/gm;

function documentedNames(markdown) {
  return [...markdown.matchAll(ENTRY_HEADING)].map(match => match[1]);
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

// The module file for `segments` under src/runtime, following
// `#[path = "..."] mod name;` declarations.
function moduleFile(runtimeDir, segments) {
  let file = null;
  let dir = runtimeDir;
  for (const segment of segments) {
    const parent = file ?? path.join(runtimeDir, 'mod.rs');
    const source = fs.existsSync(parent) ? read(parent) : '';
    const declared = new RegExp(
      `#\\[path = "([^"]+)"\\]\\s*(?:pub(?:\\([a-z]+\\))?\\s+)?mod ${segment};`).exec(source);
    const candidates = declared
      ? [path.join(path.dirname(parent), declared[1])]
      : [path.join(dir, `${segment}.rs`), path.join(dir, segment, 'mod.rs')];
    file = candidates.find(candidate => fs.existsSync(candidate));
    if (!file) {
      throw new Error(`Cannot find module ${segments.join('::')} under ${runtimeDir}.`);
    }
    dir = path.join(path.dirname(file), segment);
  }
  return file;
}

function stringConstant(file, name) {
  const match = new RegExp(`const ${name}: &str = "([^"]+)";`).exec(read(file));
  if (!match) {
    throw new Error(`Cannot find const ${name}: &str in ${file}.`);
  }
  return match[1];
}

// A string literal, `super::a::b::NAME`, or a name `file` imports with
// `use super::a::NAME as ALIAS;` or defines itself.
function resolveItem(runtimeDir, file, item) {
  const literal = /^"([^"]+)"$/.exec(item);
  if (literal) {
    return literal[1];
  }
  const qualified = /^super::((?:[a-z_]+::)+)([A-Z_]+)$/.exec(item);
  if (qualified) {
    const segments = qualified[1].split('::').filter(Boolean);
    return stringConstant(moduleFile(runtimeDir, segments), qualified[2]);
  }
  if (/^[A-Z_]+$/.test(item)) {
    const alias = new RegExp(`use super::((?:[a-z_]+::)+)([A-Z_]+) as ${item};`).exec(read(file));
    if (alias) {
      return resolveItem(runtimeDir, file, `super::${alias[1]}${alias[2]}`);
    }
    return stringConstant(file, item);
  }
  throw new Error(`Cannot resolve ${item} in ${file}.`);
}

function listItems(body) {
  return body.split(',').map(item => item.trim()).filter(Boolean);
}

function nativeHistoryEventTypes(serverRoot) {
  const runtimeDir = path.join(serverRoot, 'src', 'runtime');
  const file = path.join(runtimeDir, 'workflow_import.rs');
  const match = /pub\(super\) const HISTORY_EVENT_TYPES: &\[&str\] = &\[([^\]]*)\];/.exec(read(file));
  if (!match) {
    throw new Error(`Cannot find HISTORY_EVENT_TYPES in ${file}.`);
  }
  return listItems(match[1]).map(item => resolveItem(runtimeDir, file, item));
}

function nativeWorkflowTaskCommands(serverRoot) {
  const runtimeDir = path.join(serverRoot, 'src', 'runtime');
  const file = path.join(runtimeDir, 'store.rs');
  const source = read(file);
  const initial = /json!\(\{"supported_workflow_task_commands":\s*\[([^\]]*)\]/.exec(source);
  if (!initial) {
    throw new Error(`Cannot find the supported_workflow_task_commands list in ${file}.`);
  }
  const pushed = [...source.matchAll(
    /value\["supported_workflow_task_commands"\]\s*\.as_array_mut\(\)\s*\.expect\("[^"]*"\)\s*\.push\(json!\(([^()]+)\)\);/g,
  )].map(match => match[1]);
  return [...listItems(initial[1]), ...pushed].map(item => resolveItem(runtimeDir, file, item));
}

function difference(left, right) {
  const other = new Set(right);
  return [...new Set(left)].filter(name => !other.has(name));
}

function duplicates(names) {
  return names.filter((name, index) => names.indexOf(name) !== index);
}

function checkProtocolReferences({siteRoot = repoRoot, serverRoot = null, locales = LOCALES} = {}) {
  const failures = [];
  const inventory = JSON.parse(read(path.join(siteRoot, INVENTORY)));

  for (const [key, page] of Object.entries(PAGES)) {
    const expected = inventory[key];
    if (!Array.isArray(expected) || expected.length === 0) {
      failures.push(`${INVENTORY} has no ${key} list.`);
      continue;
    }
    for (const name of duplicates(expected)) {
      failures.push(`${INVENTORY} lists ${name} twice in ${key}.`);
    }
    const english = path.join(siteRoot, 'docs', page);
    if (!fs.existsSync(english)) {
      failures.push(`docs/${page} is missing.`);
      continue;
    }
    const documented = documentedNames(read(english));
    for (const name of duplicates(documented)) {
      failures.push(`docs/${page} has two entries for ${name}.`);
    }
    for (const name of difference(expected, documented)) {
      failures.push(`docs/${page} has no entry for ${name}, which ${INVENTORY} lists in ${key}.`);
    }
    for (const name of difference(documented, expected)) {
      failures.push(`docs/${page} has an entry for ${name}, which ${INVENTORY} does not list in ${key}.`);
    }
    for (const locale of locales) {
      const relative = `i18n/${locale}/docusaurus-plugin-content-docs/current/${page}`;
      const translated = path.join(siteRoot, relative);
      if (!fs.existsSync(translated)) {
        failures.push(`${relative} is missing.`);
        continue;
      }
      const names = documentedNames(read(translated));
      for (const name of difference(documented, names)) {
        failures.push(`${relative} has no entry for ${name}.`);
      }
      for (const name of difference(names, documented)) {
        failures.push(`${relative} has an entry for ${name}, which the English page lacks.`);
      }
    }
  }

  failures.push(...historySchemaFailures(siteRoot, serverRoot, inventory.history_event_types ?? []));

  if (serverRoot) {
    const native = {
      history_event_types: nativeHistoryEventTypes(serverRoot),
      workflow_task_commands: nativeWorkflowTaskCommands(serverRoot),
    };
    for (const [key, names] of Object.entries(native)) {
      const listed = inventory[key] ?? [];
      for (const name of difference(names, listed)) {
        failures.push(`Native declares ${name} (${key}), but ${INVENTORY} does not list it. ` +
          `Document it in docs/${PAGES[key]} and every translation, then add it.`);
      }
      for (const name of difference(listed, names)) {
        failures.push(`${INVENTORY} lists ${name} (${key}), but Native no longer declares it.`);
      }
    }
  }
  return failures;
}

// The published history event schema must accept every event type a Native
// history can hold, and the Server's copy, when it has one, must be the same
// bytes.
function historySchemaFailures(siteRoot, serverRoot, eventTypes) {
  const relative = `static/${HISTORY_SCHEMA}`;
  const file = path.join(siteRoot, relative);
  if (!fs.existsSync(file)) {
    return [`${relative} is missing.`];
  }
  const text = read(file);
  const schema = JSON.parse(text);
  const listed = schema?.$defs?.historyEventType?.enum ?? [];
  const failures = [];
  for (const name of difference(eventTypes, listed)) {
    failures.push(`${relative} does not list ${name}, which ${INVENTORY} lists in history_event_types. ` +
      'Add it to $defs.historyEventType and publish a catalog bump.');
  }
  for (const name of Object.keys(schema?.$defs?.payloads ?? {})) {
    if (!listed.includes(name)) {
      failures.push(`${relative} pins a payload for ${name}, which its $defs.historyEventType does not list.`);
    }
  }
  if (serverRoot) {
    const serverCopy = path.join(serverRoot, 'resources', HISTORY_SCHEMA);
    if (fs.existsSync(serverCopy) && read(serverCopy) !== text) {
      failures.push(`${relative} differs from the Server's resources/${HISTORY_SCHEMA}. ` +
        'Publish the same bytes in both.');
    }
  }
  return failures;
}

// The Server checkout is looked up at fixed places only, never from input.
const SERVER_CHECKOUTS = [
  path.join(repoRoot, '.server-authority'),
  path.join(repoRoot, '..', 'server'),
];

function serverCheckout() {
  return SERVER_CHECKOUTS.find(root =>
    fs.existsSync(path.join(root, 'src', 'runtime', 'workflow_import.rs'))) ?? null;
}

module.exports = {
  checkProtocolReferences,
  documentedNames,
  nativeHistoryEventTypes,
  nativeWorkflowTaskCommands,
};

if (require.main === module) {
  const serverRoot = serverCheckout();
  if (!serverRoot && process.argv.includes('--require-server')) {
    console.error(`No Server checkout at ${SERVER_CHECKOUTS.join(' or ')}.`);
    process.exit(1);
  }
  const failures = checkProtocolReferences({serverRoot});
  if (failures.length) {
    console.error(`Protocol reference check failed:\n- ${failures.join('\n- ')}`);
    process.exit(1);
  }
  console.log(serverRoot
    ? `Protocol references match the inventory and the Server source at ${serverRoot}.`
    : 'Protocol references match the inventory. Check out the Server at ../server to compare it with the Server source.');
}

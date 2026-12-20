#!/usr/bin/env node

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  checkProtocolReferences,
  documentedNames,
  nativeHistoryEventTypes,
  nativeWorkflowTaskCommands,
} = require('./check-protocol-references');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'protocol-references-'));
const siteRoot = path.join(scratch, 'site');
const serverRoot = path.join(scratch, 'server');
const locales = ['de'];

function write(root, relative, contents) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target, contents);
}

function page(names) {
  return `# Reference\n\nIntro.\n\n${names.map(name => `### \`${name}\` {#${name.toLowerCase()}}\n\nText.\n`).join('\n')}`;
}

function schema(events, payloads = {}) {
  return JSON.stringify({$defs: {historyEventType: {type: 'string', enum: events}, payloads}}, null, 2) + '\n';
}

function site({events, commands, translatedEvents = events, translatedCommands = commands, inventory,
  schemaEvents = inventory.history_event_types}) {
  write(siteRoot, 'scripts/validation/native-protocol-inventory.json', JSON.stringify(inventory));
  write(siteRoot, 'static/platform-protocol-specs/history-event-payloads.schema.json', schema(schemaEvents));
  write(siteRoot, 'docs/polyglot/history-events.md', page(events));
  write(siteRoot, 'docs/polyglot/workflow-task-commands.md', page(commands));
  write(siteRoot, 'i18n/de/docusaurus-plugin-content-docs/current/polyglot/history-events.md', page(translatedEvents));
  write(siteRoot, 'i18n/de/docusaurus-plugin-content-docs/current/polyglot/workflow-task-commands.md',
    page(translatedCommands));
}

function server(eventTypes, extraCommand) {
  write(serverRoot, 'src/runtime/mod.rs', [
    '#[path = "service_calls.rs"]',
    'pub(super) mod service_calls;',
    'mod flags;',
    'mod scopes;',
  ].join('\n'));
  write(serverRoot, 'src/runtime/flags.rs', 'pub(super) const ACTIVATED: &str = "FlagsActivated";\n');
  write(serverRoot, 'src/runtime/scopes.rs', 'pub(super) const REQUEST_COMMAND: &str = "request_scope";\n');
  write(serverRoot, 'src/runtime/service_calls.rs', '#[path = "authored_calls.rs"]\npub(super) mod authored;\n');
  write(serverRoot, 'src/runtime/authored_calls.rs', 'pub(crate) const COMMAND: &str = "start_service";\n');
  write(serverRoot, 'src/runtime/workflow_import.rs', [
    'use super::flags::ACTIVATED as FLAGS_ACTIVATED;',
    'pub(super) const HISTORY_EVENT_TYPES: &[&str] = &[',
    `    ${eventTypes.map(name => (name === 'FlagsActivated' ? 'FLAGS_ACTIVATED' : `"${name}"`)).join(', ')},`,
    '];',
  ].join('\n'));
  write(serverRoot, 'src/runtime/store.rs', [
    'const LOCAL: &str = "record_local";',
    'fn capabilities() -> Value {',
    '    let mut value = json!({"supported_workflow_task_commands": ["start_timer", "complete_workflow"],',
    '        "other": true});',
    '    value["supported_workflow_task_commands"]',
    '        .as_array_mut()',
    '        .expect("commands")',
    '        .push(json!(super::scopes::REQUEST_COMMAND));',
    '    value["supported_workflow_task_commands"].as_array_mut().expect("commands")',
    '        .push(json!(super::service_calls::authored::COMMAND));',
    extraCommand ? `    value["supported_workflow_task_commands"].as_array_mut().expect("commands").push(json!(${extraCommand}));` : '',
    '    value',
    '}',
  ].join('\n'));
}

try {
  assert.deepStrictEqual(
    documentedNames('### `A` {#a}\n\n#### `B`\n\n### `C`\n\n### Not code\n\n### `D` trailing\n'),
    ['A', 'C'],
  );

  const events = ['WorkflowStarted', 'FlagsActivated', 'WorkflowCompleted'];
  const commands = ['start_timer', 'complete_workflow', 'request_scope', 'start_service'];
  server(events);
  assert.deepStrictEqual(nativeHistoryEventTypes(serverRoot), events);
  assert.deepStrictEqual(nativeWorkflowTaskCommands(serverRoot), commands);

  const inventory = {history_event_types: events, workflow_task_commands: commands};
  site({events, commands, inventory});
  assert.deepStrictEqual(checkProtocolReferences({siteRoot, serverRoot, locales}), []);
  assert.deepStrictEqual(checkProtocolReferences({siteRoot, locales}), []);

  // Native adds a command and an event type the references lack.
  server([...events, 'TimerFired'], 'LOCAL');
  let failures = checkProtocolReferences({siteRoot, serverRoot, locales});
  assert.strictEqual(failures.length, 2);
  assert.match(failures[0], /^Native declares TimerFired \(history_event_types\)/);
  assert.match(failures[1], /^Native declares record_local \(workflow_task_commands\)/);

  // The inventory names it, but the pages do not yet.
  site({events, commands, inventory: {history_event_types: [...events, 'TimerFired'],
    workflow_task_commands: [...commands, 'record_local']}});
  failures = checkProtocolReferences({siteRoot, serverRoot, locales});
  assert.deepStrictEqual(failures, [
    'docs/polyglot/history-events.md has no entry for TimerFired, which ' +
      'scripts/validation/native-protocol-inventory.json lists in history_event_types.',
    'docs/polyglot/workflow-task-commands.md has no entry for record_local, which ' +
      'scripts/validation/native-protocol-inventory.json lists in workflow_task_commands.',
  ]);

  // A removed Native name, an extra page entry and a stale translation.
  server(events);
  site({
    events: [...events, 'Invented'],
    commands,
    translatedEvents: ['WorkflowStarted'],
    inventory: {history_event_types: [...events, 'Gone'], workflow_task_commands: commands},
  });
  failures = checkProtocolReferences({siteRoot, serverRoot, locales});
  assert.ok(failures.some(failure => /has no entry for Gone/.test(failure)), failures.join('\n'));
  assert.ok(failures.some(failure => /entry for Invented, which .* does not list/.test(failure)), failures.join('\n'));
  assert.ok(failures.some(failure => /de\/.*history-events\.md has no entry for FlagsActivated/.test(failure)),
    failures.join('\n'));
  assert.ok(failures.some(failure => /lists Gone \(history_event_types\), but Native no longer declares it/.test(failure)),
    failures.join('\n'));

  // The published history schema lacks an inventory event type, pins a
  // payload for a type it does not list, or differs from the Server's copy.
  server(events);
  site({events, commands, inventory, schemaEvents: ['WorkflowStarted', 'WorkflowCompleted', 'PhpOnly']});
  failures = checkProtocolReferences({siteRoot, serverRoot, locales});
  assert.deepStrictEqual(failures, [
    'static/platform-protocol-specs/history-event-payloads.schema.json does not list FlagsActivated, which ' +
      'scripts/validation/native-protocol-inventory.json lists in history_event_types. ' +
      'Add it to $defs.historyEventType and publish a catalog bump.',
  ]);
  site({events, commands, inventory});
  write(siteRoot, 'static/platform-protocol-specs/history-event-payloads.schema.json',
    schema(events, {Invented: {type: 'object'}}));
  failures = checkProtocolReferences({siteRoot, locales});
  assert.deepStrictEqual(failures, [
    'static/platform-protocol-specs/history-event-payloads.schema.json pins a payload for Invented, ' +
      'which its $defs.historyEventType does not list.',
  ]);
  site({events, commands, inventory});
  write(serverRoot, 'resources/platform-protocol-specs/history-event-payloads.schema.json', schema(events));
  assert.deepStrictEqual(checkProtocolReferences({siteRoot, serverRoot, locales}), []);
  write(serverRoot, 'resources/platform-protocol-specs/history-event-payloads.schema.json', schema([...events, 'Other']));
  failures = checkProtocolReferences({siteRoot, serverRoot, locales});
  assert.strictEqual(failures.length, 1);
  assert.match(failures[0], /differs from the Server's resources\/platform-protocol-specs\/history-event-payloads\.schema\.json/);
  fs.rmSync(path.join(serverRoot, 'resources'), {recursive: true});

  // An unresolvable Server constant is an error, not a silent omission.
  write(serverRoot, 'src/runtime/workflow_import.rs',
    'pub(super) const HISTORY_EVENT_TYPES: &[&str] = &["WorkflowStarted", MISSING];');
  assert.throws(() => nativeHistoryEventTypes(serverRoot), /Cannot find const MISSING/);
} finally {
  fs.rmSync(scratch, {recursive: true, force: true});
}

// The checked-in inventory and pages agree.
assert.deepStrictEqual(checkProtocolReferences(), []);

console.log('Protocol reference check tests passed.');

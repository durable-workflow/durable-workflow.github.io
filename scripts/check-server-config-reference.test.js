const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {checkReference} = require('./check-server-config-reference');
const source = fs.readFileSync(path.join(__dirname, '../docs/polyglot/server-config-reference.md'), 'utf8');
const variable = 'DW_WORKER_LONG_POLL_MAX_CONCURRENT';
const row = source.split('\n').find(line => line.startsWith(`| \`${variable}\` |`));

test('the reference names only settings of the published Server', () => {
  assert.ok(checkReference(source).includes(variable));
  assert.throws(() => checkReference(`${source}\nSet \`DW_NO_SUCH_SETTING\`.`), /has no setting DW_NO_SUCH_SETTING/);
});

test('configuration rows retain a populated default and purpose', () => {
  const cells = row.split('|');
  for (const column of [2, 3]) {
    const incomplete = [...cells];
    incomplete[column] = ' ';
    assert.throws(() => checkReference(source.replace(row, incomplete.join('|'))), /needs its default and its purpose/);
  }
});

test('a setting has one row', () => {
  assert.throws(() => checkReference(source.replace(row, `${row}\n${row}`)), /duplicate configuration row/);
});

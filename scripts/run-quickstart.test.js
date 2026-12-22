const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {GREETINGS, commands, printsResult} = require('./run-quickstart.js');

const page = fs.readFileSync(path.join(__dirname, '../docs/quickstart.md'), 'utf8');

for (const language of Object.keys(GREETINGS)) {
  test(`the quickstart has complete commands for ${language}`, () => {
    const {server, steps} = commands(page, language);
    assert.match(server, /docker run -d --name durable-workflow-server/);
    assert.match(steps[0], new RegExp(`durable-workflow-${language}-quickstart`));
    assert.doesNotMatch(server + steps.join(''), /%%/);
  });
}

test('a changed clean-up is noticed', () => {
  assert.throws(() => commands(page.replace('docker volume rm durable-workflow-quickstart', ''), 'go'), /clean-up/);
});

test('the result is found in JSON and in a Python dict', () => {
  assert.ok(printsResult('status=completed\nresult={"greeting":"Hello, Go!","language":"go"}\n', 'Go'));
  assert.ok(printsResult("result={'greeting': 'Hello, Python!', 'language': 'python'}\n", 'Python'));
  assert.ok(!printsResult('result=null\n', 'Go'));
});

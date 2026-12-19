const assert = require('node:assert/strict');
const test = require('node:test');
const {extractExamples, expectedFixture, fixtureDifferences, checkPins} = require('./check-typescript-snippets');

const fence = '```';

test('TypeScript blocks are extracted in page order, named by title or position', () => {
  const source = [
    `${fence}ts title="workflows.ts"`, 'export const a = 1;', fence, '',
    `${fence}typescript`, 'const b = 2;', fence, '',
    `${fence}go`, 'package main', fence, '',
    `${fence}ts`, 'const c = 3;', fence, '',
  ].join('\n');
  assert.deepEqual(extractExamples(source), [
    {name: 'workflows.ts', code: 'export const a = 1;\n'},
    {name: 'example-01.ts', code: 'const b = 2;\n'},
    {name: 'example-02.ts', code: 'const c = 3;\n'},
  ]);
});

test('a TS heredoc in a shell block is an example named by its file', () => {
  const source = [
    `${fence}bash`, 'mkdir app', "cat > main.ts <<'TS'", "console.log('hi');", 'TS', '', 'node main.ts', fence,
    `${fence}bash`, "cat > main.go <<'GO'", 'package main', 'GO', fence,
  ].join('\n');
  assert.deepEqual(extractExamples(source), [{name: 'main.ts', code: "console.log('hi');\n"}]);
});

test('two examples with one name are refused', () => {
  const source = [`${fence}ts title="a.ts"`, '1', fence, `${fence}ts title="a.ts"`, '2', fence].join('\n');
  assert.throws(() => extractExamples(source, 'x.md'), /two TypeScript examples are named a\.ts/);
});

test('a title that is not a .ts file name is refused', () => {
  assert.throws(() => extractExamples(`${fence}ts title="../a.ts"\n1\n${fence}\n`, 'x.md'), /not a \.ts file name/);
});

test('fixture differences name missing, stale and extra files', () => {
  assert.deepEqual(fixtureDifferences({a: '1', b: '2'}, {b: '3', c: '4'}), [
    'missing a', 'out of date b', 'no longer in the guides c',
  ]);
});

test('the guides contain TypeScript examples, and the SDK pin is the stable release', () => {
  assert.ok(Object.keys(expectedFixture()).length > 0);
  assert.match(checkPins(), /^\d+\.\d+\.\d+$/);
});

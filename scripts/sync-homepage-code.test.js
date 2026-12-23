const assert = require('node:assert/strict');
const {test} = require('node:test');
const {check, excerpt} = require('./sync-homepage-code');

test('joins the marked parts without their indentation', () => {
  const source = ['package x', '// homepage:start', 'func a() {', '\treturn', '}', '// homepage:end', 'other',
    '\t// homepage:start', '\tb()', '\t// homepage:end'].join('\n');
  assert.equal(excerpt(source, 'x.go'), 'func a() {\n    return\n}\n\nb()');
  assert.equal(excerpt('# homepage:start\ncharge\n# homepage:end\n', 'x.py'), 'charge');
});

test('refuses a file without complete markers', () => {
  assert.throws(() => excerpt('charge', 'x.py'), /no homepage:start/);
  assert.throws(() => excerpt('# homepage:start\ncharge', 'x.py'), /without homepage:end/);
  assert.throws(() => excerpt('# homepage:end', 'x.py'), /without its counterpart/);
});

test('needs all five languages, full commits and a short example', () => {
  const entry = (language) => ({language, commit: 'a'.repeat(40), code: Array(12).fill('x').join('\n')});
  const five = ['go', 'php', 'python', 'rust', 'typescript'].map(entry);
  check(five);
  assert.throws(() => check(five.slice(1)), /Expected go php/);
  assert.throws(() => check(five.map((e) => ({...e, commit: 'main'}))), /not a full commit/);
  assert.throws(() => check(five.map((e) => ({...e, code: 'x'}))), /1 lines/);
});

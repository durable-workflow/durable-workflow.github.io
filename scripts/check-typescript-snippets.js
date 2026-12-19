#!/usr/bin/env node
// Every TypeScript example in the English guides must compile against the
// published @durable-workflow/sdk release. This script extracts them into
// tests/typescript-snippets/snippets/ and type-checks that fixture with the
// SDK and TypeScript versions pinned in tests/typescript-snippets/package.json.
//
//   node scripts/check-typescript-snippets.js              check the fixture matches the guides
//   node scripts/check-typescript-snippets.js --write      rewrite the fixture from the guides
//   node scripts/check-typescript-snippets.js --typecheck  check the fixture, then run tsc --noEmit
//
// An example is a ```ts or ```typescript block, or a `cat > name.ts <<'TS'`
// heredoc inside a shell block. A block's title="name.ts" (or the heredoc's
// file name) names its file, so examples on one page can import each other
// as './name.ts'. Other blocks are named example-01.ts, example-02.ts, ...
// in page order. Translations repeat the English code blocks byte for byte
// (scripts/check-doc-translation-updates.js), so English is checked alone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const docsRoot = path.join(root, 'docs');
const fixtureRoot = path.join(root, 'tests/typescript-snippets');
const snippetsRoot = path.join(fixtureRoot, 'snippets');
const SDK_PACKAGE = '@durable-workflow/sdk';

const TYPESCRIPT_LANGUAGES = new Set(['ts', 'typescript']);
const SHELL_LANGUAGES = new Set(['bash', 'sh', 'shell', 'console']);
const FENCE = /^```([^\n]*)\n([\s\S]*?)^```[ \t]*$/gm;
const HEREDOC = /^cat > ([A-Za-z0-9_./-]+\.m?ts) <<'TS'\n([\s\S]*?)^TS$/gm;
const FILE_NAME = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.m?ts$/;


const compareText = (left, right) => left.localeCompare(right, 'en');

function header(relative) {
  return `// Extracted from docs/${relative}. Edit the guide, then run\n` +
    '// node scripts/check-typescript-snippets.js --write.\n';
}

// The TypeScript examples of one guide, as [{name, code}] in page order.
function extractExamples(source, relative = 'guide.md') {
  const examples = [];
  let unnamed = 0;
  for (const [, info, body] of source.matchAll(FENCE)) {
    const [language = ''] = info.trim().split(/\s+/);
    const title = /\btitle=["']([^"']+)["']/.exec(info)?.[1];
    if (TYPESCRIPT_LANGUAGES.has(language.toLowerCase())) {
      if (title !== undefined && !FILE_NAME.test(title)) {
        throw new Error(`docs/${relative}: TypeScript example title "${title}" is not a .ts file name`);
      }
      const name = title ?? `example-${String(++unnamed).padStart(2, '0')}.ts`;
      examples.push({name, code: body});
    } else if (SHELL_LANGUAGES.has(language.toLowerCase())) {
      for (const [, target, code] of body.matchAll(HEREDOC)) {
        examples.push({name: path.posix.basename(target), code});
      }
    }
  }
  const seen = new Set();
  for (const {name} of examples) {
    if (seen.has(name)) {
      throw new Error(`docs/${relative}: two TypeScript examples are named ${name}; give each a distinct title="name.ts"`);
    }
    seen.add(name);
  }
  return examples;
}

function guides(directory = docsRoot) {
  const found = [];
  for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...guides(file));
    } else if (entry.isFile() && /\.mdx?$/.test(entry.name)) {
      found.push(path.relative(docsRoot, file).split(path.sep).join('/'));
    }
  }
  return found.sort(compareText);
}

// The fixture the guides call for: {fixture-relative path: file content}.
function expectedFixture() {
  const files = {};
  for (const relative of guides()) {
    const source = fs.readFileSync(path.join(docsRoot, relative), 'utf8');
    const page = relative.replace(/\.mdx?$/, '');
    for (const {name, code} of extractExamples(source, relative)) {
      files[`${page}/${name}`] = header(relative) + code;
    }
  }
  return files;
}

function actualFixture(directory = snippetsRoot) {
  const files = {};
  if (!fs.existsSync(directory)) return files;
  for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      Object.assign(files, actualFixture(file));
    } else {
      files[path.relative(snippetsRoot, file).split(path.sep).join('/')] = fs.readFileSync(file, 'utf8');
    }
  }
  return files;
}

function fixtureDifferences(expected, actual) {
  const differences = [];
  for (const file of Object.keys(expected).sort(compareText)) {
    if (!(file in actual)) differences.push(`missing ${file}`);
    else if (actual[file] !== expected[file]) differences.push(`out of date ${file}`);
  }
  for (const file of Object.keys(actual).sort(compareText)) {
    if (!(file in expected)) differences.push(`no longer in the guides ${file}`);
  }
  return differences;
}

function writeFixture(expected) {
  fs.rmSync(snippetsRoot, {recursive: true, force: true});
  for (const [file, content] of Object.entries(expected)) {
    const target = path.join(snippetsRoot, file);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, content);
  }
}

// The pinned SDK must be the stable TypeScript SDK the site advertises.
function checkPins() {
  const manifest = JSON.parse(fs.readFileSync(path.join(fixtureRoot, 'package.json'), 'utf8'));
  const pinned = manifest.devDependencies?.[SDK_PACKAGE];
  const {artifacts} = JSON.parse(fs.readFileSync(path.join(root, 'static/stable-releases.json'), 'utf8'));
  assert.match(String(pinned), /^\d+\.\d+\.\d+$/, `tests/typescript-snippets pins ${SDK_PACKAGE} to an exact version`);
  assert.equal(pinned, artifacts['sdk-typescript'],
    `tests/typescript-snippets pins ${SDK_PACKAGE} ${pinned}, but static/stable-releases.json selects ` +
    `${artifacts['sdk-typescript']}. Update the pin and its lockfile with the stable release.`);
  return pinned;
}

function typecheck(pinned) {
  const installed = path.join(fixtureRoot, 'node_modules', SDK_PACKAGE, 'package.json');
  if (!fs.existsSync(installed)) {
    throw new Error('Install the pinned SDK first: npm ci --ignore-scripts --prefix tests/typescript-snippets');
  }
  const {version} = JSON.parse(fs.readFileSync(installed, 'utf8'));
  assert.equal(version, pinned, `tests/typescript-snippets/node_modules holds ${SDK_PACKAGE} ${version}, not ${pinned}; rerun npm ci`);
  const tsc = path.join(fixtureRoot, 'node_modules/typescript/bin/tsc');
  execFileSync(process.execPath, [tsc, '--noEmit', '-p', path.join(fixtureRoot, 'tsconfig.json')], {stdio: 'inherit'});
}

function main(argv) {
  const pinned = checkPins();
  const expected = expectedFixture();
  if (argv.includes('--write')) {
    writeFixture(expected);
    console.log(`Wrote ${Object.keys(expected).length} TypeScript examples to tests/typescript-snippets/snippets.`);
    return;
  }
  const differences = fixtureDifferences(expected, actualFixture());
  if (differences.length) {
    throw new Error('tests/typescript-snippets/snippets does not match the guides; run ' +
      `node scripts/check-typescript-snippets.js --write:\n${differences.join('\n')}`);
  }
  console.log(`${Object.keys(expected).length} TypeScript examples match tests/typescript-snippets/snippets.`);
  if (argv.includes('--typecheck')) {
    typecheck(pinned);
    console.log(`All TypeScript examples type-check against ${SDK_PACKAGE} ${pinned}.`);
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {extractExamples, expectedFixture, fixtureDifferences, checkPins};

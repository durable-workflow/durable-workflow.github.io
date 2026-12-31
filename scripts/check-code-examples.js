#!/usr/bin/env node
// The complete Go and Rust examples of the English guides must compile against the SDK releases in
// static/stable-releases.json. Translations repeat the code byte for byte (scripts/check-doc-translation-updates.js).
//
//   node scripts/check-code-examples.js go|rust
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const docs = path.join(root, 'docs');
const FENCE = /^( *)```([^\n]*)\n([\s\S]*?)^\1```$/gm;

const OTHER_CODE = 'names a workflow or an activity that the reader has already defined';
const LARAVEL = 'needs the Laravel integration, which has its own guide and version';
const FRAGMENT = 'shows only the statements inside a function';

const LANGUAGES = {
  go: {
    complete: /^package /m,
    // [guide, text that only this example has, reason]
    alone: [
      ['features/versioning.md', 'TestRecordedOrderStillReplays', OTHER_CODE],
      ['polyglot/go.md', 'TestProcessOrder', OTHER_CODE],
      ['testing.md', 'TestReplayRecordedRuns', OTHER_CODE],
    ],
    compile(directory, examples, version) {
      const go = (...args) => run('go', args, directory);
      examples.forEach((example, index) => {
        fs.mkdirSync(path.join(directory, name(index)));
        fs.writeFileSync(path.join(directory, name(index), 'example.go'), example.code);
      });
      go('mod', 'init', 'examples');
      go('get', `go.durable-workflow.com/sdk@v${version}`);
      go('mod', 'tidy');
      go('vet', './...');
    },
  },
  rust: {
    complete: /(?:^use durable_workflow)|(?:\bdurable_workflow::)/m,
    alone: [
      ['defining-workflows/activities.md', 'ledger.period_closed', FRAGMENT],
      ['features/schedules.md', 'nightly-report', FRAGMENT],
      ['features/signals.md', '.signal_with_start(', FRAGMENT],
      ['features/signals.md', 'orders.approver', FRAGMENT],
      ['polyglot/server-api-reference.md', 'generate_update_request_id', FRAGMENT],
      ['polyglot/rust-coming-from-laravel-workflows.md', 'register_typed_laravel_activity', LARAVEL],
      ['polyglot/rust-coming-from-laravel-workflows.md', 'async fn receipt', LARAVEL],
      ['polyglot/rust-coming-from-laravel-workflows.md', 'DurableWorkflow::fake', LARAVEL],
    ],
    compile(directory, examples, version) {
      fs.mkdirSync(path.join(directory, 'src'));
      examples.forEach((example, index) => fs.writeFileSync(path.join(directory, 'src', `${name(index)}.rs`), example.code));
      fs.writeFileSync(path.join(directory, 'src/lib.rs'), examples.map((_, index) => `mod ${name(index)};\n`).join(''));
      fs.writeFileSync(path.join(directory, 'Cargo.toml'), `[package]
name = "examples"
version = "0.0.0"
edition = "2024"

[dependencies]
durable-workflow = "=${version}"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
tokio = { version = "1", features = ["full"] }

[lints.rust]
warnings = "allow"
`);
      run('cargo', ['check', '--quiet'], directory);
    },
  },
};

const name = index => `example_${String(index + 1).padStart(2, '0')}`;

function run(command, args, cwd) {
  execFileSync(command, args, {cwd, stdio: 'inherit'});
}

function examplesOf(language, {complete, alone}) {
  const examples = [];
  const used = new Set();
  for (const file of fs.readdirSync(docs, {recursive: true}).filter(file => /\.mdx?$/.test(file)).sort()) {
    const source = fs.readFileSync(path.join(docs, file), 'utf8');
    for (const match of source.matchAll(FENCE)) {
      const code = match[3];
      if (match[2].split(' ')[0] !== language || !complete.test(code)) continue;
      const exception = alone.find(([guide, text]) => guide === file && code.includes(text));
      if (exception) {
        assert.ok(!used.has(exception), `Two examples of ${file} contain "${exception[1]}"`);
        used.add(exception);
        continue;
      }
      examples.push({at: `docs/${file}:${source.slice(0, match.index).split('\n').length + 1}`, code});
    }
  }
  for (const exception of alone) assert.ok(used.has(exception), `No example of ${exception[0]} contains "${exception[1]}" any more`);
  return examples;
}

const language = process.argv[2];
assert.ok(language in LANGUAGES, 'Usage: node scripts/check-code-examples.js go|rust');
const version = JSON.parse(fs.readFileSync(path.join(root, 'static/stable-releases.json'), 'utf8')).artifacts[`sdk-${language}`];
const examples = examplesOf(language, LANGUAGES[language]);
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'code-examples-'));
try {
  LANGUAGES[language].compile(directory, examples, version);
  console.log(`All ${examples.length} complete ${language} examples compile with SDK ${version}.`);
} catch (error) {
  console.error(`An example doesn't compile with SDK ${version}. The examples are:`);
  examples.forEach((example, index) => console.error(`  ${name(index)} ${example.at}`));
  throw error;
} finally {
  fs.rmSync(directory, {recursive: true, force: true});
}

#!/usr/bin/env node
// Runs the commands of docs/quickstart.md for one language, exactly as a reader
// pastes them, in an empty directory. It needs Docker, the language and port 8080.
//
//   node scripts/run-quickstart.js go|php|python|rust|typescript
const {execFileSync, spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {buildArtifactPins} = require('./public-artifact-versions.js');

const GREETINGS = {go: 'Go', php: 'PHP', python: 'Python', rust: 'Rust', typescript: 'TypeScript'};
const CLEAN_UP = 'docker rm -f durable-workflow-server\ndocker volume rm durable-workflow-quickstart\n';

/** The page's commands in order: the Server, the language's steps, the clean-up. */
function commands(page, language) {
  const pins = buildArtifactPins();
  const text = page.replace(/%%artifact\.(\w+)%%/g, (placeholder, name) => {
    if (!pins[name]) throw new Error(`unknown placeholder ${placeholder}`);
    return pins[name];
  });
  const blocks = [...text.matchAll(/<!-- docs-example id="quickstart\.([\w.]+)" -->\n```bash\n([\s\S]*?\n)```/g)];
  const server = blocks.filter(([, id]) => id === 'server.setup').map(([, , body]) => body);
  const steps = blocks.filter(([, id]) => id.startsWith(`${language}.`)).map(([, , body]) => body);
  if (server.length !== 1 || steps.length < 2) throw new Error(`the page has no complete steps for ${language}`);
  if (!text.includes('```bash\n' + CLEAN_UP + '```')) throw new Error('the clean-up commands have changed');
  return {server: server[0], steps};
}

/** Python prints a dict with single quotes, the other languages print JSON. */
function printsResult(output, greeting) {
  return new RegExp(String.raw`^result=.*["']greeting["']:\s*["']Hello, ${greeting}!["']`, 'm').test(output);
}

function main(language) {
  const greeting = GREETINGS[language];
  if (!greeting) throw new Error('Usage: node scripts/run-quickstart.js go|php|python|rust|typescript');
  const page = fs.readFileSync(path.join(__dirname, '../docs/quickstart.md'), 'utf8');
  const {server, steps} = commands(page, language);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'quickstart-'));
  const started = Date.now();
  try {
    execFileSync('/bin/bash', ['-ec', server], {cwd: directory, stdio: 'inherit', timeout: 180_000});
    const run = spawnSync('/bin/bash', ['-e', '-o', 'pipefail', '-c', steps.join('\n')], {
      cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 900_000,
    });
    process.stdout.write(run.stdout);
    const done = run.status === 0 && /^status=completed$/m.test(run.stdout)
      && printsResult(run.stdout, greeting);
    if (!done) {
      spawnSync('/bin/bash', ['-c', 'docker logs --tail 50 durable-workflow-server'], {stdio: 'inherit'});
      throw new Error(`the ${greeting} quickstart ended with exit code ${run.status}, without the result that the page promises`);
    }
    const waterline = execFileSync('/bin/bash', ['-c', "curl -s -o /dev/null -w '%{http_code}' http://localhost:8080/waterline/"], {encoding: 'utf8'});
    if (waterline !== '200') throw new Error(`Waterline answered ${waterline}`);
    console.log(`The ${greeting} quickstart works. It took ${Math.round((Date.now() - started) / 1000)} s.`);
  } finally {
    spawnSync('/bin/bash', ['-c', CLEAN_UP], {stdio: 'ignore'});
  }
}

if (require.main === module) {
  try {
    main(process.argv[2]);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {GREETINGS, commands, printsResult};

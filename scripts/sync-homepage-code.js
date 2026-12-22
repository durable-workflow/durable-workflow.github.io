#!/usr/bin/env node

// The homepage shows the same workflow in five languages. Each one is an
// excerpt of a file in the SDK's repository, which runs in the CI there.
// src/data/homepage-code.json holds a copy of the excerpt and the commit.
//
//   node scripts/sync-homepage-code.js           copy the excerpts again
//   node scripts/sync-homepage-code.js --check   fail when a copy differs
//
// To take a newer file, change its commit in src/data/homepage-code.json and
// run the script. In the file, the excerpt stands between two comment lines,
// homepage:start and homepage:end. A file can have more than one such pair.

const fs = require('node:fs');
const path = require('node:path');

const DATA = path.join(__dirname, '../src/data/homepage-code.json');
const LANGUAGES = ['go', 'php', 'python', 'rust', 'typescript'];
const MARKER = /^\s*(?:\/\/|#) homepage:(start|end)\s*$/;

function dedent(lines) {
  const indents = lines.filter((line) => line.trim()).map((line) => line.match(/^\s*/)[0].length);
  const common = Math.min(...indents);
  return lines.map((line) => line.slice(common).trimEnd()).join('\n').trim();
}

function excerpt(source, name) {
  const parts = [];
  let open = null;
  for (const line of source.split(/\r?\n/)) {
    const marker = line.match(MARKER)?.[1];
    if (marker === 'start' && open === null) open = [];
    else if (marker === 'end' && open !== null) {
      parts.push(dedent(open));
      open = null;
    } else if (marker) throw new Error(`${name}: homepage:${marker} without its counterpart`);
    else if (open !== null) open.push(line);
  }
  if (open !== null) throw new Error(`${name}: homepage:start without homepage:end`);
  if (parts.length === 0) throw new Error(`${name}: no homepage:start`);
  return parts.join('\n\n').replaceAll('\t', '    ');
}

function check(entries) {
  const languages = entries.map(({language}) => language).join(' ');
  if (languages !== LANGUAGES.join(' ')) throw new Error(`Expected ${LANGUAGES.join(' ')}, found ${languages}`);
  for (const {language, commit, code} of entries) {
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`${language}: ${commit} is not a full commit`);
    const lines = code.split('\n').length;
    if (lines < 10 || lines > 20) throw new Error(`${language}: ${lines} lines, expected 10 to 20`);
  }
}

async function download({repository, commit, path: file}) {
  const url = `https://raw.githubusercontent.com/${repository}/${commit}/${file}`;
  const response = await fetch(url, {signal: AbortSignal.timeout(30_000)});
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.text();
}

async function main(checkOnly) {
  const entries = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const current = await Promise.all(entries.map(async (entry) => ({
    ...entry, code: excerpt(await download(entry), `${entry.repository}/${entry.path}`),
  })));
  check(current);
  if (!checkOnly) {
    fs.writeFileSync(DATA, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  const stale = current.filter(({code}, index) => code !== entries[index].code).map(({language}) => language);
  if (stale.length) throw new Error(`Not what the SDK has: ${stale.join(', ')}. Run node scripts/sync-homepage-code.js.`);
  console.log('PASS the homepage shows the excerpts of the five SDKs.');
}

if (require.main === module) {
  main(process.argv.includes('--check')).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = {check, excerpt};

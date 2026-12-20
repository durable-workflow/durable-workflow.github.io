const assert = require('node:assert/strict');

const { stripHtmlTags } = require('./generate-llms-full');

assert.equal(
  stripHtmlTags('<strong>Safe</strong> summary'),
  'Safe summary',
);
assert.equal(
  stripHtmlTags('<em>Less than</em> < 10 and > 1'),
  'Less than &lt; 10 and &gt; 1',
);
assert.equal(
  stripHtmlTags('<script without-a-close'),
  '&lt;script without-a-close',
);
assert.equal(
  stripHtmlTags('Nested <scr<script>ipt>alert(1)</script> fragment'),
  'Nested ipt&gt;alert(1) fragment',
);
assert.equal(
  stripHtmlTags('&lt;script&gt;alert(1)&lt;/script&gt;'),
  '&lt;script&gt;alert(1)&lt;/script&gt;',
);
assert.equal(
  stripHtmlTags('<script>alert(1)</script>'),
  'alert(1)',
);

// The service-mode bundles leave out every page that still carries the
// embedded Laravel library caution.
{
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { collectContent } = require('./generate-llms-full');
  const { collectSections } = require('./generate-llms');
  const { carriesEmbeddedCaution } = require('./llms-source-inventory');

  const repoRoot = path.join(__dirname, '..');
  const docsDir = path.join(repoRoot, 'docs');
  const rawBase = 'https://raw.githubusercontent.com/durable-workflow/durable-workflow.github.io/main/';

  function docFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) return docFiles(file);
      return /\.mdx?$/.test(entry.name) ? [file] : [];
    });
  }

  function bundledSources(content) {
    return [...content.matchAll(/^<!-- Source: (.+?) -->$/gm)].map(match => match[1]);
  }

  function indexedSources(sections) {
    return sections.flatMap(section => section.links.map(link => link.url.slice(rawBase.length)));
  }

  const cautionPages = docFiles(docsDir)
    .filter(carriesEmbeddedCaution)
    .map(file => path.relative(repoRoot, file).split(path.sep).join('/'));

  // Every page now documents service mode only, so the caution must not come
  // back, in English or in any translation. A translation words the caution's
  // title in its own language, so it is recognised by what the caution names:
  // the embedded package and the Laravel adoption guide.
  function carriesTranslatedCaution(file) {
    const text = fs.readFileSync(file, 'utf8');
    return [...text.matchAll(/^:::caution[^\n]*\n([\s\S]*?)^:::\s*$/gm)]
      .some(([, body]) => body.includes('durable-workflow/workflow') && body.includes('/docs/laravel-adoption'));
  }
  const i18nDir = path.join(repoRoot, 'i18n');
  const translatedCautionPages = fs.readdirSync(i18nDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(i18nDir, entry.name, 'docusaurus-plugin-content-docs', 'current'))
    .filter(dir => fs.existsSync(dir))
    .flatMap(docFiles)
    .filter(file => carriesEmbeddedCaution(file) || carriesTranslatedCaution(file))
    .map(file => path.relative(repoRoot, file).split(path.sep).join('/'));
  assert.deepEqual(cautionPages, [], 'no English docs page carries the embedded Laravel library caution');
  assert.deepEqual(translatedCautionPages, [], 'no translated docs page carries the embedded Laravel library caution');

  const full = collectContent(docsDir);
  const bundled = bundledSources(full);
  assert.ok(bundled.length > 0, 'the service-mode bundle lists its source pages');
  for (const page of cautionPages) {
    assert.ok(!bundled.includes(page), `${page} carries the embedded caution but is in llms-full`);
  }
  assert.doesNotMatch(full, /^:::caution Embedded Laravel library/m,
    'llms-full contains an embedded Laravel library caution');

  const indexed = indexedSources(collectSections(docsDir, rawBase));
  assert.ok(indexed.length > 0, 'llms.txt indexes service-mode pages');
  for (const page of cautionPages) {
    assert.ok(!indexed.includes(page), `${page} carries the embedded caution but is in llms.txt`);
  }

  // A built bundle, when present, must agree.
  for (const name of ['llms-full.txt', 'llms-full-2.0.txt']) {
    const built = path.join(repoRoot, 'build', name);
    if (!fs.existsSync(built)) continue;
    const sources = bundledSources(fs.readFileSync(built, 'utf8'));
    for (const page of cautionPages) {
      assert.ok(!sources.includes(page), `${page} carries the embedded caution but is in build/${name}`);
    }
  }

  // The rule follows the caution, not the directory: removing the caution
  // brings a page back into the bundle.
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'llms-embedded-'));
  try {
    fs.mkdirSync(path.join(fixture, 'features'));
    fs.writeFileSync(path.join(fixture, 'features', 'kept.md'), '# Kept\n\nService mode.\n');
    fs.writeFileSync(path.join(fixture, 'features', 'embedded.md'),
      '# Embedded\n\n:::caution Embedded Laravel library\n\nFrozen.\n\n:::\n');
    fs.writeFileSync(path.join(fixture, 'features', 'mentions.md'),
      '# Mentions\n\nThe "Embedded Laravel library" caution marks frozen pages.\n');
    const names = bundledSources(collectContent(fixture)).map(source => path.basename(source));
    assert.deepEqual(names.sort(), ['kept.md', 'mentions.md']);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }

  console.log('PASS no docs page carries the embedded caution, and the llms bundles would leave one out.');
}

// The docs are not versioned: /llms-full.txt is the bundle, /llms-full-2.0.txt
// stays an identical alias, and the retired 1.x URL points at the bundle.
{
  const { ALIASES, RETIRED, retiredNotice } = require('./generate-llms-full');
  assert.deepEqual(ALIASES, ['llms-full-2.0.txt']);
  assert.deepEqual(RETIRED, ['llms-full-1.x.txt']);
  assert.match(retiredNotice(), /https:\/\/durable-workflow\.com\/llms-full\.txt/);

  const fs = require('node:fs');
  const path = require('node:path');
  const build = path.join(__dirname, '..', 'build');
  if (fs.existsSync(path.join(build, 'llms-full.txt'))) {
    assert.equal(
      fs.readFileSync(path.join(build, 'llms-full-2.0.txt'), 'utf8'),
      fs.readFileSync(path.join(build, 'llms-full.txt'), 'utf8'),
      'build/llms-full-2.0.txt is an identical alias of build/llms-full.txt',
    );
    assert.equal(
      fs.readFileSync(path.join(build, 'llms-2.0.txt'), 'utf8'),
      fs.readFileSync(path.join(build, 'llms.txt'), 'utf8'),
      'build/llms-2.0.txt is an identical alias of build/llms.txt',
    );
    assert.match(fs.readFileSync(path.join(build, 'llms.txt'), 'utf8'),
      /\(https:\/\/durable-workflow\.com\/llms-full\.txt\)/);
  }
  console.log('PASS llms-full.txt is the bundle; the 2.0 alias and the retired 1.x pointer are in place.');
}

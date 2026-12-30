const fs = require('fs');
const path = require('path');

const config = require('../docusaurus.config.js');
const { replaceArtifactTokens } = require('./public-artifact-versions');
const {
  isLlmDocFile,
  shouldExcludeFromLlm,
} = require('./llms-source-inventory');
const { renderPage } = require('./generate-llms-full');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function isDocFile(filePath) {
  return isLlmDocFile(filePath);
}

function shouldExclude(filePath) {
  return shouldExcludeFromLlm(filePath);
}

function extractFrontmatterAndContent(filePath) {
  const raw = replaceArtifactTokens(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''),
    getRepoRelativePath(filePath),
  );
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);

  if (!match) {
    return { frontmatter: '', content: raw };
  }

  return { frontmatter: match[1], content: match[2] };
}

function getFrontmatterValue(frontmatter, key) {
  const pattern = new RegExp(`^${key}:[^\\S\\r\\n]*(.+)$`, 'm');
  const match = frontmatter.match(pattern);

  if (!match) {
    return null;
  }

  return match[1].trim().replace(/^['"]|['"]$/g, '');
}

function getFrontmatterList(frontmatter, key) {
  const inline = getFrontmatterValue(frontmatter, key);

  if (inline) {
    if (inline.startsWith('[') && inline.endsWith(']')) {
      return inline
        .slice(1, -1)
        .split(',')
        .map(item => item.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    }

    return [inline];
  }

  const blockPattern = new RegExp(`^${key}:\\s*\\r?\\n((?:\\s+-\\s+.+\\r?\\n?)+)`, 'm');
  const block = frontmatter.match(blockPattern);

  if (!block) {
    return [];
  }

  return block[1]
    .split(/\r?\n/)
    .map(line => line.match(/^\s+-\s+(.+)$/))
    .filter(Boolean)
    .map(match => match[1].trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

function getSidebarPosition(frontmatter) {
  const value = getFrontmatterValue(frontmatter, 'sidebar_position');
  const position = Number(value);
  return Number.isFinite(position) ? position : Infinity;
}

function getCategoryMetadata(dirPath) {
  const categoryFile = path.join(dirPath, '_category_.json');

  if (!fs.existsSync(categoryFile)) {
    return {
      label: humanize(path.basename(dirPath)),
      position: Infinity,
    };
  }

  try {
    const category = JSON.parse(fs.readFileSync(categoryFile, 'utf8'));

    return {
      label: category.label || humanize(path.basename(dirPath)),
      position: Number.isFinite(category.position) ? category.position : Infinity,
    };
  } catch {
    return {
      label: humanize(path.basename(dirPath)),
      position: Infinity,
    };
  }
}

function getPositionForItem(itemPath) {
  const stat = fs.statSync(itemPath);

  if (stat.isDirectory()) {
    return getCategoryMetadata(itemPath).position;
  }

  if (isDocFile(itemPath)) {
    const { frontmatter } = extractFrontmatterAndContent(itemPath);
    return getSidebarPosition(frontmatter);
  }

  return Infinity;
}

function humanize(value) {
  return value
    .replace(/[-_+]+/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase());
}

function escapeMarkdown(text) {
  return text.replace(/([\\[\]])/g, '\\$1');
}

function extractHeadingTitle(content) {
  const match = content.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : null;
}

function getDocTitle(filePath) {
  const { frontmatter, content } = extractFrontmatterAndContent(filePath);

  return (
    getFrontmatterValue(frontmatter, 'title') ||
    getFrontmatterValue(frontmatter, 'sidebar_label') ||
    extractHeadingTitle(content) ||
    humanize(path.basename(filePath, path.extname(filePath)))
  );
}

function getDocMetadata(filePath) {
  const { frontmatter } = extractFrontmatterAndContent(filePath);

  return {
    description: getFrontmatterValue(frontmatter, 'description'),
    topics: [
      ...getFrontmatterList(frontmatter, 'tags'),
      ...getFrontmatterList(frontmatter, 'keywords'),
    ],
  };
}

function sortItems(items) {
  return items.sort((a, b) => {
    const positionA = getPositionForItem(a);
    const positionB = getPositionForItem(b);

    if (positionA !== positionB) {
      return positionA - positionB;
    }

    return a.localeCompare(b);
  });
}

function getSiteBaseUrl() {
  const siteUrl = config.url || 'https://example.com/';
  const baseUrl = config.baseUrl || '/';
  return new URL(baseUrl, siteUrl).toString();
}


function getRepoRelativePath(filePath) {
  return path.relative(path.join(__dirname, '..'), filePath).replace(/\\/g, '/');
}

// Each page is published as Markdown beside its HTML: docs/polyglot/cli.mdx is /docs/polyglot/cli.md.
function getPublishedPath(filePath) {
  return getRepoRelativePath(filePath).replace(/\.mdx$/, '.md');
}

function buildDocLink(filePath, siteBaseUrl) {
  return new URL(getPublishedPath(filePath), siteBaseUrl).toString();
}

// Points links at the published Markdown pages, and at the website for a page that has none.
function publishedLinks(markdown, filePath) {
  return markdown.replace(/\]\((\.{1,2}\/[^)#\s]+?)\.mdx?(#[^)\s]*)?\)/g, (link, target, anchor = '') => {
    const source = ['.md', '.mdx']
      .map(extension => path.resolve(path.dirname(filePath), target + extension))
      .find(candidate => fs.existsSync(candidate));
    if (source && !shouldExclude(source)) return `](${target}.md${anchor})`;
    if (!source) return link;
    const page = getRepoRelativePath(source).replace(/\.mdx?$/, '/');
    return `](${new URL(page, getSiteBaseUrl())}${anchor})`;
  });
}

function writeMarkdownPages(docsDir, buildDir) {
  let count = 0;
  for (const entry of fs.readdirSync(docsDir, { recursive: true, withFileTypes: true })) {
    const filePath = path.join(entry.parentPath, entry.name);
    if (!entry.isFile() || !isDocFile(filePath) || shouldExclude(filePath)) continue;
    const output = path.join(buildDir, getPublishedPath(filePath));
    ensureDir(path.dirname(output));
    fs.writeFileSync(output, publishedLinks(renderPage(filePath), filePath), 'utf8');
    count += 1;
  }
  return count;
}

function buildDocNote(filePath) {
  const metadata = getDocMetadata(filePath);
  const noteParts = [];

  if (metadata.description) {
    noteParts.push(metadata.description);
  }

  const topics = [...new Set(metadata.topics)].slice(0, 6);
  if (topics.length > 0) {
    noteParts.push(`Topics: ${topics.join(', ')}`);
  }

  return noteParts.join(' ');
}

function collectDocLinks(dirPath, siteBaseUrl) {
  const items = sortItems(
    fs.readdirSync(dirPath)
      .map(name => path.join(dirPath, name))
      .filter(itemPath => {
        const stat = fs.statSync(itemPath);
        return (stat.isDirectory() || isDocFile(itemPath)) && !shouldExclude(itemPath);
      })
  );

  const links = [];

  for (const item of items) {
    const stat = fs.statSync(item);

    if (stat.isDirectory()) {
      links.push(...collectDocLinks(item, siteBaseUrl));
      continue;
    }

    links.push({
      title: getDocTitle(item),
      url: buildDocLink(item, siteBaseUrl),
      note: buildDocNote(item),
    });
  }

  return links;
}

function collectSections(docsDir, siteBaseUrl) {
  const topLevelItems = sortItems(
    fs.readdirSync(docsDir)
      .map(name => path.join(docsDir, name))
      .filter(itemPath => {
        const stat = fs.statSync(itemPath);
        return (stat.isDirectory() || isDocFile(itemPath)) && !shouldExclude(itemPath);
      })
  );

  const rootDocs = [];
  const sections = [];

  for (const item of topLevelItems) {
    const stat = fs.statSync(item);

    if (stat.isDirectory()) {
      const category = getCategoryMetadata(item);
      const links = collectDocLinks(item, siteBaseUrl);

      if (links.length > 0) {
        sections.push({
          title: category.label,
          links,
        });
      }

      continue;
    }

    rootDocs.push({
      title: getDocTitle(item),
      url: buildDocLink(item, siteBaseUrl),
      note: buildDocNote(item),
    });
  }

  if (rootDocs.length > 0) {
    sections.unshift({
      title: 'Core Docs',
      links: rootDocs,
    });
  }

  return sections;
}

function renderSection(section) {
  const lines = [`## ${section.title}`, ''];

  for (const link of section.links) {
    const note = link.note ? `: ${link.note}` : '';
    lines.push(`- [${escapeMarkdown(link.title)}](${link.url})${note}`);
  }

  return lines.join('\n');
}

function generateManifest(docsDir, outputPath, fullManifestUrl, options = {}) {
  const siteBaseUrl = getSiteBaseUrl();
  const siteTitle = config.title || 'Documentation';
  const siteTagline = options.tagline || config.tagline || 'Documentation index.';
  const sections = collectSections(docsDir, siteBaseUrl);
  const optionalSection = {
    title: 'Optional',
    links: [
      {
        title: `${siteTitle} full documentation bundle`,
        url: fullManifestUrl,
        note: 'Single-file bundle of the complete documentation set.',
      },
    ],
  };
  const renderedSections = [...sections, optionalSection].map(renderSection).join('\n\n');

  const header = [
    `# ${siteTitle}`,
    '',
    `> ${siteTagline}`,
    '',
  ];

  const content = [
    ...header,
    'This file is a curated markdown index for LLMs. Use the sections below for targeted source documents, or use the optional full bundle when you want the entire documentation set in one file.',
    '',
    'Each link includes frontmatter descriptions and discoverability topics when the source page provides them. Prefer those notes to pick the smallest relevant page before falling back to the full bundle.',
    '',
    renderedSections,
    '',
  ].join('\n');

  fs.writeFileSync(outputPath, content, 'utf8');
}

// The docs are not versioned. /llms.txt indexes them; /llms-2.0.txt stays as
// an identical alias because external tools link it, and the retired 1.x
// index keeps a short pointer instead of a 404.
function main() {
  const buildDir = path.join(__dirname, '..', 'build');
  const siteBaseUrl = getSiteBaseUrl();
  const docsDir = path.join(__dirname, '..', 'docs');

  ensureDir(buildDir);

  console.log(`Generated ${writeMarkdownPages(docsDir, buildDir)} Markdown pages under /docs/`);

  const outputFile = path.join(buildDir, 'llms.txt');
  generateManifest(docsDir, outputFile, new URL('llms-full.txt', siteBaseUrl).toString());
  console.log('Generated /llms.txt:', outputFile);

  fs.copyFileSync(outputFile, path.join(buildDir, 'llms-2.0.txt'));
  console.log('Alias /llms-2.0.txt -> same content as /llms.txt');

  fs.writeFileSync(path.join(buildDir, 'llms-1.x.txt'), [
    '# Durable Workflow',
    '',
    'The versioned 1.x documentation has been removed. The site now publishes one, current set of docs.',
    '',
    `Use ${new URL('llms.txt', siteBaseUrl)} for the index, or ${new URL('llms-full.txt', siteBaseUrl)} for the full documentation bundle.`,
    '',
  ].join('\n'), 'utf8');
  console.log('Retired /llms-1.x.txt -> pointer to /llms.txt');
}

if (require.main === module) {
  main();
}

module.exports = { collectSections, generateManifest, writeMarkdownPages };

const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const { replaceArtifactTokens } = require('./public-artifact-versions');
const {
  isLlmDocFile,
  shouldExcludeFromLlm,
} = require('./llms-source-inventory');
const { expandDocComponents } = require('./render-doc-components');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function isDocFile(p) {
  return isLlmDocFile(p);
}

function getRepoRelativePath(filePath) {
  return path.relative(path.join(__dirname, '..'), filePath).replace(/\\/g, '/');
}

function shouldExclude(filePath) {
  return shouldExcludeFromLlm(filePath);
}

function extractFrontmatterAndContent(filePath) {
  const raw = expandDocComponents(replaceArtifactTokens(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''),
    getRepoRelativePath(filePath),
  )); // strip BOM and render generated public contract data
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { frontmatter: '', content: raw };
  return { frontmatter: match[1], content: match[2] };
}

function getSidebarPosition(frontmatter) {
  const m = frontmatter.match(/sidebar_position:\s*(\d+)/);
  return m ? parseInt(m[1], 10) : Infinity;
}

function getCategoryPosition(dirPath) {
  const categoryFile = path.join(dirPath, '_category_.json');
  if (!fs.existsSync(categoryFile)) return Infinity;
  try {
    const category = JSON.parse(fs.readFileSync(categoryFile, 'utf8'));
    return Number.isFinite(category.position) ? category.position : Infinity;
  } catch {
    return Infinity;
  }
}

function getPositionForItem(itemPath) {
  const stat = fs.statSync(itemPath);
  if (stat.isDirectory()) return getCategoryPosition(itemPath);
  if (isDocFile(itemPath)) {
    const { frontmatter } = extractFrontmatterAndContent(itemPath);
    return getSidebarPosition(frontmatter);
  }
  return Infinity;
}

function stripHtmlTags(value) {
  const parsedText = cheerio.load(value, null, false).root().text();
  const text = parsedText.trim() === '' ? value : parsedText;

  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/\s+/g, ' ')
    .trim();
}

// The Markdown for one line outside a code block, or null to leave the line out.
function cleanLine(line) {
  if (/^\s*import\s+.*\s+from\s+['"]/.test(line)) return null;
  if (/^\s*!\[.*?\]\(.*?\)\s*$/.test(line)) return null;
  if (/^\s*<\/?details\b[^>]*>\s*$/.test(line)) return null;
  if (/^\s*(<Tabs\b[^>]*>|<\/Tabs>|<\/TabItem>)\s*$/.test(line)) return null;

  const tab = line.match(/^\s*<TabItem\b[^>]*\blabel="([^"]+)"[^>]*>\s*$/);
  if (tab) return `**${tab[1]}:**`;

  const summary = line.match(/^\s*<summary[^>]*>([\s\S]*?)<\/summary>\s*$/);
  if (summary) {
    const text = stripHtmlTags(summary[1]);
    return text ? `**${text}**` : null;
  }

  const component = line.match(/^\s*<\/?([A-Z][a-zA-Z0-9]*)/);
  if (component) {
    throw new Error(`No Markdown form for <${component[1]}>; add one to scripts/render-doc-components.js`);
  }
  return line;
}

// Drops page markup and keeps every code block exactly as written.
function cleanContent(content) {
  const result = [];
  let fence = null;

  for (const line of content.split('\n')) {
    const marker = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      result.push(line);
      if (marker && marker[1].startsWith(fence) && marker[2].trim() === '') fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1];
      result.push(line);
      continue;
    }

    const cleaned = cleanLine(line);
    if (cleaned === null) continue;
    if (cleaned.trim() === '' && result.at(-1)?.trim() === '') continue;
    result.push(cleaned);
  }

  if (fence) throw new Error('A code block is never closed');
  return result.join('\n');
}

function renderPage(filePath) {
  const { content } = extractFrontmatterAndContent(filePath);
  try {
    return `${cleanContent(content).trim()}\n`;
  } catch (error) {
    throw new Error(`${getRepoRelativePath(filePath)}: ${error.message}`, { cause: error });
  }
}

function collectContent(rootDir, dirPath = rootDir) {
  const items = fs.readdirSync(dirPath).map(name => path.join(dirPath, name));

  const validItems = items.filter(p => {
    const stat = fs.statSync(p);
    return (stat.isDirectory() || isDocFile(p)) && !shouldExclude(p);
  });

  validItems.sort((a, b) => {
    const pa = getPositionForItem(a);
    const pb = getPositionForItem(b);
    if (pa !== pb) return pa - pb;
    return a.localeCompare(b);
  });

  let combined = '';

  for (const item of validItems) {
    const stat = fs.statSync(item);

    if (stat.isDirectory()) {
      combined += collectContent(rootDir, item);
      continue;
    }

    if (isDocFile(item)) {
      combined += `<!-- Source: ${getRepoRelativePath(item)} -->\n`;
      combined += `\n${renderPage(item)}\n`;
    }
  }

  return combined;
}

// The docs are not versioned. /llms-full.txt is the bundle; /llms-full-2.0.txt
// stays as an identical alias because external tools link it. The retired
// 1.x bundle URL keeps a short pointer instead of a 404.
const ALIASES = ['llms-full-2.0.txt'];
const RETIRED = ['llms-full-1.x.txt'];

function retiredNotice(siteUrl = 'https://durable-workflow.com/') {
  return [
    '# Durable Workflow',
    '',
    'The versioned 1.x documentation has been removed. The site now publishes one, current set of docs.',
    '',
    `Use ${new URL('llms-full.txt', siteUrl)} for the full documentation bundle, or ${new URL('llms.txt', siteUrl)} for the index.`,
    '',
  ].join('\n');
}

function main() {
  const buildDir = path.join(__dirname, '..', 'build');
  ensureDir(buildDir);

  const docsDir = path.join(__dirname, '..', 'docs');
  const content = collectContent(docsDir).trimStart() + '\n';

  fs.writeFileSync(path.join(buildDir, 'llms-full.txt'), content, 'utf8');
  console.log('Generated /llms-full.txt');
  for (const alias of ALIASES) {
    fs.writeFileSync(path.join(buildDir, alias), content, 'utf8');
    console.log(`Alias /${alias} -> same content as /llms-full.txt`);
  }
  for (const retired of RETIRED) {
    fs.writeFileSync(path.join(buildDir, retired), retiredNotice(), 'utf8');
    console.log(`Retired /${retired} -> pointer to /llms-full.txt`);
  }
}

if (require.main === module) {
  main();
}

module.exports = { ALIASES, RETIRED, cleanContent, collectContent, renderPage, retiredNotice, stripHtmlTags };

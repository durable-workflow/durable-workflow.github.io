const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const { replaceArtifactTokens } = require('./public-artifact-versions');
const {
  isLlmDocFile,
  shouldExcludeFromLlm,
} = require('./llms-source-inventory');
const {
  expandPlatformProtocolCatalog,
} = require('./render-platform-protocol-catalog');
const { expandSdkSupport } = require('./render-sdk-support');
const { expandCliCommands } = require('./update-cli-commands');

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
  const raw = expandCliCommands(expandSdkSupport(expandPlatformProtocolCatalog(replaceArtifactTokens(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''),
    getRepoRelativePath(filePath),
  )))); // strip BOM and render generated public contract data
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

function cleanContent(content) {
  let lines = content.split('\n');
  let cleaned = [];
  let i = 0;
  
  while (i < lines.length) {
    const line = lines[i];
    
    // Skip MDX import lines
    if (/^\s*import\s+.*\s+from\s+['"]/.test(line)) {
      i++;
      continue;
    }
    
    // Skip markdown image-only lines
    if (/^\s*!\[.*?\]\(.*?\)\s*$/.test(line)) {
      i++;
      continue;
    }
    
    // Skip Mermaid Ink/Live blob lines
    if (/mermaid\.(ink|live)/.test(line)) {
      i++;
      continue;
    }

    if (/^\s*<details\b[^>]*>\s*$/.test(line) || /^\s*<\/details>\s*$/.test(line)) {
      i++;
      continue;
    }

    const summaryMatch = line.match(/^\s*<summary[^>]*>([\s\S]*?)<\/summary>\s*$/);
    if (summaryMatch) {
      const summaryText = stripHtmlTags(summaryMatch[1]);

      if (summaryText) {
        cleaned.push(`## ${summaryText}`);
      }

      i++;
      continue;
    }
    
    // Check for MDX component renders (starts with <CapitalLetter)
    const componentMatch = line.match(/^\s*<([A-Z][a-zA-Z0-9]*)/);
    if (componentMatch) {
      const tagName = componentMatch[1];
      
      // Check if it's a self-closing tag that ends on the same line
      if (/\/>\s*$/.test(line)) {
        i++;
        continue;
      }
      
      // Check if there's a closing tag on the same line
      const closingTag = `</${tagName}>`;
      if (line.includes(closingTag)) {
        i++;
        continue;
      }
      
      // It's a multiline component, skip until we find the closing
      i++;
      while (i < lines.length) {
        if (lines[i].includes('/>') || lines[i].includes(closingTag)) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    
    cleaned.push(line);
    i++;
  }
  
  // Collapse multiple consecutive blank lines into single blank lines
  let result = [];
  let prevWasBlank = false;
  
  for (const line of cleaned) {
    const isBlank = line.trim() === '';
    
    if (isBlank) {
      if (!prevWasBlank) {
        result.push(line);
        prevWasBlank = true;
      }
    } else {
      result.push(line);
      prevWasBlank = false;
    }
  }
  
  return result.join('\n');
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
      const { content } = extractFrontmatterAndContent(item);
      const cleaned = cleanContent(content);
      combined += `<!-- Source: ${getRepoRelativePath(item)} -->\n`;
      combined += cleaned.trimEnd() + '\n\n';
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

module.exports = { ALIASES, RETIRED, collectContent, retiredNotice, stripHtmlTags };

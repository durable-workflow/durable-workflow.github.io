const fs = require('fs');
const path = require('path');

const DOC_EXTENSIONS = new Set(['.md', '.mdx']);
const EXCLUDED_DOC_BASENAMES = new Set(['sponsors.md', 'support.md']);
const CATEGORY_METADATA_BASENAME = '_category_.json';

function isLlmDocFile(filePath) {
  return DOC_EXTENSIONS.has(path.extname(filePath));
}

// Pages that still document the frozen embedded Laravel library
// (durable-workflow/workflow) open with this admonition. They stay out of the
// service-mode bundles; a page rejoins them once its caution is removed.
const EMBEDDED_CAUTION_PATTERN = /^:::caution Embedded Laravel library\b/m;

function carriesEmbeddedCaution(filePath) {
  if (!isLlmDocFile(filePath)) return false;
  try {
    return EMBEDDED_CAUTION_PATTERN.test(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return false;
  }
}

function shouldExcludeFromLlm(filePath) {
  return EXCLUDED_DOC_BASENAMES.has(path.basename(filePath))
    || carriesEmbeddedCaution(filePath);
}

function llmSourceHistoryPathspecs(sourceRoot) {
  const normalizedRoot = sourceRoot.replace(/\\/g, '/').replace(/\/+$/, '');

  return [
    `:(glob)${normalizedRoot}/**/*.md`,
    `:(glob)${normalizedRoot}/**/*.mdx`,
    `:(glob)${normalizedRoot}/**/${CATEGORY_METADATA_BASENAME}`,
    ...[...EXCLUDED_DOC_BASENAMES]
      .sort()
      .map(basename => `:(exclude,glob)${normalizedRoot}/**/${basename}`),
  ];
}

module.exports = {
  EMBEDDED_CAUTION_PATTERN,
  carriesEmbeddedCaution,
  isLlmDocFile,
  llmSourceHistoryPathspecs,
  shouldExcludeFromLlm,
};

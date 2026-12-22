// Fails when a page of docs/ is missing from the navigation in sidebars.js.
// Readers then find it only by search or by a link. 49 pages were in that
// state for two weeks after one category was removed.
const fs = require('node:fs');
const path = require('node:path');

// Pages that are left out of the navigation on purpose, with the reason.
const exceptions = new Map([]);

function navigationPages(items) {
  return items.flatMap((item) => {
    if (typeof item === 'string') return [item];
    if (item.type === 'doc' || item.type === 'ref') return [item.id];
    if (item.type !== 'category') return [];
    const own = item.link?.type === 'doc' ? [item.link.id] : [];
    return [...own, ...navigationPages(item.items)];
  });
}

function pagesOnDisk(directory) {
  return fs.readdirSync(directory, {recursive: true})
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => /\.mdx?$/.test(file) && !file.split('/').some((part) => part.startsWith('_')))
    .map((file) => file.replace(/\.mdx?$/, ''))
    .sort();
}

function navigationProblems(pages, navigation, allowed = exceptions) {
  const listed = new Set(navigation);
  const existing = new Set(pages);
  return [
    ...pages.filter((page) => !listed.has(page) && !allowed.has(page))
      .map((page) => `docs/${page} is not in the navigation. Add it to sidebars.js.`),
    ...[...allowed.keys()].filter((page) => listed.has(page) || !existing.has(page))
      .map((page) => `${page} is an exception in check-navigation.js, but it is in the navigation or doesn't exist.`),
    ...navigation.filter((page, index) => navigation.indexOf(page) !== index)
      .map((page) => `${page} is in the navigation twice.`),
  ];
}

if (require.main === module) {
  const root = path.join(__dirname, '..');
  const pages = pagesOnDisk(path.join(root, 'docs'));
  const navigation = Object.values(require('../sidebars.js')).flatMap(navigationPages);
  const problems = navigationProblems(pages, navigation);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log(`PASS all ${pages.length} pages are in the navigation or on the list of exceptions.`);
}

module.exports = {navigationPages, navigationProblems};

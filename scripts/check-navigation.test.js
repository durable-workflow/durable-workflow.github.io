const assert = require('node:assert/strict');
const {test} = require('node:test');
const {navigationPages, navigationProblems} = require('./check-navigation');

const sidebar = [
  'introduction',
  {type: 'doc', id: 'quickstart'},
  {type: 'link', label: 'Blog', href: '/blog'},
  {type: 'category', label: 'Build', link: {type: 'doc', id: 'build'}, items: [
    'signals',
    {type: 'category', label: 'Time', link: {type: 'generated-index'}, items: ['timers']},
  ]},
];
const listed = navigationPages(sidebar);
const none = new Map();

test('reads the pages of nested categories', () => {
  assert.deepEqual(listed, ['introduction', 'quickstart', 'build', 'signals', 'timers']);
  assert.deepEqual(navigationProblems(listed, listed, none), []);
});

test('reports a page that is missing from the navigation', () => {
  const pages = [...listed, 'testing'];
  assert.deepEqual(navigationProblems(pages, listed, none),
    ['docs/testing is not in the navigation. Add it to sidebars.js.']);
  assert.deepEqual(navigationProblems(pages, listed, new Map([['testing', 'reason']])), []);
});

test('reports an exception that is no longer one', () => {
  assert.equal(navigationProblems(listed, listed, new Map([['signals', 'reason']])).length, 1);
  assert.equal(navigationProblems(listed, listed, new Map([['deleted', 'reason']])).length, 1);
});

test('reports a page that is listed twice', () => {
  assert.deepEqual(navigationProblems(listed, [...listed, 'timers'], none), ['timers is in the navigation twice.']);
});

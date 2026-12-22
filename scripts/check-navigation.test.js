const assert = require('node:assert/strict');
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

assert.deepEqual(listed, ['introduction', 'quickstart', 'build', 'signals', 'timers']);
assert.deepEqual(navigationProblems(listed, listed, none), []);
assert.deepEqual(navigationProblems([...listed, 'testing'], listed, none),
  ['docs/testing is not in the navigation. Add it to sidebars.js.']);
assert.deepEqual(navigationProblems([...listed, 'testing'], listed, new Map([['testing', 'reason']])), []);
assert.equal(navigationProblems(listed, listed, new Map([['signals', 'reason']])).length, 1);
assert.equal(navigationProblems(listed, listed, new Map([['deleted', 'reason']])).length, 1);
assert.deepEqual(navigationProblems(listed, [...listed, 'timers'], none), ['timers is in the navigation twice.']);

console.log('PASS navigation check finds missing, repeated and wrongly excepted pages.');

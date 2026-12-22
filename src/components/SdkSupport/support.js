// The one source for the SDK support that several pages state. The page
// component and the llms-full.txt generator both read it through this module.
const support = require('../../../static/sdk-support.json');

const SDKS = Object.freeze({
  go: 'Go',
  php: 'PHP',
  python: 'Python',
  rust: 'Rust',
  typescript: 'TypeScript',
});

const FEATURE_LABELS = Object.freeze({
  local_activities: 'Local activities',
  worker_sessions: 'Worker sessions',
  sticky_execution: 'Sticky execution',
  update_validators: 'Update validators',
  service_calls: 'Cross-namespace service calls',
  timeout_cleanup_on_start: 'Timeout cleanup on a start',
});

const ENGLISH = Object.freeze({
  sdk: 'SDK',
  yes: 'Yes',
  no: 'No',
  since: '{version} and later',
  optIn: 'opt-in',
  comma: ', ',
  colon: ': ',
  open: ' (',
  close: ')',
  features: FEATURE_LABELS,
});

function featureNames(names) {
  const list = String(names ?? '').split(/\s+/).filter(Boolean);
  if (list.length === 0) throw new Error('SdkSupport needs at least one feature');
  for (const name of list) {
    if (!support.features[name]) throw new Error(`SdkSupport: unknown feature ${name}`);
  }
  return list;
}

// The words for one SDK's support, and the option that turns it on, if any.
function describe(feature, sdk, words = ENGLISH) {
  const entry = support.features[feature][sdk];
  if (entry.supported === false) return {text: words.no, option: null};
  const level = entry.since ? words.since.replace('{version}', entry.since) : words.yes;
  return {
    text: entry.opt_in ? `${level}${words.comma}${words.optIn}` : level,
    option: entry.opt_in ?? null,
  };
}

function inlineText(feature, words = ENGLISH) {
  const inline = {...words, yes: words.yes.toLowerCase(), no: words.no.toLowerCase()};
  return Object.entries(SDKS)
    .map(([sdk, name]) => `${name}${words.open}${describe(feature, sdk, inline).text}${words.close}`)
    .join(words.comma);
}

module.exports = {ENGLISH, FEATURE_LABELS, SDKS, describe, featureNames, inlineText, support};

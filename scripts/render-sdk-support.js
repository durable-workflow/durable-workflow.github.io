const {
  ENGLISH, SDKS, describe, featureNames, inlineText,
} = require('../src/components/SdkSupport/support');

function renderSdkSupportTable(features) {
  const names = featureNames(features);
  const row = cells => `| ${cells.join(' | ')} |`;
  return [
    row([ENGLISH.sdk, ...names.map(name => ENGLISH.features[name])]),
    row(['---', ...names.map(() => '---')]),
    ...Object.entries(SDKS).map(([sdk, label]) => row([label, ...names.map(name => {
      const {text, option} = describe(name, sdk);
      return option ? `${text}${ENGLISH.colon}\`${option}\`` : text;
    })])),
  ].join('\n');
}

// Writes the generated support lines into Markdown for readers that don't
// run the page components, such as llms-full.txt.
function expandSdkSupport(content) {
  const expanded = content
    .replace(/<SdkSupport\s+feature="([^"]+)"\s*\/>/g, (_, name) => inlineText(featureNames(name)[0]))
    .replace(/<SdkSupport\s+features="([^"]+)"\s*\/>/g, (_, names) => renderSdkSupportTable(names));
  if (/<SdkSupport\b/.test(expanded)) throw new Error('SdkSupport takes one feature="..." or features="..." attribute');
  return expanded;
}

module.exports = {expandSdkSupport, renderSdkSupportTable};

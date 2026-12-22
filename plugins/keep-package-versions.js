const fs = require('node:fs');
const path = require('node:path');

const START = '<!--email_off-->';
const END = '<!--/email_off-->';

/**
 * Cloudflare takes `sdk@v1.2.3` for an email address and replaces it with
 * "[email protected]". A script puts it back, but someone who reads the page
 * without JavaScript, such as an AI assistant, gets a broken install command.
 * Cloudflare leaves everything between these two comments alone.
 */
module.exports = function keepPackageVersions() {
  return {
    name: 'keep-package-versions',
    injectHtmlTags() {
      return {preBodyTags: [START], postBodyTags: [END]};
    },
    // The HTML minifier could remove comments.
    async postBuild({outDir}) {
      const html = fs.readFileSync(path.join(outDir, 'docs/quickstart/index.html'), 'utf8');
      const example = html.indexOf('go.durable-workflow.com/sdk@v');
      if (!(html.indexOf(START) < example && example < html.lastIndexOf(END)) || !html.includes(START)) {
        throw new Error(`The quickstart page has no install command between ${START} and ${END}.`);
      }
    },
  };
};

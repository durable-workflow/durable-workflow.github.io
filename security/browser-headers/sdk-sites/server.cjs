// Static server that mimics GitHub Pages for one built site and adds the
// response headers the Cloudflare ruleset sets on that hostname.
//   node server.cjs HOST ROOT PORT RULES_JSON DOCS_SCRIPT
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const [host, root, port, rulesPath, docsScript] = process.argv.slice(2);
const {expectedHeaders} = require(path.resolve(docsScript));
const headers = expectedHeaders(JSON.parse(fs.readFileSync(rulesPath, 'utf8')), host);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
};
const base = path.resolve(root);
const isFile = (file) => fs.existsSync(file) && fs.statSync(file).isFile();
const isDir = (file) => fs.existsSync(file) && fs.statSync(file).isDirectory();

http.createServer((request, response) => {
  const url = new URL(request.url, `https://${host}`);
  const send = (status, file, extra = {}) => {
    response.writeHead(status, {...headers, ...extra, ...(file ? {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'} : {})});
    response.end(file ? fs.readFileSync(file) : undefined);
  };
  const target = path.join(base, decodeURIComponent(url.pathname));
  if (!target.startsWith(base)) return send(404, path.join(base, '404.html'));
  if (url.pathname.endsWith('/') && isFile(path.join(target, 'index.html'))) return send(200, path.join(target, 'index.html'));
  if (!url.pathname.endsWith('/') && isDir(target)) return send(301, null, {location: `https://${host}${url.pathname}/${url.search}`});
  if (isFile(target)) return send(200, target);
  if (isFile(`${target}.html`)) return send(200, `${target}.html`);
  return send(404, path.join(base, '404.html'));
}).listen(Number(port), '127.0.0.1', () => console.log(`${host} on ${port}`));

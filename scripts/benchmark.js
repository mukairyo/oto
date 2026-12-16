'use strict';
// A loopback-only, dependency-free benchmark server. No profile access, logging,
// telemetry, remote debugging or requests to third parties.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, 'benchmark');
const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/bench.js', ['bench.js', 'text/javascript; charset=utf-8']],
]);
function createServer() {
  return http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    if (!/^127\.0\.0\.1(?::\d+)?$/.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }
    if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
    if (req.url === '/payload') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      return res.end(Buffer.alloc(256 * 1024, 97));
    }
    const route = routes.get(req.url);
    if (!route) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': route[1] });
    res.end(fs.readFileSync(path.join(root, route[0])));
  });
}
if (require.main === module) {
  const server = createServer();
  server.listen(0, '127.0.0.1', () => console.log('Open in Chrome and Oto, one at a time: http://127.0.0.1:' + server.address().port + '/'));
}
module.exports = { createServer };

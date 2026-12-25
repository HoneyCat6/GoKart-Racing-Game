// Tiny static server: npm start, then open http://localhost:8080
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
const root = import.meta.dirname, port = process.env.PORT || 8080;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(root, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'content-type': types[extname(p)] || (p.endsWith('/') ? 'text/html' : 'application/octet-stream'), 'cache-control': 'no-store' }); r.end(b); }
  catch { r.writeHead(404); r.end('Not found'); }
}).listen(port, () => console.log(`Full Lock Karting: http://localhost:${port}`));

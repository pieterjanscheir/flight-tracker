// Runs the tracker on your own computer: npm install && npm start
import http from 'node:http';
import { readFile } from 'node:fs/promises';

const PORT = process.env.PORT ?? 4726;
const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/manifest.json': ['manifest.json', 'application/json'], '/icon.png': ['icon.png', 'image/png'], '/airports.json': ['airports.json', 'application/json'] };
const API = new Set(['area', 'flight', 'route', 'sky']);

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`), api = url.pathname.match(/^\/api\/(\w+)$/)?.[1];
  try {
    if (API.has(api)) {
      const { GET } = await import(`./api/${api}.mjs`), out = await GET(new Request(url));
      res.writeHead(out.status, { 'content-type': 'application/json' }).end(await out.text());
    } else if (FILES[url.pathname]) {
      const [file, type] = FILES[url.pathname];
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(await readFile(new URL(`./public/${file}`, import.meta.url)));
    } else res.writeHead(404).end();
  } catch (err) { console.error(err); res.writeHead(500).end(); }
}).listen(PORT, () => console.log(`Flight tracker on http://localhost:${PORT}`));

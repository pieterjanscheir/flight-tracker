// Runs the tracker on your own computer: npm install && npm start
import http from 'node:http';
import { readFile } from 'node:fs/promises';

const PORT = process.env.PORT ?? 4726;
const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript'], '/others.js': ['others.js', 'text/javascript'], '/window.js': ['window.js', 'text/javascript'], '/trip.js': ['trip.js', 'text/javascript'], '/more.js': ['more.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/sw.js': ['sw.js', 'text/javascript'], '/manifest.json': ['manifest.json', 'application/json'], '/icon.png': ['icon.png', 'image/png'], '/airports.json': ['airports.json', 'application/json'] };
const API = new Set(['area', 'flight', 'route', 'sky', 'alert', 'check', 'ships', 'space', 'weather', 'launches']);

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`), api = url.pathname.match(/^\/api\/(\w+)$/)?.[1];
  try {
    if (API.has(api)) {
      const handler = (await import(`./api/${api}.mjs`))[req.method];
      if (!handler) return res.writeHead(405).end();
      const chunks = []; for await (const c of req) chunks.push(c);
      const out = await handler(new Request(url, { method: req.method, headers: req.headers, ...(chunks.length && { body: Buffer.concat(chunks) }) }));
      res.writeHead(out.status, { 'content-type': 'application/json' }).end(await out.text());
    } else if (FILES[url.pathname]) {
      const [file, type] = FILES[url.pathname];
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(await readFile(new URL(`./public/${file}`, import.meta.url)));
    } else res.writeHead(404).end();
  } catch (err) { console.error(err); res.writeHead(500).end(); }
}).listen(PORT, () => console.log(`Flight tracker on http://localhost:${PORT}`));

setInterval(async () => { try { await (await import('./api/check.mjs')).GET(); } catch (err) { console.error(err.message); } }, 60_000);

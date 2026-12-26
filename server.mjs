// Runs the tracker on your own computer. No dependencies: node server.mjs
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { isCurrent, newState, update } from './lib/flight.mjs';

const PORT = 4726;
const STATE_FILE = new URL('./state.json', import.meta.url);
const PAGE = new URL('./public/index.html', import.meta.url);

let state = newState();
try {
  const saved = JSON.parse(await readFile(STATE_FILE, 'utf8'));
  if (isCurrent(saved)) state = saved;
} catch { /* first run */ }

async function poll() {
  const wait = await update(state);
  await writeFile(STATE_FILE, JSON.stringify(state)).catch(e => console.error(e.message));
  if (state.landed) console.log('Landed in Cairo; no longer checking.');
  else setTimeout(poll, wait);
}

http.createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/api/flight') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ...state, now: Date.now() }));
  } else if (path === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    res.end(await readFile(PAGE));
  } else {
    res.writeHead(404).end();
  }
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Flight tracker on http://localhost:${PORT}`);
  if (!state.landed) poll();
});

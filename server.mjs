// Tracks one flight via adsb.lol and serves the page. No dependencies: node server.mjs
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';

const CALLSIGN = 'MSR726';
const PORT = 4726;
const POLL_MS = 45_000; // adsb.lol allows 500 requests a day per IP address
const DEST = { lat: 30.1219, lon: 31.4056 };
const STATE_FILE = new URL('./state.json', import.meta.url);
const PAGE = new URL('./index.html', import.meta.url);

let state = { callsign: CALLSIGN, last: null, trail: [], landed: false, checkedAt: null, error: null };

try {
  const saved = JSON.parse(await readFile(STATE_FILE, 'utf8'));
  if (saved.last && Date.now() - saved.last.time < 8 * 3600_000) state = saved;
} catch { /* first run */ }

function distanceKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

async function poll() {
  let wait = POLL_MS;
  try {
    const res = await fetch(`https://api.adsb.lol/v2/callsign/${CALLSIGN}`, { signal: AbortSignal.timeout(15_000) });
    if (res.status === 429) wait = 10 * 60_000;
    if (!res.ok) throw new Error(`adsb.lol answered ${res.status}`);
    const remaining = Number(res.headers.get('x-ratelimit-remaining') ?? NaN);
    if (remaining < 60) wait = 3 * 60_000;

    const data = await res.json();
    const ac = data.ac?.find(a => Number.isFinite(a.lat) && Number.isFinite(a.lon));
    if (ac) {
      const fix = {
        time: Math.round(data.now - (ac.seen_pos ?? 0) * 1000),
        lat: ac.lat, lon: ac.lon,
        onGround: ac.alt_baro === 'ground',
        altFt: ac.alt_baro === 'ground' ? 0 : ac.alt_baro ?? ac.alt_geom ?? null,
        speedKt: ac.gs ?? null,
        track: ac.track ?? ac.true_heading ?? null,
        climbFpm: ac.baro_rate ?? ac.geom_rate ?? null,
        reg: ac.r ?? null, type: ac.t ?? null,
      };
      if (!state.last || fix.time > state.last.time) {
        state.last = fix;
        state.trail.push([fix.lat, fix.lon]);
      }
      if (fix.onGround && distanceKm(fix, DEST) < 10) state.landed = true;
    }
    state.error = null;
    state.checkedAt = Date.now();
  } catch (err) {
    state.error = err.message;
    console.error(new Date().toISOString(), err.message);
  }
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

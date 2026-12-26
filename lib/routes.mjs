// Which airports a callsign flies between, from Virtual Radar Server's public domain route list.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import airportList from '../public/airports.json' with { type: 'json' };
import airlines from './airlines.json' with { type: 'json' };
import { bearing, distance } from './geo.mjs';

const airports = new Map(airportList.map(a => [a[1], { lat: a[5], lon: a[6] }]));
const byIata = new Map();
for (const [icao, [, iata]] of Object.entries(airlines)) if (iata) byIata.set(iata, [...(byIata.get(iata) ?? []), icao]);

let routes;
function load() {
  if (!routes) {
    const text = gunzipSync(readFileSync(new URL('./routes.txt.gz', import.meta.url))).toString();
    routes = new Map(text.split('\n').map(l => l.split(' ')));
  }
  return routes;
}

export const airlineName = callsign => airlines[callsign?.slice(0, 3)]?.[0] ?? null;
export const flightNumber = callsign => {
  const m = /^([A-Z]{3})(\d{1,4})$/.exec(callsign ?? '');
  const iata = m && airlines[m[1]]?.[1];
  return iata ? iata + Number(m[2]) : null;
};
export const routeOf = callsign => load().get(callsign)?.split('-') ?? null;

// MS726 -> MSR726. Several airlines can share a code, so prefer one with a known route.
export function toCallsign(number) {
  const m = /^([A-Z][A-Z0-9]|[0-9][A-Z])0*(\d{1,4}[A-Z]?)$/.exec(number);
  if (!m) return null;
  const options = (byIata.get(m[1]) ?? []).map(a => a + m[2]);
  return options.find(c => load().has(c)) ?? options[0] ?? null;
}

// Routes can have several stops, and the list can be out of date. Pick the leg that
// fits where the plane is and where it is heading, or none if nothing fits.
export function legOf(codes, plane) {
  let best = null, bestScore = Infinity;
  for (let i = 0; i + 1 < (codes?.length ?? 0); i++) {
    const a = airports.get(codes[i]), b = airports.get(codes[i + 1]);
    if (!a || !b) continue;
    const direct = distance(a, b), toGo = distance(plane, b);
    const detour = distance(a, plane) + toGo - direct;
    if (detour > 250 + direct * .2) continue;
    let turn = Math.abs((plane.track ?? bearing(plane, b)) - bearing(plane, b)) % 360;
    if (turn > 180) turn = 360 - turn;
    const midway = toGo > 200 && distance(a, plane) > 200;
    if (midway && turn > 100) continue;
    const score = detour + turn * 2;
    if (score < bestScore) { best = [codes[i], codes[i + 1]]; bestScore = score; }
  }
  return best;
}

export function callsignsBetween(from, to) {
  const pairs = from.flatMap(a => to.map(b => `${a}-${b}`));
  const found = [];
  for (const [callsign, route] of load()) if (pairs.some(p => route.includes(p))) found.push(callsign);
  return found;
}

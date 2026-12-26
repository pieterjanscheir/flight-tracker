// Builds public/airports.json, lib/airlines.json and lib/routes.txt.gz.
// Usage: node scripts/build-data.mjs <standing-data folder> <ourairports airports.csv>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const [sd, oa] = process.argv.slice(2);

function csv(file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift();
  return rows.map(r => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
}
const files = dir => readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.csv')).map(f => `${dir}/${f}`);

const routes = files(`${sd}/routes`).flatMap(csv).filter(r => r.Callsign && r.AirportCodes.includes('-'));
const use = new Map();
for (const r of routes) for (const code of r.AirportCodes.split('-')) use.set(code, (use.get(code) ?? 0) + 1);

// OurAirports names the town an airport stands in (Zaventem); this list names the city it serves.
const cities = new Map(files(`${sd}/airports`).flatMap(csv).map(a => [a.ICAO, a.Location]));
cities.set('KEWR', 'New York');
const airports = csv(oa)
  .map(a => ({ ...a, icao: a.icao_code || a.gps_code || a.ident }))
  .filter(a => a.type !== 'closed' && a.type !== 'heliport' && (a.scheduled_service === 'yes' || (a.iata_code && use.has(a.icao))))
  // code, icao, name, city, country, lat, lon, number of known routes
  .map(a => [a.iata_code || a.icao, a.icao, a.name, (cities.get(a.icao) || a.municipality).split(/[,(/]/)[0].trim(), a.iso_country,
    +(+a.latitude_deg).toFixed(4), +(+a.longitude_deg).toFixed(4), use.get(a.icao) ?? 0])
  .sort((a, b) => b[7] - a[7]);
const known = new Set(airports.map(a => a[1]));

const airlines = {};
for (const a of csv(files(`${sd}/airlines`)[0])) if (a.ICAO?.length === 3) airlines[a.ICAO] = [a.Name, a.IATA || ''];

const lines = routes.filter(r => r.AirportCodes.split('-').every(c => known.has(c))).map(r => `${r.Callsign} ${r.AirportCodes}`).sort();
const packed = gzipSync(lines.join('\n'), { level: 9 });
writeFileSync(new URL('../public/airports.json', import.meta.url), JSON.stringify(airports));
writeFileSync(new URL('../lib/airlines.json', import.meta.url), JSON.stringify(airlines));
writeFileSync(new URL('../lib/routes.txt.gz', import.meta.url), packed);
console.log(`${airports.length} airports, ${Object.keys(airlines).length} airlines, ${lines.length} of ${routes.length} routes, ${(packed.length / 1e6).toFixed(1)} MB`);

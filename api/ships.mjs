// Live ships from the Norwegian Coastal Administration and Fintraffic (Finland).
import { getCache } from '@vercel/functions';

const HOUR = 3600_000;
async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'flight-tracker/1.0', 'digitraffic-user': 'flight-tracker' } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}
const text = s => (s ?? '').replace(/@.*$/, '').replace(/\s+/g, ' ').trim() || null;
// Private yachts and sailing boats are left out on purpose.
const wanted = type => type !== 36 && type !== 37;
const ship = (mmsi, name, type, lat, lon, speed, course, length, destination, time) =>
  [mmsi, text(name), type || 0, +lat.toFixed(4), +lon.toFixed(4), speed >= 102 ? null : speed, course >= 360 ? null : Math.round(course), length || null, text(destination), time];

async function norway() {
  const { features } = await getJson('https://kystdatahuset.no/ws/api/ais/realtime/geojson');
  return features.filter(f => f.geometry?.coordinates?.length && wanted(f.properties.ship_type)).map(({ geometry: g, properties: p }) => {
    const [lon, lat] = g.type === 'LineString' ? g.coordinates.at(-1) : g.coordinates;
    return ship(p.mmsi, p.ship_name, p.ship_type, lat, lon, p.speed, p.cog, p.length, p.destination, Date.parse(`${p.date_time_utc}Z`));
  });
}
async function finland(cache) {
  let about = await cache.get('ships-fi-about');
  if (!about) {
    about = (await getJson('https://meri.digitraffic.fi/api/ais/v1/vessels')).map(v => [v.mmsi, v.name, v.shipType, (v.referencePointA ?? 0) + (v.referencePointB ?? 0), v.destination]);
    await cache.set('ships-fi-about', about, { ttl: 1800 });
  }
  const known = new Map(about.map(a => [a[0], a]));
  const { features } = await getJson(`https://meri.digitraffic.fi/api/ais/v1/locations?from=${Date.now() - HOUR}`);
  return features.flatMap(({ geometry: g, properties: p }) => {
    const [, name, type, length, destination] = known.get(p.mmsi) ?? [];
    return wanted(type) ? [ship(p.mmsi, name, type, g.coordinates[1], g.coordinates[0], p.sog, p.cog, length, destination, p.timestampExternal)] : [];
  });
}

export async function GET() {
  const cache = getCache();
  let data = await cache.get('ships1');
  if (!data) {
    const results = await Promise.allSettled([norway(), finland(cache)]);
    for (const r of results) if (r.status === 'rejected') console.error(r.reason.message);
    const latest = new Map();
    for (const s of results.flatMap(r => r.value ?? [])) if (Date.now() - s[9] < HOUR && !(latest.get(s[0])?.[9] >= s[9])) latest.set(s[0], s);
    if (!latest.size) return Response.json({ error: 'Ship positions are busy' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    data = { ships: [...latest.values()], missing: ['Norway', 'Finland'].filter((_, i) => results[i].status === 'rejected') };
    await cache.set('ships1', data, { ttl: 90 });
  }
  return Response.json(data, { headers: { 'cache-control': 'no-store', 'vercel-cdn-cache-control': 'max-age=45' } });
}

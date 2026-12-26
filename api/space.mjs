// Orbits of the two crewed space stations. CelesTrak asks for at most one lookup every two hours.
import { getCache } from '@vercel/functions';

const IDS = { iss: 25544, tiangong: 48274 };
export async function GET() {
  const cache = getCache();
  let data = await cache.get('space');
  if (!data) {
    try {
      const orbits = await Promise.all(Object.entries(IDS).map(async ([key, id]) => {
        const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?CATNR=${id}&FORMAT=json`, { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'flight-tracker/1.0' } });
        if (!res.ok) throw new Error(`celestrak.org answered ${res.status}`);
        return [key, (await res.json())[0]];
      }));
      data = Object.fromEntries(orbits);
      await cache.set('space', data, { ttl: 4 * 3600 });
      await cache.set('space-old', data, { ttl: 5 * 86400 });
    } catch (err) {
      console.error(err.message);
      data = await cache.get('space-old');
      if (!data) return Response.json({ error: 'Orbits are busy' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
  }
  return Response.json(data, { headers: { 'cache-control': 'public, max-age=600, s-maxage=3600' } });
}

// Upcoming rocket launches. The Space Devs allow 15 requests an hour.
import { getCache } from '@vercel/functions';

export async function GET() {
  const cache = getCache();
  let list = await cache.get('launches');
  if (!list) {
    try {
      const res = await fetch('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=20&mode=normal', { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'flight-tracker/1.0' } });
      if (!res.ok) throw new Error(`thespacedevs.com answered ${res.status}`);
      list = (await res.json()).results.map(l => ({
        id: l.id, name: l.name, time: Date.parse(l.net), exact: l.net_precision?.abbrev ?? null, status: l.status?.abbrev ?? null, by: l.launch_service_provider?.name ?? null,
        place: l.pad?.location?.name ?? null, lat: Number(l.pad?.latitude), lon: Number(l.pad?.longitude), about: l.mission?.description ?? null,
      })).filter(l => Number.isFinite(l.lat) && Number.isFinite(l.lon) && l.time);
      await cache.set('launches', list, { ttl: 1500 });
      await cache.set('launches-old', list, { ttl: 86400 });
    } catch (err) {
      console.error(err.message);
      list = await cache.get('launches-old');
      if (!list) return Response.json({ error: 'Launches are busy' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
  }
  return Response.json({ launches: list }, { headers: { 'cache-control': 'public, max-age=300, s-maxage=600' } });
}

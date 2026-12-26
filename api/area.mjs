// Every plane within 250 nautical miles of a point, with where it is going.
import { getCache } from '@vercel/functions';
import { near } from '../lib/sources.mjs';
import { airlineName, flightNumber, legOf, routeOf } from '../lib/routes.mjs';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const lat = Math.round(Number(q.get('lat') ?? NaN)), lon = Math.round(Number(q.get('lon') ?? NaN));
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return Response.json({ error: 'Unknown place' }, { status: 400 });
  const cache = getCache(), key = `area-${lat}-${lon}`;
  let area = await cache.get(key);
  if (!area) {
    try {
      const planes = (await near(lat, lon)).filter(p => p.callsign && !p.onGround).map(p => {
        const codes = routeOf(p.callsign);
        return {
          hex: p.hex, callsign: p.callsign, number: flightNumber(p.callsign), airline: airlineName(p.callsign), type: p.type,
          time: p.time, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4), altFt: p.altFt, speedKt: p.speedKt, track: p.track,
          leg: codes && legOf(codes, p),
        };
      });
      area = { planes, at: Date.now() };
      await cache.set(key, area, { ttl: 40 });
    } catch (err) {
      console.error(err.message);
      return Response.json({ error: 'Live positions are busy' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
  }
  return Response.json(area, { headers: { 'cache-control': 'no-store', 'vercel-cdn-cache-control': 'max-age=20' } });
}

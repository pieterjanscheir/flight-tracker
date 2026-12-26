// The latest official weather report (METAR) for an airport.
import { getCache } from '@vercel/functions';

export async function GET(request) {
  const id = (new URL(request.url).searchParams.get('airport') ?? '').toUpperCase();
  if (!/^[A-Z]{4}$/.test(id)) return Response.json({ error: 'Unknown airport' }, { status: 400 });
  const cache = getCache(), key = `metar-${id}`;
  let report = await cache.get(key);
  if (!report) {
    try {
      const res = await fetch(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json`, { signal: AbortSignal.timeout(9000), headers: { 'user-agent': 'flight-tracker/1.0' } });
      if (!res.ok && res.status !== 204) throw new Error(`aviationweather.gov answered ${res.status}`);
      const m = res.status === 204 ? null : (await res.json())[0];
      report = m ? { time: m.obsTime * 1000, temp: m.temp ?? null, windKt: m.wspd ?? null, gustKt: m.wgst ?? null, windFrom: Number.isFinite(m.wdir) ? m.wdir : null, visibility: m.visib ?? null, now: m.wxString ?? null, clouds: (m.clouds ?? []).map(c => [c.cover, c.base ?? null]), raw: m.rawOb } : { none: true };
      await cache.set(key, report, { ttl: 600 });
    } catch (err) {
      console.error(err.message);
      return Response.json({ error: 'The weather is busy' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
  }
  return Response.json(report, { headers: { 'cache-control': 'public, max-age=300, s-maxage=300' } });
}

// Notable planes anywhere in the world: jumbo jets, military planes, or any plane sending an emergency code.
import { getCache } from '@vercel/functions';
import { bySquawk, byType, military } from '../lib/sources.mjs';
import { describe } from '../lib/routes.mjs';

const KINDS = {
  a380: () => byType('A388'),
  747: async () => [...await byType('B744'), ...await byType('B748')],
  a340: async () => [...await byType('A343'), ...await byType('A346')],
  // The Antonov An-124, the Airbus Beluga XL and the Boeing Dreamlifter.
  cargo: async () => [...await byType('A124'), ...await byType('A337'), ...await byType('BLCF')],
  military,
  emergency: () => bySquawk('7700'),
};

export async function GET(request) {
  const kind = new URL(request.url).searchParams.get('kind');
  if (!Object.hasOwn(KINDS, kind)) return Response.json({ error: 'Unknown list' }, { status: 400 });
  const cache = getCache(), key = `sky-${kind}`;
  let sky = await cache.get(key);
  if (!sky) {
    try {
      sky = { planes: (await KINDS[kind]()).filter(p => !p.onGround).map(describe), at: Date.now() };
      // Types only come from adsb.lol, which allows a few hundred requests a day.
      await cache.set(key, sky, { ttl: kind === 'emergency' ? 120 : kind === 'cargo' ? 1800 : 900 });
    } catch (err) {
      console.error(err.message);
      return Response.json({ error: 'Live positions are busy' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
  }
  return Response.json(sky, { headers: { 'cache-control': 'no-store', 'vercel-cdn-cache-control': 'max-age=30' } });
}

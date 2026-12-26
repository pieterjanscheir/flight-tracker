// The Vercel version of server.mjs. It only asks adsb.lol while someone is watching,
// and shares the result between visitors through Vercel's runtime cache.
import { getCache } from '@vercel/functions';
import { CALLSIGN, isCurrent, newState, update } from '../lib/flight.mjs';
import start from '../lib/start.json' with { type: 'json' };

const KEY = `flight-${CALLSIGN}`;

export async function GET() {
  const cache = getCache();
  let state = await cache.get(KEY);
  if (!state || (state.last && !isCurrent(state))) {
    state = { ...(isCurrent(start) ? structuredClone(start) : newState()), nextCheck: 0 };
  }
  if (!state.landed && Date.now() >= state.nextCheck) {
    const wait = await update(state);
    state.nextCheck = Date.now() + wait;
    await cache.set(KEY, state, { ttl: 12 * 3600 });
  }
  const { nextCheck, ...flight } = state;
  return Response.json({ ...flight, now: Date.now() }, {
    headers: { 'cache-control': 'no-store', 'vercel-cdn-cache-control': 'max-age=5' },
  });
}

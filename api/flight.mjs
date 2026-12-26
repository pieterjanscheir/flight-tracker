// One flight: latest position, path since takeoff and route.
// Only looks things up while someone is watching; visitors share the result through the cache.
import { getCache } from '@vercel/functions';
import { byCallsign, byHex, byReg, flownPath, lookupRoute } from '../lib/sources.mjs';
import { airlineName, flightNumber, legOf, routeOf, toCallsign } from '../lib/routes.mjs';
import start from '../lib/start.json' with { type: 'json' };

const MINUTE = 60_000, MAX_AGE = 10 * 60 * MINUTE;
const isCurrent = s => Boolean(s?.last && Date.now() - s.last.time < MAX_AGE);

async function resolve(cache, q) {
  if (q.includes('-') || /^N\d/.test(q)) return { reg: q };
  if (/^[A-Z]{3}\d/.test(q)) return { callsign: q };
  const key = `number-${q}`;
  let callsign = await cache.get(key);
  if (!callsign) {
    callsign = toCallsign(q);
    if (!callsign || !routeOf(callsign)) callsign = (await lookupRoute(q).catch(() => null))?.callsign ?? callsign ?? q;
    await cache.set(key, callsign, { ttl: 86400 });
  }
  return { callsign };
}

async function routeCodes(cache, callsign) {
  const known = routeOf(callsign);
  if (known) return known;
  const key = `route-${callsign}`;
  let codes = await cache.get(key);
  if (!codes) {
    codes = (await lookupRoute(callsign).catch(() => null))?.codes ?? [];
    await cache.set(key, codes, { ttl: 86400 });
  }
  return codes.length ? codes : null;
}

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const clean = v => (v ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
  const hex = clean(params.get('hex')).toLowerCase(), q = clean(params.get('q'));
  if (!hex && q.length < 2) return Response.json({ error: 'Type a flight number' }, { status: 400 });

  const cache = getCache();
  const who = hex ? { hex } : await resolve(cache, q);
  const key = `flight3-${who.hex ?? who.reg ?? who.callsign}`;
  let state = await cache.get(key);
  if (!isCurrent(state)) {
    const seeded = who.callsign === start.callsign && isCurrent(start);
    state = { last: seeded ? start.last : null, trail: seeded ? start.trail : [], track: [], trackAt: 0, nextCheck: state?.last ? 0 : state?.nextCheck ?? 0, error: null };
  }

  const now = Date.now();
  if (now >= state.nextCheck) {
    try {
      const found = await (who.hex ? byHex(who.hex) : who.reg ? byReg(who.reg) : byCallsign(who.callsign));
      const fix = found.sort((a, b) => b.time - a.time)[0];
      if (fix && (!state.last || fix.time > state.last.time)) {
        // A new callsign or a fresh takeoff is a new flight.
        if (state.last && ((state.last.callsign && fix.callsign && state.last.callsign !== fix.callsign) || (state.last.onGround && !fix.onGround))) {
          state.trail = []; state.track = []; state.trackAt = 0;
        }
        state.last = fix;
        state.trail.push([fix.lat, fix.lon, fix.altFt, fix.time]);
      }
      state.error = null;
      state.nextCheck = now + (fix ? 20_000 : 45_000);
    } catch (err) {
      console.error(err.message);
      state.error = 'Live positions are busy';
      state.nextCheck = now + 15_000;
    }
    const lost = state.last && now - state.last.time > 2 * MINUTE;
    if (state.last?.hex && !await cache.get('no-paths') && !(state.last.onGround && state.track.length) && now - state.trackAt > (lost ? 3 : 6) * MINUTE) {
      state.trackAt = now;
      try {
        const path = await flownPath(state.last.hex);
        const callsign = state.last.callsign ?? who.callsign;
        if (path.points.length && (!path.callsign || !callsign || path.callsign === callsign)) {
          state.track = path.points;
          const [lat, lon, altFt, time, track] = path.points.at(-1);
          if (time > state.last.time + MINUTE) state.last = { ...state.last, lat, lon, time, track, altFt: altFt ?? state.last.altFt, onGround: altFt === 0 && state.last.altFt < 5000, climbFpm: null };
        }
      } catch (err) { console.error('path:', err.message); await cache.set('no-paths', true, { ttl: 1800 }); }
    }
    await cache.set(key, state, { ttl: 12 * 3600 });
  }

  const callsign = state.last?.callsign ?? who.callsign ?? null;
  const codes = callsign && await routeCodes(cache, callsign);
  const leg = codes && (state.last ? legOf(codes, state.last) : codes.length === 2 ? codes : null);
  const end = state.track.at(-1)?.[3] ?? 0;
  const path = end ? [...state.track.map(p => p.slice(0, 4)), ...state.trail.filter(p => p[3] > end)] : state.trail;
  return Response.json({
    callsign, number: flightNumber(callsign), airline: airlineName(callsign), leg, usual: codes,
    last: state.last, path, fullPath: path[0]?.[2] != null && path[0][2] < 3000, error: state.error, now: Date.now(),
  }, { headers: { 'cache-control': 'no-store', 'vercel-cdn-cache-control': 'max-age=5' } });
}

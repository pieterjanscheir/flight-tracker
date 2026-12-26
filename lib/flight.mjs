// Looks up the flight on adsb.lol. Shared by server.mjs and the Vercel function.
export const CALLSIGN = 'MSR726';
const DEST = { lat: 30.1219, lon: 31.4056 };
const MINUTE = 60_000;
const MAX_AGE = 8 * 60 * MINUTE; // older than this belongs to an earlier flight

export const newState = () => ({ callsign: CALLSIGN, last: null, trail: [], landed: false, checkedAt: null, error: null });
export const isCurrent = state => Boolean(state?.last && Date.now() - state.last.time < MAX_AGE);

function distanceKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Updates the state and returns how long to wait before asking again.
// adsb.lol allows a limited number of requests a day (500 when written).
export async function update(state) {
  let wait = 45_000;
  try {
    const res = await fetch(`https://api.adsb.lol/v2/callsign/${CALLSIGN}`, { signal: AbortSignal.timeout(8000) });
    if (res.status === 429) wait = 10 * MINUTE;
    if (!res.ok) throw new Error(`adsb.lol answered ${res.status}`);
    const remaining = Number(res.headers.get('x-ratelimit-remaining') ?? NaN);
    if (remaining < 60) wait = 3 * MINUTE;

    const data = await res.json();
    const ac = data.ac?.find(a => Number.isFinite(a.lat) && Number.isFinite(a.lon));
    if (ac) {
      const fix = {
        time: Math.round(data.now - (ac.seen_pos ?? 0) * 1000),
        lat: ac.lat, lon: ac.lon,
        onGround: ac.alt_baro === 'ground',
        altFt: ac.alt_baro === 'ground' ? 0 : ac.alt_baro ?? ac.alt_geom ?? null,
        speedKt: ac.gs ?? null,
        track: ac.track ?? ac.true_heading ?? null,
        climbFpm: ac.baro_rate ?? ac.geom_rate ?? null,
        reg: ac.r ?? null, type: ac.t ?? null,
      };
      if (!state.last || fix.time > state.last.time) {
        state.last = fix;
        state.trail.push([fix.lat, fix.lon]);
      }
      if (fix.onGround && distanceKm(fix, DEST) < 10) state.landed = true;
    } else if (!state.last) {
      wait = 5 * MINUTE; // not flying yet
    }
    state.error = null;
    state.checkedAt = Date.now();
  } catch (err) {
    state.error = err.message;
    console.error(new Date().toISOString(), err.message);
  }
  return wait;
}

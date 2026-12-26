// Live data from adsb.fi and adsb.lol (positions), OpenSky (flown path) and adsbdb (route lookup).
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url, timeout = 9000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'user-agent': 'flight-tracker/1.0' } });
  if (!res.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${res.status}`), { status: res.status });
  return res.json();
}

// adsb.fi allows one request a second. adsb.lol allows a few hundred a day, so it is the backup.
let nextSlot = 0, pausedUntil = 0;
async function aircraft(fiPath, lolPath) {
  if (Date.now() >= pausedUntil) {
    const at = Math.max(Date.now(), nextSlot);
    if (at - Date.now() < 8000) {
      nextSlot = at + 1100;
      await sleep(at - Date.now());
      try { return tidy(await getJson(`https://opendata.adsb.fi/api/${fiPath}`)); }
      catch (err) { console.error(err.message); pausedUntil = Date.now() + 15_000; }
    }
  }
  return tidy(await getJson(`https://api.adsb.lol/v2/${lolPath}`));
}

function tidy(data) {
  const now = data.now > 1e11 ? data.now : data.now * 1000;
  return (data.ac ?? data.aircraft ?? []).filter(a => Number.isFinite(a.lat) && Number.isFinite(a.lon)).map(a => {
    const onGround = a.alt_baro === 'ground';
    return {
      hex: a.hex, callsign: a.flight?.trim() || null, reg: a.r ?? null, type: a.t ?? null,
      time: Math.round(now - (a.seen_pos ?? 0) * 1000), lat: a.lat, lon: a.lon, onGround,
      altFt: onGround ? 0 : a.alt_baro ?? a.alt_geom ?? null, speedKt: a.gs ?? null,
      track: a.track ?? a.true_heading ?? null, climbFpm: a.baro_rate ?? a.geom_rate ?? null,
      targetFt: a.nav_altitude_mcp ?? null, mach: a.mach ?? null, outsideC: a.oat ?? null,
      windKt: a.ws ?? null, windFrom: a.wd ?? null, squawk: a.squawk ?? null,
    };
  });
}

export const near = (lat, lon) => aircraft(`v3/lat/${lat}/lon/${lon}/dist/250`, `point/${lat}/${lon}/250`);
export const byCallsign = c => aircraft(`v2/callsign/${c}`, `callsign/${c}`);
export const byHex = h => aircraft(`v2/hex/${h}`, `hex/${h}`);
export const byReg = r => aircraft(`v2/registration/${r}`, `reg/${r}`);

export const bySquawk = code => aircraft(`v2/sqk/${code}`, `sqk/${code}`);
export const military = async () => tidy(await getJson('https://api.adsb.lol/v2/mil'));
export const byType = async type => tidy(await getJson(`https://api.adsb.lol/v2/type/${type}`));

// OpenSky doesn't answer every host (Vercel's servers get no reply), so callers must cope without it.
// The path since takeoff: [lat, lon, altitude in feet, time]
export async function flownPath(hex) {
  const data = await getJson(`https://opensky-network.org/api/tracks/all?icao24=${hex}&time=0`, 3000);
  return {
    callsign: data.callsign?.trim() || null,
    points: (data.path ?? []).filter(p => p[1] != null && p[2] != null)
      .map(p => [p[1], p[2], p[5] ? 0 : p[3] == null ? null : Math.max(0, Math.round(p[3] / .3048)), p[0] * 1000, p[4]]),
  };
}

export async function lookupRoute(flight) {
  const r = (await getJson(`https://api.adsbdb.com/v0/callsign/${flight}`)).response?.flightroute;
  return r ? { callsign: r.callsign_icao ?? r.callsign, codes: [r.origin.icao_code, r.destination.icao_code] } : null;
}

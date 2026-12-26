// Watches one train at the station where someone gets on. iRail's departure board also has trains its own train lookup fails on.
const MINUTE = 60;
export const validTrain = t => Boolean(t && /^[A-Z]{1,4}\d{2,6}$/.test(t.code) && /^BE\.NMBS\.\d{9}$/.test(t.station) && Number.isInteger(t.time));
const clock = s => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' }).format(s * 1000);

// An alert that repeats belongs to a time of day, a single one to an exact departure.
export const trainKey = t => t.repeat ? `daily ${t.code} ${t.station} ${clock(t.time)}` : `train ${t.code} ${t.station} ${t.time}`;
const weekday = s => new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Europe/Brussels' }).format(s * 1000);
const minutes = s => { const [h, m] = clock(s).split(':').map(Number); return h * 60 + m; };

// The same time on the next Monday to Friday, also when the clocks change.
export function nextWeekday(time) {
  let next = time;
  do {
    next += 86400;
    const shift = minutes(time) - minutes(next);
    next += (shift > 720 ? shift - 1440 : shift < -720 ? shift + 1440 : shift) * MINUTE;
  } while (['Sat', 'Sun'].includes(weekday(next)));
  return next;
}

// `slack`: how many seconds the planned time may differ, for trains followed from one day to the next.
export async function boardEntry({ code, station, time: planned }, slack = 0) {
  const time = planned - slack;
  const [day, month, year, hour, minute] = ['day', 'month', 'year', 'hour', 'minute'].map(part => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' }).formatToParts(time * 1000).find(p => p.type === part).value);
  const res = await fetch(`https://api.irail.be/v1/liveboard?id=${station}&date=${day}${month}${year}&time=${hour}${minute}&format=json&lang=en`, { signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'flight-tracker/1.0' } });
  if (!res.ok) throw new Error(`irail.be answered ${res.status}`);
  const board = await res.json(), t = [board.departures?.departure ?? []].flat().find(d => d.vehicle === `BE.NMBS.${code}` && Math.abs(Number(d.time) - planned) <= slack);
  if (!t) return null;
  return { time: Number(t.time), from: board.station, to: t.station, name: t.vehicleinfo?.shortname ?? code, delay: Number(t.delay) || 0, platform: t.platform && t.platform !== '?' ? t.platform : null, moved: t.platforminfo?.normal === '0', canceled: t.canceled !== '0' };
}

const late = s => s >= MINUTE ? `${Math.round(s / MINUTE)} min late` : 'on time';
export const trainFacts = (t, time) => `Leaves ${t.from} at ${clock(time + t.delay)}${t.platform ? ` from platform ${t.platform}${t.moved ? ' (changed)' : ''}` : ''}, ${late(t.delay)}.`;

// What to tell someone, given what they were told before. Null when nothing worth a message has changed.
export function trainNews(t, alert, now = Date.now() / 1000) {
  const { told, train: { time } } = alert, leaves = time + t.delay, next = { delay: t.delay, platform: t.platform ?? told.platform, soon: told.soon || leaves - now <= 15 * MINUTE };
  const to = `${t.name} to ${t.to}`;
  if (t.canceled) return { title: `${to} is canceled`, body: `It was due to leave ${t.from} at ${clock(time)}.`, end: true };
  if (t.platform && told.platform && t.platform !== told.platform) return { title: `${to}: now platform ${t.platform}`, body: `It was platform ${told.platform}. ${trainFacts(t, time)}`, told: next };
  const step = Math.abs(t.delay - told.delay);
  if (step >= (told.delay ? 5 : 3) * MINUTE || (!t.delay && told.delay >= 3 * MINUTE)) return { title: `${to} is ${late(t.delay)}`, body: trainFacts(t, time), told: next };
  if (!told.soon && next.soon) return { title: `${to} leaves in ${Math.max(1, Math.round((leaves - now) / MINUTE))} min`, body: trainFacts(t, time), told: next };
  if (t.platform && !told.platform) return { quiet: true, told: { ...told, platform: t.platform } };
  return null;
}

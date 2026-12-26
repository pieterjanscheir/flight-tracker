// Decides whether a flight has landed, from what the receivers last saw.
import airports from '../public/airports.json' with { type: 'json' };
import { distance } from './geo.mjs';

const byIcao = new Map(airports.map(a => [a[1], { code: a[0], city: a[3], lat: a[5], lon: a[6] }]));
const MINUTE = 60_000;
export const airport = icao => byIcao.get(icao) ?? null;

export function landing(flight, alert, now = Date.now()) {
  const p = flight.last, to = airport(alert.to ?? flight.leg?.[1]), from = airport(alert.from ?? flight.leg?.[0]);
  // A plane seen on the ground long before the alert was set belongs to an earlier flight.
  if (!p || (p.onGround && p.time < alert.created - 15 * MINUTE)) return null;
  const at = t => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: alert.zone ?? 'UTC' }).format(t) + (alert.zone ? ' local time' : ' UTC');
  const name = alert.name, km = to ? distance(p, to) : Infinity, quiet = now - p.time;

  if (p.onGround) {
    if (to && km < 12) return { title: `${name} has landed in ${to.city}`, body: `Seen on the ground at ${at(p.time)}.` };
    const flew = flight.path?.some(q => q[2] > 5000 && (!q[3] || q[3] > alert.created - 20 * 60 * MINUTE));
    if (flew && (!from || distance(p, from) > 30)) return { title: `${name} is on the ground`, body: to ? `It isn’t at ${to.city} airport, so it may have landed somewhere else.` : `Seen on the ground at ${at(p.time)}.` };
    return null;
  }
  if (km < 40 && p.altFt != null && p.altFt < 8000 && quiet > 4 * MINUTE) return { title: `${name} has probably landed in ${to.city}`, body: `Its signal stopped at ${at(p.time)}, low and close to the airport.` };
  if (km < Infinity && quiet > 30 * MINUTE) {
    const due = p.time + (km * 1.04 / Math.max(500, (p.speedKt ?? 450) * 1.852) * 60 + 10) * MINUTE;
    if (now > due + 25 * MINUTE) return { title: `${name} should have landed in ${to.city}`, body: `This is an estimate. There’s been no signal since ${at(p.time)}.` };
  }
  return null;
}

// Rough minutes until landing, also while the plane is out of range.
export function minutesLeft(flight, alert, now = Date.now()) {
  const p = flight.last, to = airport(alert.to ?? flight.leg?.[1]);
  if (!p || !to || p.onGround || !(p.speedKt > 50) || now - p.time > 180 * MINUTE) return null;
  const kmh = p.speedKt * 1.852, km = Math.max(0, distance(p, to) - kmh * (now - p.time) / (60 * MINUTE));
  return km * 1.04 / Math.max(kmh, km > 400 ? 650 : 250) * 60 + Math.min(10, km / 15);
}

// For alerts set before departure: true once the plane is seen flying.
export const tookOff = (flight, alert) => { const p = flight.last; return Boolean(p && !p.onGround && p.time > (alert.after ?? alert.created) && (p.altFt > 300 || p.speedKt > 100)); };

export function takeoffNews(flight, alert, now = Date.now()) {
  const from = airport(flight.leg?.[0] ?? alert.from), to = airport(flight.leg?.[1] ?? alert.to), p = flight.last;
  // While it's still climbing, count on a normal cruising speed.
  const climbing = to && p.altFt < 25000 && distance(p, to) > 400;
  const left = climbing ? distance(p, to) * 1.04 / 800 * 60 + 15 : minutesLeft(flight, { to: flight.leg?.[1] ?? alert.to }, now), total = left && Math.round(left / 5) * 5;
  const time = total >= 60 ? `${Math.floor(total / 60)} h${total % 60 ? ` ${total % 60} min` : ''}` : `${total} min`;
  return {
    title: p.altFt > 20000 ? `${alert.name} is in the air` : `${alert.name} has taken off${from && distance(p, from) < 150 ? ` from ${from.city}` : ''}`,
    body: total && to ? `It should land in ${to.city} in about ${time}. You’ll get another message when it lands.` : 'You’ll get another message when it lands.',
  };
}

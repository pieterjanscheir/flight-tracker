// Both ends given: callsigns known on the route, whether or not they are in the air.
// One end given: the airports it has routes with, and how many.
import { callsignsBetween, connections, flightNumber } from '../lib/routes.mjs';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const codes = k => (q.get(k) ?? '').toUpperCase().split(',').filter(c => /^[A-Z0-9-]{3,8}$/.test(c)).slice(0, 8);
  const from = codes('from'), to = codes('to'), headers = { 'cache-control': 'public, max-age=3600, s-maxage=86400' };
  if (!from.length !== !to.length) return Response.json({ places: connections(from.length ? from : to, from.length > 0) }, { headers });
  const flights = callsignsBetween(from, to).map(c => [c, flightNumber(c)]);
  return Response.json({ total: flights.length, flights: flights.slice(0, 60) }, { headers });
}

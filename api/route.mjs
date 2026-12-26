// Callsigns known to fly between two airports, whether or not they are in the air.
import { callsignsBetween, flightNumber } from '../lib/routes.mjs';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const codes = k => (q.get(k) ?? '').toUpperCase().split(',').filter(c => /^[A-Z0-9-]{3,8}$/.test(c)).slice(0, 8);
  const flights = callsignsBetween(codes('from'), codes('to')).map(c => [c, flightNumber(c)]);
  return Response.json({ total: flights.length, flights: flights.slice(0, 60) }, { headers: { 'cache-control': 'public, max-age=3600, s-maxage=86400' } });
}

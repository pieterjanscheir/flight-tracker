// Sign up for, or cancel, a message when a flight lands.
import { createHash } from 'node:crypto';
import { getCache } from '@vercel/functions';
import { GET as getFlight } from './flight.mjs';
import { landing } from '../lib/landing.mjs';
import { pushKeys, send, validSubscription } from '../lib/push.mjs';
import { names, remove, write } from '../lib/store.mjs';

const MAX_ALERTS = 200;
const fail = (error, status = 400) => Response.json({ error }, { status });
const clean = q => String(q ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
const nameFor = (endpoint, q) => `alerts/${createHash('sha256').update(`${endpoint} ${q}`).digest('hex')}.json`;

async function body(request) {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host && new URL(origin).host !== request.headers.get('host')) return null;
  const text = await request.text();
  try { return text.length < 4000 ? JSON.parse(text) : null; } catch { return null; }
}

export async function GET() {
  return Response.json({ key: (await pushKeys()).publicKey }, { headers: { 'cache-control': 'no-store' } });
}

export async function POST(request) {
  const data = await body(request), q = clean(data?.q), subscription = data?.subscription;
  if (q.length < 2 || !validSubscription(subscription)) return fail('This alert can’t be set');
  const flight = await (await getFlight(new Request(`http://local/api/flight?q=${q}`))).json();
  let zone = null;
  try { zone = new Intl.DateTimeFormat('en', { timeZone: String(data.zone) }).resolvedOptions().timeZone; } catch { /* shown in UTC */ }
  const alert = {
    q, early: data.early === true ? 45 : 0, name: flight.number ?? flight.callsign ?? q, zone, created: Date.now(),
    from: flight.leg?.[0] ?? null, to: flight.leg?.[1] ?? null,
    subscription: { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
  };
  if (landing(flight, alert)) return fail('This flight seems to have landed already', 409);
  if ((await names('alerts')).length >= MAX_ALERTS) return fail('Too many alerts are set right now', 503);
  if (!await send(alert.subscription, { title: `Alert set for ${alert.name}`, body: alert.early ? 'You’ll get a message about 45 minutes before it lands, and another when it lands.' : 'You’ll get a message here when it lands.', url: `/?flight=${q}`, tag: q })) return fail('This device doesn’t accept messages');
  await write(nameFor(subscription.endpoint, q), alert);
  await getCache().delete('alerts-idle');
  return Response.json({ ok: true, name: alert.name });
}

export async function DELETE(request) {
  const data = await body(request);
  if (!data?.endpoint || !clean(data.q)) return fail('Unknown alert');
  await remove(nameFor(data.endpoint, clean(data.q))).catch(() => {});
  return Response.json({ ok: true });
}

// Sign up for, or cancel, messages when a flight takes off and lands.
import { createHash } from 'node:crypto';
import { getCache } from '@vercel/functions';
import { GET as getFlight } from './flight.mjs';
import { landing } from '../lib/landing.mjs';
import { pushKeys, send, validSubscription } from '../lib/push.mjs';
import { boardEntry, trainFacts, trainKey, validTrain } from '../lib/trains.mjs';
import { names, read, remove, write } from '../lib/store.mjs';

const MAX_ALERTS = 200;
const fail = (error, status = 400) => Response.json({ error }, { status });
const clean = q => String(q ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
const nameFor = (endpoint, q) => `alerts/${createHash('sha256').update(`${endpoint} ${q}`).digest('hex')}.json`;

async function greet(subscription, hello) {
  // A brand-new sign-up can be refused for the first few seconds.
  for (const wait of [0, 2000, 4000]) {
    await new Promise(done => setTimeout(done, wait));
    if (await send(subscription, hello)) return true;
  }
  return false;
}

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
  const data = await body(request), subscription = data?.subscription;
  if (data?.train) return trainAlert(data.train, subscription);
  const q = clean(data?.q);
  if (data?.check === true && data.endpoint) {
    const found = await read(nameFor(data.endpoint, q));
    return Response.json({ set: Boolean(found), wait: Boolean(found?.wait) });
  }
  if (q.length < 2 || !validSubscription(subscription)) return fail('This alert can’t be set');
  const flight = await (await getFlight(new Request(`http://local/api/flight?q=${q}`))).json();
  let zone = null;
  try { zone = new Intl.DateTimeFormat('en', { timeZone: String(data.zone) }).resolvedOptions().timeZone; } catch { /* shown in UTC */ }
  const alert = {
    q, early: data.early === true ? 45 : 0, name: flight.number ?? flight.callsign ?? q, zone, created: Date.now(),
    from: flight.leg?.[0] ?? null, to: flight.leg?.[1] ?? null,
    subscription: { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
  };
  const p = flight.last, over = landing(flight, alert), next = data.next === true;
  if (!p && flight.error) return fail('Live positions are busy, try again in a minute', 503);
  if (over && !next) return fail('This flight seems to have landed already', 409);
  if (!p && !/^([A-Z0-9]{2}|[A-Z]{3})\d{1,4}[A-Z]{0,2}$|-|^N\d/.test(q)) return fail('That doesn’t look like a flight number', 400);
  // Not flying yet: wait for takeoff first. A plane that dropped off the radar near its airport may show up once more.
  if (!p || p.onGround || over) { alert.wait = true; alert.after = Date.now() + (over && !p.onGround ? 3600_000 : 0); }
  if ((await names('alerts')).length >= MAX_ALERTS) return fail('Too many alerts are set right now', 503);
  const hello = { title: `Alert set for ${alert.name}`, body: alert.wait ? `You’ll get a message when it takes off${alert.early ? ', about 45 minutes before it lands,' : ''} and when it lands.` : alert.early ? 'You’ll get a message about 45 minutes before it lands, and another when it lands.' : 'You’ll get a message here when it lands.', url: `/?flight=${q}`, tag: q };
  const accepted = await greet(alert.subscription, hello);
  if (!accepted) return fail('This device doesn’t accept messages');
  await write(nameFor(subscription.endpoint, q), alert);
  await getCache().delete('alerts-idle');
  return Response.json({ ok: true, name: alert.name, wait: Boolean(alert.wait) });
}

async function trainAlert(train, subscription) {
  if (!validTrain(train) || !validSubscription(subscription)) return fail('This alert can’t be set');
  const now = Date.now() / 1000, { code, station, time } = train, repeat = train.repeat === true;
  if (time > now + 26 * 3600) return fail('Set this alert on the day itself');
  const t = await boardEntry(train).catch(err => { console.error(err.message); return undefined; });
  if (t === undefined) return fail('Train times are busy, try again in a minute', 503);
  if (!t) return fail('This train isn’t on the board of that station', 404);
  if (t.canceled) return fail('This train is canceled', 409);
  if (time + t.delay < now) return fail('This train has left already', 409);
  if ((await names('alerts')).length >= MAX_ALERTS) return fail('Too many alerts are set right now', 503);
  const q = trainKey(train), keys = { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth };
  const alert = { q, train: { code, station, time, repeat }, created: Date.now(), told: { delay: t.delay, platform: t.platform, soon: time + t.delay - now <= 15 * 60 }, subscription: { endpoint: subscription.endpoint, keys } };
  if (!await greet(alert.subscription, { title: `Alert set for ${t.name} to ${t.to}`, body: `${trainFacts(t, time)}${repeat ? ' Repeats Monday to Friday.' : ''}`, url: `/?train=${code}&on=${station}&at=${time}`, tag: q })) return fail('This device doesn’t accept messages');
  await write(nameFor(subscription.endpoint, q), alert);
  await getCache().delete('alerts-idle');
  return Response.json({ ok: true, facts: trainFacts(t, time) });
}

export async function DELETE(request) {
  const data = await body(request);
  if (data?.endpoint && validTrain(data.train)) {
    await remove(nameFor(data.endpoint, trainKey(data.train))).catch(() => {});
    return Response.json({ ok: true });
  }
  if (!data?.endpoint || !clean(data.q)) return fail('Unknown alert');
  await remove(nameFor(data.endpoint, clean(data.q))).catch(() => {});
  return Response.json({ ok: true });
}

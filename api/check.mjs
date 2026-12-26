// Runs every minute (see vercel.json): looks up each flight with an alert and sends a message once it lands.
import { getCache } from '@vercel/functions';
import { GET as getFlight } from './flight.mjs';
import { landing } from '../lib/landing.mjs';
import { send } from '../lib/push.mjs';
import { names, read, remove } from '../lib/store.mjs';

const HOURS = 3600_000;

export async function GET() {
  const done = result => Response.json(result, { headers: { 'cache-control': 'no-store' } });
  const cache = getCache();
  // Anyone can open this address, so extra calls do nothing.
  if (await cache.get('alerts-idle') || await cache.get('alerts-busy')) return done({ skipped: true });
  await cache.set('alerts-busy', true, { ttl: 45 });

  const files = await names('alerts');
  if (!files.length) { await cache.set('alerts-idle', true, { ttl: 200 }); return done({ alerts: 0 }); }
  const byFlight = new Map();
  for (const file of files) {
    const alert = await read(file).catch(() => null);
    if (alert) byFlight.set(alert.q, [...(byFlight.get(alert.q) ?? []), { file, alert }]);
  }

  let sent = 0;
  const queue = [...byFlight];
  const worker = async () => {
    for (let next; (next = queue.shift());) {
      const [q, waiting] = next;
      try {
        const flight = await (await getFlight(new Request(`http://local/api/flight?q=${q}`))).json();
        for (const { file, alert } of waiting) {
          const expired = Date.now() - alert.created > 30 * HOURS;
          const news = landing(flight, alert) ?? (expired ? { title: `No landing seen for ${alert.name}`, body: 'This alert has ended. Set it again if the flight is later.' } : null);
          if (!news) continue;
          await send(alert.subscription, { ...news, url: `/?flight=${q}`, tag: q });
          await remove(file);
          sent++;
        }
      } catch (err) { console.error(q, err.message); } // tried again next minute
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return done({ alerts: files.length, sent });
}

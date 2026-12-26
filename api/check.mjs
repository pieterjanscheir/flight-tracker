// Runs every minute (see vercel.json): looks up each flight with an alert and sends a message once it takes off or lands.
import { getCache } from '@vercel/functions';
import { GET as getFlight } from './flight.mjs';
import { airport, landing, minutesLeft, takeoffNews, tookOff } from '../lib/landing.mjs';
import { send } from '../lib/push.mjs';
import { boardEntry, nextWeekday, trainNews } from '../lib/trains.mjs';
import { names, read, remove, write } from '../lib/store.mjs';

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
    if (!alert) continue;
    const group = alert.train ? `${alert.q} ${alert.train.time}` : alert.q;
    byFlight.set(group, [...(byFlight.get(group) ?? []), { file, alert }]);
  }

  let sent = 0;
  const queue = [...byFlight];
  const worker = async () => {
    for (let next; (next = queue.shift());) {
      const [q, waiting] = next;
      if (waiting[0].alert.train) { sent += await checkTrain(waiting).catch(err => { console.error(q, err.message); return 0; }); continue; }
      // Flights that haven't left yet are looked up every 3 minutes.
      if (Math.floor(Date.now() / 60_000) % 3 && waiting.every(w => w.alert.wait)) continue;
      try {
        const flight = await (await getFlight(new Request(`http://local/api/flight?q=${q}`))).json();
        for (const { file, alert } of waiting) {
          if (alert.wait) {
            const flying = tookOff(flight, alert), late = Date.now() - alert.created > 48 * HOURS;
            if (!flying && !late) continue;
            if (!await read(file).catch(() => null)) continue; // canceled meanwhile
            const ok = await send(alert.subscription, { ...(flying ? takeoffNews(flight, alert) : { title: `${alert.name} hasn’t been seen`, body: 'It wasn’t on the radar in the past 48 hours, so this alert has ended.' }), url: `/?flight=${q}`, tag: q });
            const [from, to] = flight.leg ?? [alert.from, alert.to];
            if (flying && ok) await write(file, { ...alert, wait: false, created: Date.now(), from, to, zone: to === alert.to ? alert.zone : null });
            else await remove(file);
            sent++;
            continue;
          }
          const expired = Date.now() - alert.created > 30 * HOURS;
          const news = landing(flight, alert) ?? (expired ? { title: `No landing seen for ${alert.name}`, body: 'This alert has ended. Set it again if the flight is later.' } : null);
          if (!news) {
            const left = alert.early && !alert.warned ? minutesLeft(flight, alert) : null;
            // Read it again first: it may just have been canceled.
            if (left == null || left > alert.early || !await read(file).catch(() => null)) continue;
            await send(alert.subscription, { title: `${alert.name} lands in about ${Math.max(5, Math.round(left / 5) * 5)} minutes`, body: `In ${airport(alert.to ?? flight.leg?.[1]).city}. This is an estimate, and getting out of the airport takes extra time.`, url: `/?flight=${q}`, tag: q });
            await write(file, { ...alert, warned: true });
            sent++;
            continue;
          }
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

async function checkTrain(waiting) {
  const { train } = waiting[0].alert, now = Date.now() / 1000;
  // A repeating alert rests until 90 minutes before departure. Others are checked every 5 minutes until 2 hours before, then every minute.
  if (train.repeat ? train.time - now > 5400 : train.time - now > 7200 && Math.floor(now / 60) % 5) return 0;
  const t = await boardEntry(train, train.repeat ? 900 : 0), time = t?.time ?? train.time;
  let sent = 0;
  for (const { file, alert } of waiting) {
    // Done for today: a single alert ends, a repeating one moves to the next weekday.
    const finish = () => train.repeat ? write(file, { ...alert, train: { ...train, time: nextWeekday(train.time) }, told: { delay: 0, platform: null, soon: false } }) : remove(file);
    // A train disappears from the board once it has left.
    const over = now > time + (t ? t.delay + 90 : alert.told.delay + 900), news = !over && t && trainNews(t, { ...alert, train: { ...train, time } }, now);
    if (!over && !news) continue;
    if (!await read(file).catch(() => null)) continue; // canceled meanwhile
    if (over) { await finish(); continue; }
    const ok = news.quiet || await send(alert.subscription, { title: news.title, body: news.body, url: `/?train=${train.code}&on=${train.station}&at=${time}`, tag: alert.q });
    if (!ok) await remove(file); else if (news.end) await finish(); else await write(file, { ...alert, told: news.told });
    if (!news.quiet) sent++;
  }
  return sent;
}

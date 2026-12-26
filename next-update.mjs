// Prints the newest position and the path since the last run, for the artifact's database.
import { readFile, writeFile } from 'node:fs/promises';
const mark = new URL('./sent.json', import.meta.url);
const s = await (await fetch('http://localhost:4726/api/flight?q=MS726')).json();
s.landed ??= Boolean(s.last?.onGround && Math.abs(s.last.lat - 30.12) < .15 && Math.abs(s.last.lon - 31.41) < .15);
let sent = { count: 0, time: 0, landed: false };
try { sent = JSON.parse(await readFile(mark, 'utf8')); } catch {}
if (!s.last || (s.last.time === sent.time && s.landed === sent.landed)) {
  console.log('NO CHANGE', JSON.stringify({ error: s.error, landed: s.landed, lastSignalMinutesAgo: s.last && Math.round((s.now - s.last.time) / 60000) }));
} else {
  const fresh = s.trail ? s.trail.slice(sent.count) : s.path.filter(p => p[3] > sent.time);
  const path = fresh.filter((_, i) => i % 4 === 0 || i === fresh.length - 1).map(p => p.slice(0, 2).map(n => n.toFixed(2)).join(',')).join(' ');
  console.log(JSON.stringify({ op: 'set', path: `positions/${s.last.time}`, data: { ...s.last, path, landed: s.landed } }));
  await writeFile(mark, JSON.stringify({ count: (s.trail ?? s.path).length, time: s.last.time, landed: s.landed }));
}

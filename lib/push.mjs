// Web push. The app makes its own signing keys the first time and keeps them in the private store.
import * as webpush from 'web-push';
import { read, write } from './store.mjs';

let keys;
export async function pushKeys() {
  if (keys) return keys;
  let saved = await read('keys.json');
  if (!saved) {
    // If two requests get here at once, the first one wins.
    await write('keys.json', webpush.generateVAPIDKeys(), false).catch(() => {});
    saved = await read('keys.json');
  }
  if (!saved) throw new Error('No push keys');
  return keys = saved;
}

// Only the browser makers' own push services, so this can't be used to call other addresses.
const SERVICES = ['push.apple.com', 'fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com'];
export function validSubscription(s) {
  try {
    const url = new URL(s.endpoint);
    return url.protocol === 'https:' && !url.port && s.endpoint.length < 1000 && SERVICES.some(h => url.hostname === h || url.hostname.endsWith(`.${h}`)) &&
      /^[\w-]{80,100}=*$/.test(s.keys.p256dh) && /^[\w-]{20,30}=*$/.test(s.keys.auth);
  } catch { return false; }
}

// Returns false when the phone or browser no longer accepts messages.
export async function send(subscription, message) {
  const { publicKey, privateKey } = await pushKeys();
  const subject = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'example.com'}`;
  try {
    await webpush.sendNotification(subscription, JSON.stringify(message), { vapidDetails: { subject, publicKey, privateKey }, TTL: 6 * 3600, urgency: 'high', timeout: 8000 });
    return true;
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) return false;
    throw err;
  }
}

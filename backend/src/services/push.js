import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';
import { DATA_DIR, all, run } from '../db.js';

let vapidConfig = null;

function loadOrCreateVapid() {
  const envPublic = process.env.VAPID_PUBLIC_KEY;
  const envPrivate = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:hello@vitapulse.app';

  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate, subject };
  }

  const keyFile = path.join(DATA_DIR, 'vapid.json');
  try {
    if (fs.existsSync(keyFile)) {
      const saved = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
      if (saved.publicKey && saved.privateKey) {
        return { publicKey: saved.publicKey, privateKey: saved.privateKey, subject };
      }
    }
  } catch (err) {
    console.warn('[push] Could not read saved VAPID keys:', err.message);
  }

  const generated = webpush.generateVAPIDKeys();
  try {
    fs.writeFileSync(
      keyFile,
      JSON.stringify({ publicKey: generated.publicKey, privateKey: generated.privateKey }, null, 2),
      { mode: 0o600 },
    );
  } catch (err) {
    console.warn('[push] Could not persist VAPID keys:', err.message);
  }
  return { publicKey: generated.publicKey, privateKey: generated.privateKey, subject };
}

export function initPush() {
  if (vapidConfig) return vapidConfig;
  vapidConfig = loadOrCreateVapid();
  webpush.setVapidDetails(vapidConfig.subject, vapidConfig.publicKey, vapidConfig.privateKey);
  return vapidConfig;
}

export function getVapidPublicKey() {
  return initPush().publicKey;
}

export function buildPushPayload(notification) {
  return {
    title: notification.title,
    body: notification.body,
    url: notification.link || '/',
    tag: notification.dedupKey || `vp-${notification.id || Date.now()}`,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-72.png',
    data: { url: notification.link || '/', notificationId: notification.id || null },
  };
}

/** Sends a Web Push message to every subscription of the user. Never throws. */
export async function sendPushToUser(userId, payload) {
  try {
    initPush();
  } catch (err) {
    console.error('[push] VAPID init failed:', err.message);
    return { sent: 0, failed: 0, removed: 0, total: 0 };
  }

  const subscriptions = all('SELECT * FROM push_subscriptions WHERE user_id = ?', userId);
  if (!subscriptions.length) return { sent: 0, failed: 0, removed: 0, total: 0 };

  let sent = 0;
  let failed = 0;
  let removed = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload),
          { TTL: 3600, urgency: 'normal' },
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const status = err?.statusCode;
        if (status === 404 || status === 410) {
          run('DELETE FROM push_subscriptions WHERE endpoint = ?', sub.endpoint);
          removed += 1;
        } else {
          console.warn(`[push] Delivery failed (${status || 'network'}): ${err?.body || err?.message}`);
        }
      }
    }),
  );

  return { sent, failed, removed, total: subscriptions.length };
}

/** Fire-and-forget push for notifications created outside the scheduler. */
export function dispatchPush(notification) {
  if (!notification) return;
  sendPushToUser(notification.userId, buildPushPayload(notification)).catch((err) =>
    console.warn('[push] dispatch error:', err.message),
  );
}

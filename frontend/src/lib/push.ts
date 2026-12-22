import { api } from './api';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext
  );
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    // BASE_URL is '/' for root deployments and '/<repo>/' for GitHub Pages project sites.
    const base = import.meta.env.BASE_URL;
    return await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
  } catch (err) {
    console.warn('[pwa] Service Worker registration failed:', err);
    return null;
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.ready;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/**
 * Requests notification permission, subscribes the browser to Web Push and stores
 * the subscription on the backend. Throws an Error with a user-friendly message on failure.
 */
export async function enablePush(): Promise<PushSubscription> {
  if (!isPushSupported()) {
    throw new Error(
      'Push-уведомления не поддерживаются этим браузером или соединение не защищено (нужен HTTPS или localhost).',
    );
  }
  if (Notification.permission === 'denied') {
    throw new Error(
      'Уведомления заблокированы в настройках браузера. Разрешите их для сайта и попробуйте снова.',
    );
  }
  if (Notification.permission !== 'granted') {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      throw new Error('Вы не разрешили уведомления. Их можно включить в настройках браузера для этого сайта.');
    }
  }

  const registration = await registerServiceWorker();
  if (!registration) throw new Error('Не удалось зарегистрировать Service Worker.');
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const { publicKey } = await api.get<{ publicKey: string }>('/push/public-key');
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
    });
  }
  const payload = subscription.toJSON();
  await api.post('/push/subscribe', {
    endpoint: payload.endpoint,
    keys: payload.keys,
    expirationTime: payload.expirationTime ?? null,
  });
  return subscription;
}

export async function disablePush(): Promise<void> {
  if (!isPushSupported()) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  try {
    await api.post('/push/unsubscribe', { endpoint: subscription.endpoint });
  } finally {
    await subscription.unsubscribe().catch(() => false);
  }
}

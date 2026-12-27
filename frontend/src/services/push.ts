import { api } from './api';

export type PushStatus = 'unsupported' | 'blocked' | 'unavailable' | 'off' | 'on';

export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

function decodeKey(key: string): Uint8Array<ArrayBuffer> {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

const REGISTRATION_WAIT_MS = 5000;

async function getRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), REGISTRATION_WAIT_MS)),
  ]);
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!isPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const registration = await getRegistration();
  if (!registration) return 'unavailable';
  return (await registration.pushManager.getSubscription()) ? 'on' : 'off';
}

export async function enablePush(): Promise<PushStatus> {
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'blocked';
  if (permission !== 'granted') return 'off';
  const registration = await getRegistration();
  const { publicKey } = await api<{ publicKey: string | null }>('/push/key');
  if (!registration || !publicKey) return 'unavailable';
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeKey(publicKey),
  });
  await api('/push/subscriptions', 'POST', subscription.toJSON());
  return 'on';
}

export async function disablePush(): Promise<PushStatus> {
  const subscription = await (await getRegistration())?.pushManager.getSubscription();
  if (subscription) {
    await api('/push/subscriptions', 'DELETE', { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }
  return 'off';
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js');
      const { active } = await navigator.serviceWorker.ready;
      const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
      active?.postMessage({ type: 'cache-assets', urls });
    } catch (error) {
      console.warn('Offline support could not be started', error);
    }
  });
}

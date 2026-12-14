'use client';

export type LocalNotificationPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

export async function showLocalNotification(payload: LocalNotificationPayload) {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    Notification.permission !== 'granted'
  ) {
    return;
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192x192.webp',
      badge: '/icons/icon-192x192.webp',
      tag: payload.tag || 'stockman-local',
      data: { url: payload.url || '/billing' },
    });
  } catch {
    // Ignore notification errors in restricted browser contexts
  }
}
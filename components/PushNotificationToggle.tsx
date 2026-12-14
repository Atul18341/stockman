'use client';

import { useState, useEffect } from 'react';
import { Bell, BellOff, Loader2 } from 'lucide-react';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

type PushNotificationToggleProps = {
  variant?: 'header' | 'settings';
};

export default function PushNotificationToggle({
  variant = 'header',
}: PushNotificationToggleProps) {
  const [status, setStatus] = useState<
    'checking' | 'unsupported' | 'no-sw' | 'denied' | 'unsubscribed' | 'subscribed'
  >('checking');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkSubscription() {
      if (
        typeof window === 'undefined' ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        if (active) setStatus('unsupported');
        return;
      }

      if (Notification.permission === 'denied') {
        if (active) setStatus('denied');
        return;
      }

      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        if (active) setStatus('no-sw');
        return;
      }

      const existing = await reg.pushManager.getSubscription();
      if (active) {
        setStatus(existing ? 'subscribed' : 'unsubscribed');
      }
    }

    checkSubscription().catch(() => {
      if (active) setStatus('unsupported');
    });

    return () => {
      active = false;
    };
  }, []);

  const handleSubscribe = async () => {
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!publicKey) return;

    setLoading(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const permission = await Notification.requestPermission();

      if (permission === 'denied') {
        setStatus('denied');
        return;
      }
      if (permission !== 'granted') return;

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub.toJSON()),
      });

      if (res.ok) {
        setStatus('subscribed');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUnsubscribe = async () => {
    setLoading(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
      }
      setStatus('unsubscribed');
    } finally {
      setLoading(false);
    }
  };

  // Header mode: render only when unsubscribed and ready to opt in
  if (variant === 'header') {
    if (status !== 'unsubscribed') return null;

    return (
      <button
        type="button"
        onClick={handleSubscribe}
        disabled={loading}
        title="Enable low-stock and store push alerts"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 transition cursor-pointer disabled:opacity-60"
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Bell className="w-3.5 h-3.5" />
        )}
        <span className="hidden sm:inline">Enable Alerts</span>
      </button>
    );
  }

  // Settings mode: full device notification control card
  const isSubscribed = status === 'subscribed';
  const isDisabled =
    loading || status === 'checking' || status === 'unsupported' || status === 'no-sw' || status === 'denied';

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <div
          className={`p-2 rounded-lg shrink-0 ${
            isSubscribed ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'
          }`}
        >
          {isSubscribed ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-900">Push Notifications (This Device)</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {status === 'checking' && 'Checking browser notification status...'}
            {status === 'unsupported' && 'This browser does not support Web Push notifications.'}
            {status === 'no-sw' &&
              'Service Worker is inactive (run production build or install PWA on iOS first).'}
            {status === 'denied' &&
              'Notifications are blocked in your browser site settings. Allow notifications to enable.'}
            {status === 'unsubscribed' &&
              'Receive low-stock warnings and store alerts even when Stockman is closed.'}
            {status === 'subscribed' &&
              'Enabled on this browser. Turn off if this is a shared counter device.'}
          </p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={isSubscribed}
        disabled={isDisabled}
        onClick={isSubscribed ? handleUnsubscribe : handleSubscribe}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          isSubscribed ? 'bg-emerald-600' : 'bg-slate-300'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
            isSubscribed ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
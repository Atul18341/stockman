'use client';

import { useEffect, useState, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/offlineDb';
import { syncOfflineOrders } from '@/app/actions/syncActions';

export function useOfflineSync() {
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  const pendingCount = useLiveQuery(
    () => db.orders.where('syncStatus').equals('pending').count(),
    [],
    0
  );

  const flushQueue = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = await db.orders.where('syncStatus').equals('pending').toArray();
    if (pending.length === 0) return;

    setIsSyncing(true);
    try {
      const res = await syncOfflineOrders(pending);
      if (res.success && res.synced.length > 0) {
        for (const item of res.synced) {
          await db.orders.update(item.clientOrderId, {
            syncStatus: 'synced',
            serverOrderId: item.serverOrderId,
          });
        }
      }
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      flushQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Attempt sync on mount and every 30 seconds while online
    flushQueue();
    const interval = setInterval(flushQueue, 30000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, [flushQueue]);

  return { isOnline, isSyncing, pendingCount, flushQueue };
}
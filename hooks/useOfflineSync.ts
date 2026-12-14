'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/offlineDb';
import { syncOfflineOrders } from '@/app/actions/syncActions';
import { showLocalNotification } from '@/lib/localNotify';

export function useOfflineSync() {
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncingRef = useRef(false);

  // Total unsynced items across orders, offline-created products, and godown stock deltas
  const pendingCount = useLiveQuery(async () => {
    const [orders, products, mutations] = await Promise.all([
      db.orders.where('syncStatus').equals('pending').count(),
      db.products.where('syncStatus').equals('pending').count(),
      db.stockMutations.where('syncStatus').equals('pending').count(),
    ]);
    return orders + products + mutations;
  }, [], 0);

  const flushQueue = useCallback(async () => {
    if (syncingRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return;
    }

    syncingRef.current = true;
    setIsSyncing(true);

    try {
      // STEP 1 & 2: Sync offline-created products and godown stock deltas first
      const [pendingProducts, pendingMutations] = await Promise.all([
        db.products.where('syncStatus').equals('pending').toArray(),
        db.stockMutations.where('syncStatus').equals('pending').toArray(),
      ]);

      if (pendingProducts.length > 0 || pendingMutations.length > 0) {
        const prodRes = await fetch('/api/sync/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            newProducts: pendingProducts.map((p) => ({
              tempId: p.id,
              clientProductId: p.clientProductId,
              name: p.name,
              barcode: p.barcode,
              price: p.price,
              gstRate: p.gstRate,
              quantity: p.quantity,
            })),
            stockMutations: pendingMutations.map((m) => ({
              mutationId: m.mutationId,
              productId: m.productId,
              delta: m.delta,
              reason: m.reason,
            })),
          }),
        });

        if (!prodRes.ok) {
          // Stop here so pending orders don't sync with unresolved negative product IDs
          return;
        }

        const { idMap = {}, syncedMutationIds = [] } = (await prodRes.json()) as {
          idMap?: Record<string, number>;
          syncedMutationIds?: string[];
        };

        // Remap negative temp IDs -> real PostgreSQL IDs across products & pending orders
        await db.transaction('rw', db.products, db.orders, db.stockMutations, async () => {
          for (const [tempIdStr, realId] of Object.entries(idMap)) {
            const tempId = Number(tempIdStr);
            const localProd = await db.products.get(tempId);
            if (localProd) {
              await db.products.delete(tempId);
              await db.products.put({
                ...localProd,
                id: realId,
                syncStatus: 'synced',
              });
            }
          }

          if (Object.keys(idMap).length > 0) {
            const pendingOrders = await db.orders
              .where('syncStatus')
              .equals('pending')
              .toArray();

            for (const order of pendingOrders) {
              let changed = false;
              const remappedItems = order.items.map((item) => {
                const mappedId = idMap[String(item.id)];
                if (mappedId !== undefined) {
                  changed = true;
                  return { ...item, id: mappedId };
                }
                return item;
              });

              if (changed) {
                await db.orders.update(order.clientOrderId, { items: remappedItems });
              }
            }
          }

          for (const mutationId of syncedMutationIds) {
            await db.stockMutations.update(mutationId, { syncStatus: 'synced' });
          }
        });
      }

      // STEP 3: Push pending offline orders using your existing Server Action
      const pendingOrders = await db.orders.where('syncStatus').equals('pending').toArray();
      if (pendingOrders.length === 0) return;

      const pendingById = new Map(
        pendingOrders.map((order) => [order.clientOrderId, order])
      );

      const res = await syncOfflineOrders(pendingOrders);
      if (res.success && res.synced.length > 0) {
        await db.transaction('rw', db.orders, async () => {
          for (const item of res.synced) {
            await db.orders.update(item.clientOrderId, {
              syncStatus: 'synced',
              serverOrderId: item.serverOrderId,
            });
          }
        });

        const syncedCount = res.synced.length;
        const syncedTotal = res.synced.reduce(
          (sum, item) => sum + Number(pendingById.get(item.clientOrderId)?.totalAmount || 0),
          0
        );

        void showLocalNotification({
          title: `${syncedCount} Offline ${syncedCount === 1 ? 'Bill' : 'Bills'} Synced`,
          body: `₹${syncedTotal.toFixed(2)} in queued counter sales synced to cloud.`,
          url: '/dashboard',
          tag: 'stockman-local-sync',
        });
      }
    } catch (err) {
      console.warn('Offline sync deferred:', err);
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      void flushQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Attempt sync on mount and every 30 seconds while online
    void flushQueue();
    const interval = setInterval(() => void flushQueue(), 30000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, [flushQueue]);

  return { isOnline, isSyncing, pendingCount, flushQueue };
}
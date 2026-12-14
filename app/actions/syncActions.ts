'use server';

import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import type { OfflineOrder } from '@/lib/offlineDb';
import {
  notifyLowStockProducts,
  notifyOfflineBatchSynced,
  type LowStockItem,
} from '@/lib/stockAlerts';

const LOW_STOCK_THRESHOLD = 5;
const OFFLINE_QUEUE_AGE_MS = 30_000;

export async function syncOfflineOrders(pendingOrders: OfflineOrder[]) {
  const user = await getCurrentUser();
  if (!user) {
    return { success: false, error: 'Unauthorized', synced: [] };
  }

  const synced: { clientOrderId: string; serverOrderId: number }[] = [];
  const newlySyncedOrders: { offlineCreatedAt: string; totalAmount: number }[] = [];
  const stockSpanByProduct = new Map<
    number,
    { name: string; beforeQty: number; afterQty: number }
  >();

  for (const order of pendingOrders) {
    try {
      // 1. Check if this UUID was already synced on an earlier retry
      const existing = await prisma.order.findUnique({
        where: { clientOrderId: order.clientOrderId },
        select: { id: true },
      });

      if (existing) {
        synced.push({ clientOrderId: order.clientOrderId, serverOrderId: existing.id });
        continue;
      }

      // 2. Recalculate totals server-side
      let totalBeforeDiscount = 0;
      for (const item of order.items) {
        const base = item.price * item.qty;
        const tax = order.isGstOn && item.gstRate > 0 ? base * (item.gstRate / 100) : 0;
        totalBeforeDiscount += base + tax;
      }

      const safePercent = Math.min(Math.max(Number(order.discountPercent) || 0, 0), 100);
      const discountAmount = totalBeforeDiscount * (safePercent / 100);
      const finalGrandTotal = Math.max(0, totalBeforeDiscount - discountAmount);

      // 3. Create Order + Deduct Stock atomically
      const { newOrder, updatedProducts } = await prisma.$transaction(async (tx) => {
        const createdOrder = await tx.order.create({
          data: {
            clientOrderId: order.clientOrderId,
            businessId: user.businessId,
            createdBy: user.id,
            customerName: order.customerName.trim() || 'Cash Customer',
            customerPhone: order.customerPhone.trim() || null,
            customerGst: order.customerGst.trim().toUpperCase() || null,
            paymentMethod: order.paymentMethod || 'Cash',
            isGst: order.isGstOn,
            discountPercent: safePercent,
            discountAmount,
            totalAmount: finalGrandTotal,
            offlineCreatedAt: new Date(order.offlineCreatedAt),
            items: {
              create: order.items.map((item) => ({
                productId: item.id,
                productName: item.name,
                quantity: item.qty,
                price: item.price,
                gstRate: item.gstRate,
              })),
            },
          },
        });

        const productsAfterDeduction: {
          id: number;
          name: string;
          beforeQty: number;
          afterQty: number;
        }[] = [];

        for (const item of order.items) {
          const updated = await tx.product.update({
            where: { id: item.id },
            data: { quantity: { decrement: item.qty } },
            select: { id: true, name: true, quantity: true },
          });

          productsAfterDeduction.push({
            id: updated.id,
            name: updated.name,
            beforeQty: updated.quantity + item.qty,
            afterQty: updated.quantity,
          });
        }

        return { newOrder: createdOrder, updatedProducts: productsAfterDeduction };
      });

      synced.push({ clientOrderId: order.clientOrderId, serverOrderId: newOrder.id });
      newlySyncedOrders.push({
        offlineCreatedAt: order.offlineCreatedAt,
        totalAmount: finalGrandTotal,
      });

      for (const p of updatedProducts) {
        const existingSpan = stockSpanByProduct.get(p.id);
        if (existingSpan) {
          existingSpan.afterQty = p.afterQty;
        } else {
          stockSpanByProduct.set(p.id, {
            name: p.name,
            beforeQty: p.beforeQty,
            afterQty: p.afterQty,
          });
        }
      }
    } catch (err) {
      console.error(`Failed syncing order ${order.clientOrderId}:`, err);
    }
  }

  // 4. Fire non-blocking admin push notifications after transactions commit
  if (newlySyncedOrders.length > 0) {
    const lowStockCrossed: LowStockItem[] = [];

    for (const [id, span] of stockSpanByProduct.entries()) {
      const crossedThreshold =
        span.beforeQty > LOW_STOCK_THRESHOLD && span.afterQty <= LOW_STOCK_THRESHOLD;
      const justSoldOut = span.beforeQty > 0 && span.afterQty <= 0;

      if (crossedThreshold || justSoldOut) {
        lowStockCrossed.push({
          id,
          name: span.name,
          quantity: Math.max(0, span.afterQty),
        });
      }
    }

    const now = Date.now();
    const offlineQueuedOrders =
      newlySyncedOrders.length > 1
        ? newlySyncedOrders
        : newlySyncedOrders.filter(
            (o) => now - new Date(o.offlineCreatedAt).getTime() > OFFLINE_QUEUE_AGE_MS
          );

    await Promise.allSettled([
      notifyLowStockProducts(user.businessId, lowStockCrossed),
      ...(offlineQueuedOrders.length > 0
        ? [
            notifyOfflineBatchSynced(
              user.businessId,
              offlineQueuedOrders.length,
              offlineQueuedOrders.reduce((sum, o) => sum + o.totalAmount, 0)
            ),
          ]
        : []),
    ]);
  }

  return { success: true, synced };
}
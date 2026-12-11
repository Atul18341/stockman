'use server';

import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import type { OfflineOrder } from '@/lib/offlineDb';

export async function syncOfflineOrders(pendingOrders: OfflineOrder[]) {
  const user = await getCurrentUser();
  if (!user) {
    return { success: false, error: 'Unauthorized', synced: [] };
  }

  const synced: { clientOrderId: string; serverOrderId: number }[] = [];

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
      const created = await prisma.$transaction(async (tx) => {
        const newOrder = await tx.order.create({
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

        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.id },
            data: { quantity: { decrement: item.qty } },
          });
        }

        return newOrder;
      });

      synced.push({ clientOrderId: order.clientOrderId, serverOrderId: created.id });
    } catch (err) {
      console.error(`Failed syncing order ${order.clientOrderId}:`, err);
    }
  }

  return { success: true, synced };
}
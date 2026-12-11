'use server';

import { prisma } from '@/lib/prisma';

type OrderPayload = {
  items: { id: number; name: string; price: number; gstRate: number; qty: number }[];
  isGstOn: boolean;
  customerName: string;
  customerPhone: string;
  customerGst: string;
  paymentMethod: string;
  discountPercent: number;
};

export async function saveOrder(data: OrderPayload) {
  try {
    if (!data.items || data.items.length === 0) {
      return { success: false, error: 'Cart is empty.' };
    }

    // Replace with session values
    const businessId = 1;
    const userId = 1;

    // Recalculate securely on the server
    let totalBeforeDiscount = 0;
    for (const item of data.items) {
      const base = item.price * item.qty;
      const tax = data.isGstOn && item.gstRate > 0 ? base * (item.gstRate / 100) : 0;
      totalBeforeDiscount += base + tax;
    }

    const safePercent = Math.min(Math.max(Number(data.discountPercent) || 0, 0), 100);
    const discountAmount = totalBeforeDiscount * (safePercent / 100);
    const finalGrandTotal = Math.max(0, totalBeforeDiscount - discountAmount);

    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          businessId,
          createdBy: userId,
          customerName: data.customerName.trim() || 'Cash Customer',
          customerPhone: data.customerPhone.trim() || null,
          customerGst: data.customerGst.trim().toUpperCase() || null,
          paymentMethod: data.paymentMethod || 'Cash',
          isGst: data.isGstOn,
          discountPercent: safePercent,
          discountAmount,
          totalAmount: finalGrandTotal,
          items: {
            create: data.items.map((item) => ({
              productId: item.id,
              productName: item.name,
              quantity: item.qty,
              price: item.price,
              gstRate: item.gstRate,
            })),
          },
        },
      });

      for (const item of data.items) {
        await tx.product.update({
          where: { id: item.id },
          data: { quantity: { decrement: item.qty } },
        });
      }

      return created;
    });

    return { success: true, orderId: order.id };
  } catch (err) {
    console.error('Order Error:', err);
    return { success: false, error: 'Database error while saving order.' };
  }
}
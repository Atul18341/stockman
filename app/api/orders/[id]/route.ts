import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const trimmed = id.trim();
  if (!trimmed) {
    return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
  }

  const cleanedNumeric = trimmed.replace(/^INV-/i, '');
  const numericId = /^\d+$/.test(cleanedNumeric)
    ? Number.parseInt(cleanedNumeric, 10)
    : null;

  try {
    const order = await prisma.order.findFirst({
      where: {
        businessId: user.businessId,
        OR: [
          ...(numericId !== null ? [{ id: numericId }] : []),
          { clientOrderId: trimmed },
        ],
      },
      include: {
        items: true,
        business: true,
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Receipt not found' }, { status: 404 });
    }

    return NextResponse.json({
      order: {
        displayId: `INV-${order.id}`,
        clientOrderId: order.clientOrderId ?? undefined,
        serverOrderId: order.id,
        items: order.items.map((item) => ({
          id: item.productId ?? item.id,
          name: item.productName,
          price: Number(item.price),
          gstRate: Number(item.gstRate ?? 0),
          qty: item.quantity,
        })),
        isGstOn: Boolean(order.isGst),
        customerName: order.customerName || 'Cash Customer',
        customerPhone: order.customerPhone || '',
        customerGst: order.customerGst || '',
        paymentMethod: order.paymentMethod || 'Cash',
        discountPercent: Number(order.discountPercent ?? 0),
        discountAmount: Number(order.discountAmount ?? 0),
        totalAmount: Number(order.totalAmount),
        createdAt: order.createdAt.toISOString(),
        syncStatus: 'server',
      },
      business: order.business
        ? {
            name: order.business.name,
            address: order.business.address ?? null,
            phone: order.business.phone ?? null,
            gstin: order.business.gstin ?? null,
            logoImage: order.business.logoImage ?? null,
            signatureImage: order.business.signatureImage ?? null,
            upiId: order.business.upiId ?? null,
            bankName: order.business.bankName ?? null,
            accountNumber: order.business.accountNumber ?? null,
            ifscCode: order.business.ifscCode ?? null,
            terms: order.business.terms ?? null,
          }
        : null,
    });
  } catch (err) {
    console.error('Fetch receipt error:', err);
    return NextResponse.json({ error: 'Failed to load receipt' }, { status: 500 });
  }
}
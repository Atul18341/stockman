import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';

type IncomingProduct = {
  tempId: number; // Negative local ID
  clientProductId: string;
  name: string;
  barcode?: string | null;
  price: number;
  gstRate: number;
  quantity: number;
};

type IncomingStockMutation = {
  mutationId: string;
  productId: number; // Positive server ID or negative tempId
  delta: number;
  reason: 'restock' | 'adjustment';
};

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      newProducts?: IncomingProduct[];
      stockMutations?: IncomingStockMutation[];
    };

    const newProducts = Array.isArray(body.newProducts) ? body.newProducts : [];
    const stockMutations = Array.isArray(body.stockMutations) ? body.stockMutations : [];

    const idMap: Record<number, number> = {};
    const syncedMutationIds: string[] = [];

    // 1. Create or reconcile offline-created products (idempotent on clientProductId)
    for (const p of newProducts) {
      if (!p.clientProductId || !p.name?.trim()) continue;

      const existing = await prisma.product.findFirst({
        where: {
          businessId: user.businessId,
          clientProductId: p.clientProductId,
        },
        select: { id: true },
      });

      if (existing) {
        idMap[p.tempId] = existing.id;
        continue;
      }

      const created = await prisma.product.create({
        data: {
          businessId: user.businessId,
          clientProductId: p.clientProductId,
          name: p.name.trim(),
          barcode: p.barcode?.trim() || null,
          price: Number(p.price) || 0,
          gstRate: Number(p.gstRate) || 0,
          quantity: Math.max(0, Math.floor(Number(p.quantity) || 0)),
        },
        select: { id: true },
      });

      idMap[p.tempId] = created.id;
    }

    // 2. Apply append-only stock deltas (+50 restock, -2 damaged, etc.)
    for (const m of stockMutations) {
      const targetProductId = idMap[m.productId] ?? m.productId;
      if (!Number.isInteger(targetProductId) || targetProductId <= 0) continue;

      const delta = Math.trunc(Number(m.delta) || 0);
      if (delta === 0) {
        syncedMutationIds.push(m.mutationId);
        continue;
      }

      const updated = await prisma.product.updateMany({
        where: {
          id: targetProductId,
          businessId: user.businessId,
        },
        data: {
          quantity: { increment: delta },
        },
      });

      if (updated.count > 0) {
        syncedMutationIds.push(m.mutationId);
      }
    }

    return NextResponse.json({
      ok: true,
      idMap,
      syncedMutationIds,
    });
  } catch (err) {
    console.error('Product sync error:', err);
    return NextResponse.json(
      { error: 'Failed to sync offline products and stock updates.' },
      { status: 500 }
    );
  }
}
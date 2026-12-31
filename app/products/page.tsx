import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import AppShell from '@/components/AppShell';
import ProductsClient from '@/components/ProductsClient';

function ProductsFallback() {
  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-8 w-56 bg-slate-200 rounded-lg" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="h-96 bg-white border border-slate-200 rounded-xl" />
      </div>
    </div>
  );
}

async function ProductsContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin') redirect('/billing');

  const [products, business] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: user.businessId },
      select: {
        id: true,
        name: true,
        barcode: true,
        price: true,
        gstRate: true,
        quantity: true,
      },
      orderBy: [{ quantity: 'asc' }, { name: 'asc' }],
    }),
    prisma.business.findUnique({
      where: { id: user.businessId },
      select: { name: true },
    }),
  ]);

  return (
    <AppShell user={user}>
      <ProductsClient
        initialProducts={products}
        businessId={user.businessId}
        businessName={business?.name ?? ''}
      />
    </AppShell>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<ProductsFallback />}>
      <ProductsContent />
    </Suspense>
  );
}

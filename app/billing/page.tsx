import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUserSafe } from '@/lib/session';
import AppShell from '@/components/AppShell';
import BillingClient from '@/components/BillingClient';

function BillingFallback() {
  return (
    <div className="h-[100dvh] bg-slate-50 p-4 animate-pulse">
      <div className="h-14 bg-white border border-slate-200 rounded-xl mb-4" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100%-4.5rem)]">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl" />
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl" />
      </div>
    </div>
  );
}

async function BillingContent() {
  const auth = await getCurrentUserSafe();

  if (auth.status === 'unauthenticated') {
    redirect('/login');
  }

  // Boot directly into IndexedDB offline mode when PostgreSQL is unreachable
  if (auth.status === 'offline') {
    return (
      <AppShell initialUser={null}>
        <BillingClient
          initialUser={null}
          initialBusiness={null}
          initialProducts={[]}
          initialIsGstRegistered={false}
          isOfflineBoot
        />
      </AppShell>
    );
  }

  const user = auth.user;

  try {
    const [business, products] = await Promise.all([
      prisma.business.findUnique({
        where: { id: user.businessId },
        select: {
          id: true,
          name: true,
          phone: true,
          address: true,
          gstin: true,
          upiId: true,
          logoImage: true,
          signatureImage: true,
          terms: true,
        },
      }),
      prisma.product.findMany({
        where: {
          businessId: user.businessId,
          quantity: { gt: 0 },
        },
        select: {
         id: true,
         name: true,
         barcode: true, // <-- add this
         price: true,
         gstRate: true,
         quantity: true,
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    return (
      <AppShell initialUser={user}>
        <BillingClient
          initialUser={user}
          initialBusiness={business}
          initialProducts={products}
          initialIsGstRegistered={Boolean(business?.gstin)}
          isOfflineBoot={false}
        />
      </AppShell>
    );
  } catch (err) {
    console.warn('Database unreachable during billing load, falling back to offline mode:', err);
    return (
      <AppShell initialUser={user}>
        <BillingClient
          initialUser={user}
          initialBusiness={null}
          initialProducts={[]}
          initialIsGstRegistered={false}
          isOfflineBoot
        />
      </AppShell>
    );
  }
}

export default function BillingPage() {
  return (
    <Suspense fallback={<BillingFallback />}>
      <BillingContent />
    </Suspense>
  );
}
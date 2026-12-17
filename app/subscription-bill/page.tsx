import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import AppShell from '@/components/AppShell';
import SubscriptionInvoice from '@/components/SubscriptionInvoice';

function SubscriptionBillFallback() {
  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
        <div className="h-8 w-64 bg-slate-200 rounded-lg" />
        <div className="h-[540px] bg-white border border-slate-200 rounded-2xl" />
      </div>
    </div>
  );
}

async function SubscriptionBillContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin') redirect('/billing');

  const business = await prisma.business.findUnique({
    where: { id: user.businessId },
    select: {
      id: true,
      name: true,
      phone: true,
      gstin: true,
      address: true,
    },
  });

  if (!business) redirect('/dashboard');

  return (
    <AppShell user={user}>
      <SubscriptionInvoice business={business} issuedAtIso={new Date().toISOString()}/>
    </AppShell>
  );
}

export default function SubscriptionBillPage() {
  return (
    <Suspense fallback={<SubscriptionBillFallback />}>
      <SubscriptionBillContent />
    </Suspense>
  );
}

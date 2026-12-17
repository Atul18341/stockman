import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import AppShell from '@/components/AppShell';
import SalesDashboardClient, {
  type DashboardOrder,
} from '@/components/SalesDashboardClient';

const RANGE_DAYS: Record<string, number | null> = {
  today: 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
  all: null,
};

function getIstDateKey(date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getIstStartOfDayUtc(daysAgo = 0): Date {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  ist.setUTCHours(0, 0, 0, 0);
  ist.setUTCDate(ist.getUTCDate() - daysAgo);
  return new Date(ist.getTime() - 5.5 * 60 * 60 * 1000);
}

function DashboardFallback() {
  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-8 w-56 bg-slate-200 rounded-lg" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl" />
      </div>
    </div>
  );
}

async function DashboardContent({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin') redirect('/billing');

  const resolvedParams = await searchParams;
  const activeRange =
    resolvedParams.range && resolvedParams.range in RANGE_DAYS
      ? resolvedParams.range
      : '30d';

  const days = RANGE_DAYS[activeRange];
  const fromDate = days ? getIstStartOfDayUtc(days - 1) : undefined;
  const serverTodayKey = getIstDateKey();

  const [business, orders] = await Promise.all([
    prisma.business.findUnique({
      where: { id: user.businessId },
      select: { phone: true, address: true },
    }),
    prisma.order.findMany({
      where: {
        businessId: user.businessId,
        ...(fromDate ? { offlineCreatedAt: { gte: fromDate } } : {}),
      },
      include: {
        user: { select: { username: true } },
        items: {
          select: {
            productName: true,
            quantity: true,
            price: true,
            gstRate: true,
          },
        },
      },
      orderBy: { offlineCreatedAt: 'desc' },
      take: 1000,
    }),
  ]);

  const missingProfileFields: string[] = [];
  if (!business?.phone) missingProfileFields.push('Phone Number');
  if (!business?.address) missingProfileFields.push('Shop Address');

  const serializedOrders: DashboardOrder[] = orders.map((order) => {
    let taxableAmount = 0;
    let gstAmount = 0;

    for (const item of order.items) {
      const base = item.price * item.quantity;
      taxableAmount += base;
      if (order.isGst && item.gstRate > 0) {
        gstAmount += base * (item.gstRate / 100);
      }
    }

    return {
      id: order.id,
      clientOrderId: order.clientOrderId,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerGst: order.customerGst,
      paymentMethod: order.paymentMethod,
      isGst: order.isGst,
      taxableAmount,
      gstAmount,
      discountPercent: order.discountPercent,
      discountAmount: order.discountAmount,
      totalAmount: order.totalAmount,
      itemCount: order.items.reduce((sum, i) => sum + i.quantity, 0),
      cashierName: order.user.username,
      createdAt: order.offlineCreatedAt.toISOString(),
    };
  });

  return (
    <AppShell user={user}>
      <SalesDashboardClient
        orders={serializedOrders}
        activeRange={activeRange}
        missingProfileFields={missingProfileFields}
        serverTodayKey={serverTodayKey}
      />
    </AppShell>
  );
}

export default function SalesDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import AppShell from '@/components/AppShell';
import SubscriptionInvoice, {
  type SubscriptionLineItem,
} from '@/components/SubscriptionInvoice';

const SUPPLIER_STATE_CODE = '10'; // Bihar
const DEFAULT_ANNUAL_RATE = 4999;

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
  if (user.role !== 'admin' && user.role !== 'superadmin') redirect('/billing');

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

  const invoiceNo = `LYSS/2026-27/STM-${String(business.id).padStart(3, '0')}`;
  const start = new Date();
  const end = new Date(start.getTime());
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  end.setUTCDate(end.getUTCDate() - 1);

  const cleanedGstin = (business.gstin ?? '').trim().toUpperCase();
  const statePrefix =
    cleanedGstin.length >= 2 ? cleanedGstin.slice(0, 2) : SUPPLIER_STATE_CODE;
  const isIntraState = statePrefix === SUPPLIER_STATE_CODE;
  const placeOfSupply = isIntraState ? 'Bihar (10)' : `State Code (${statePrefix})`;

  const items: SubscriptionLineItem[] = [
    {
      id: 'item-1',
      description:
        'Stockman POS — Annual SaaS Subscription (Offline-First GST Billing, Inventory, Barcode & Cloud Sync License)',
      sac: '998314',
      qty: 1,
      unitLabel: 'Yr',
      rate: DEFAULT_ANNUAL_RATE,
      gstRate: 18,
    },
    {
      id: 'item-2',
      description:
        'Initial Setup, Catalog Onboarding & Staff Training (Promotional Waiver)',
      sac: '998313',
      qty: 1,
      unitLabel: 'Job',
      rate: 0,
      gstRate: 18,
    },
  ];

  const taxableAmount = DEFAULT_ANNUAL_RATE;
  const totalTax = taxableAmount * 0.18;

  // Single atomic round-trip: returns existing snapshot or creates it once
  const savedInvoice = await prisma.subscriptionInvoice.upsert({
    where: { invoiceNo },
    update: {},
    create: {
      invoiceNo,
      businessId: business.id,
      clientName: business.name,
      clientAddress: business.address,
      clientPhone: business.phone,
      clientGstin: cleanedGstin || null,
      invoiceDate: start,
      periodStart: start,
      periodEnd: end,
      paymentMode: 'UPI / NEFT',
      paymentStatus: 'PAID',
      placeOfSupply,
      isIntraState,
      taxableAmount,
      cgstAmount: isIntraState ? totalTax / 2 : 0,
      sgstAmount: isIntraState ? totalTax / 2 : 0,
      igstAmount: isIntraState ? 0 : totalTax,
      grandTotal: taxableAmount + totalTax,
      items,
    },
  });

  return (
    <AppShell user={user}>
      <SubscriptionInvoice
        invoice={{
          id: savedInvoice.id,
          invoiceNo: savedInvoice.invoiceNo,
          businessId: savedInvoice.businessId,
          clientName: savedInvoice.clientName,
          clientAddress: savedInvoice.clientAddress,
          clientPhone: savedInvoice.clientPhone,
          clientGstin: savedInvoice.clientGstin,
          periodStart: savedInvoice.periodStart.toISOString(),
          periodEnd: savedInvoice.periodEnd.toISOString(),
          invoiceDate: savedInvoice.invoiceDate.toISOString(),
          paymentMode: savedInvoice.paymentMode,
          paymentStatus: savedInvoice.paymentStatus,
          paymentRef: savedInvoice.paymentRef,
          placeOfSupply: savedInvoice.placeOfSupply,
          isIntraState: savedInvoice.isIntraState,
          taxableAmount: savedInvoice.taxableAmount,
          cgstAmount: savedInvoice.cgstAmount,
          sgstAmount: savedInvoice.sgstAmount,
          igstAmount: savedInvoice.igstAmount,
          grandTotal: savedInvoice.grandTotal,
          items: savedInvoice.items as unknown as SubscriptionLineItem[],
        }}
        canToggleSignature={user.role === 'superadmin'}
      />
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

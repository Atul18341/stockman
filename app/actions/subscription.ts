'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';

export type SubscriptionLineItem = {
  id: string;
  description: string;
  sac: string;
  qty: number;
  unitLabel: string;
  rate: number;
  gstRate: number;
};

export type CreateSubscriptionInvoiceInput = {
  businessId: number;
  invoiceNo: string;
  invoiceDate: string; // YYYY-MM-DD
  periodStart: string; // YYYY-MM-DD
  periodEnd: string;   // YYYY-MM-DD
  clientName: string;
  clientAddress?: string;
  clientPhone?: string;
  clientGstin?: string;
  paymentMode: string;
  paymentRef?: string;
  items: SubscriptionLineItem[];
};

const SUPPLIER_STATE_CODE = '10'; // Bihar

export async function saveSubscriptionInvoice(input: CreateSubscriptionInvoiceInput) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    throw new Error('Unauthorized');
  }

  const cleanedGstin = (input.clientGstin ?? '').trim().toUpperCase();
  const statePrefix = cleanedGstin.length >= 2 ? cleanedGstin.slice(0, 2) : SUPPLIER_STATE_CODE;
  const isIntraState = statePrefix === SUPPLIER_STATE_CODE;
  const placeOfSupply = isIntraState ? 'Bihar (10)' : `State Code (${statePrefix})`;

  let taxableAmount = 0;
  let totalTax = 0;

  for (const item of input.items) {
    const lineTaxable = Math.max(0, item.qty * item.rate);
    taxableAmount += lineTaxable;
    totalTax += lineTaxable * (item.gstRate / 100);
  }

  const cgstAmount = isIntraState ? totalTax / 2 : 0;
  const sgstAmount = isIntraState ? totalTax / 2 : 0;
  const igstAmount = isIntraState ? 0 : totalTax;
  const grandTotal = taxableAmount + totalTax;

  const invoice = await prisma.subscriptionInvoice.create({
    data: {
      invoiceNo: input.invoiceNo.trim(),
      businessId: input.businessId,
      clientName: input.clientName.trim(),
      clientAddress: input.clientAddress?.trim() || null,
      clientPhone: input.clientPhone?.trim() || null,
      clientGstin: cleanedGstin || null,
      invoiceDate: new Date(`${input.invoiceDate}T00:00:00+05:30`),
      periodStart: new Date(`${input.periodStart}T00:00:00+05:30`),
      periodEnd: new Date(`${input.periodEnd}T00:00:00+05:30`),
      paymentMode: input.paymentMode,
      paymentRef: input.paymentRef?.trim() || null,
      placeOfSupply,
      isIntraState,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      grandTotal,
      items: input.items,
    },
  });

  revalidatePath('/subscription-bill');
  return { success: true, invoiceId: invoice.id, invoiceNo: invoice.invoiceNo };
}

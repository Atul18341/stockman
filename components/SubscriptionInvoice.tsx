'use client';

import { useMemo } from 'react';
import { Printer, CheckCircle2, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

export type OwnerBusinessProfile = {
  id: number;
  name: string;
  phone: string | null;
  gstin: string | null;
  address: string | null;
  createdAt?: string;
};

type SubscriptionInvoiceProps = {
  business: OwnerBusinessProfile;
  annualRate?: number;
  issuedAtIso?: string;
};

const SUPPLIER = {
  legalName: 'LYSS Technology Private Limited',
  address: 'H.No. 3/365, Lakho Binda, Santu Nagar, Madhubani, Bihar – 847211',
  gstin: '10AAFCL6892H1ZF',
  stateCode: '10',
  stateName: 'Bihar',
  phone: '+91-9122461780',
  email: 'stockman@lyss.in',
  bankName: 'HDFC Bank',
  accountNumber: '50200100317387',
  ifsc: 'HDFC0002750',
};

const STATE_CODES: Record<string, string> = {
  '07': 'Delhi',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '27': 'Maharashtra',
  '29': 'Karnataka',
};

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatIstDisplayDate(date: Date): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const month = MONTHS_SHORT[ist.getUTCMonth()];
  const year = ist.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export default function SubscriptionInvoice({
  business,
  annualRate = 4999,
  issuedAtIso,
}: SubscriptionInvoiceProps) {
  const { invoiceNo, invoiceDate, periodStart, periodEnd } = useMemo(() => {
    const start = new Date(business.createdAt ?? issuedAtIso ?? '2026-12-15T00:00:00.000Z');
    const end = new Date(start.getTime());
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    end.setUTCDate(end.getUTCDate() - 1);

    const paddedId = String(business.id).padStart(3, '0');
    return {
      invoiceNo: `LYSS/2026-27/STM-${paddedId}`,
      invoiceDate: formatIstDisplayDate(start),
      periodStart: formatIstDisplayDate(start),
      periodEnd: formatIstDisplayDate(end),
    };
  }, [business.id, business.createdAt, issuedAtIso]);

  const supplyInfo = useMemo(() => {
    const cleaned = (business.gstin ?? '').trim().toUpperCase();
    const prefix = cleaned.length >= 2 ? cleaned.slice(0, 2) : SUPPLIER.stateCode;
    const isIntraState = prefix === SUPPLIER.stateCode;
    const stateName = STATE_CODES[prefix] || (isIntraState ? 'Bihar' : `State Code ${prefix}`);
    return { code: prefix, stateName, isIntraState };
  }, [business.gstin]);

  const totals = useMemo(() => {
    const taxable = annualRate;
    const totalTax = taxable * 0.18;
    const cgst = supplyInfo.isIntraState ? totalTax / 2 : 0;
    const sgst = supplyInfo.isIntraState ? totalTax / 2 : 0;
    const igst = supplyInfo.isIntraState ? 0 : totalTax;
    const grandTotal = taxable + totalTax;
    return { taxable, cgst, sgst, igst, grandTotal };
  }, [annualRate, supplyInfo.isIntraState]);

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-5">
      {/* Top Action Bar (Hidden when printing/saving PDF) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-2 rounded-lg transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-800">My Stockman Subscription Bill</h1>
            <p className="text-xs text-slate-500">
              Official GST tax invoice issued by {SUPPLIER.legalName}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2.5 rounded-xl text-sm shadow-sm transition cursor-pointer"
        >
          <Printer className="w-4 h-4" /> Download / Print PDF
        </button>
      </div>

      {/* A4 Printable Invoice */}
      <div className="bg-white rounded-2xl border border-slate-300 shadow-sm p-6 sm:p-8 print:border-none print:shadow-none print:p-0 text-slate-900">
        {/* Supplier & Invoice Metadata */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-4 border-b-2 border-slate-900 pb-5">
          <div>
            <div className="text-xs font-extrabold uppercase tracking-widest text-indigo-700">
              Tax Invoice • SaaS Subscription
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">{SUPPLIER.legalName}</h2>
            <p className="text-xs text-slate-600 mt-1 max-w-md">{SUPPLIER.address}</p>
            <p className="text-xs font-mono font-bold text-slate-800 mt-1">
              GSTIN: {SUPPLIER.gstin} | State: {SUPPLIER.stateName} ({SUPPLIER.stateCode})
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              Phone: {SUPPLIER.phone} | Email: {SUPPLIER.email}
            </p>
          </div>

          <div className="sm:text-right bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1 shrink-0">
            <div>
              <span className="text-slate-500">Invoice No.:</span>{' '}
              <span className="font-mono font-extrabold">{invoiceNo}</span>
            </div>
            <div>
              <span className="text-slate-500">Invoice Date:</span>{' '}
              <span className="font-bold">{invoiceDate}</span>
            </div>
            <div>
              <span className="text-slate-500">Subscription Period:</span>{' '}
              <span className="font-bold">
                {periodStart} – {periodEnd}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Place of Supply:</span>{' '}
              <span className="font-bold">
                {supplyInfo.stateName} ({supplyInfo.code})
              </span>
            </div>
          </div>
        </div>

        {/* Billed To (Owner's Registered Business) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-slate-200 text-xs">
          <div>
            <div className="font-extrabold uppercase text-slate-400 mb-1">Billed To</div>
            <div className="text-sm font-extrabold text-slate-900">{business.name}</div>
            {business.address && <div className="text-slate-600 mt-0.5">{business.address}</div>}
            {business.phone && <div className="text-slate-600 mt-0.5">Phone: {business.phone}</div>}
            <div className="font-mono font-bold text-slate-800 mt-1">
              GSTIN: {business.gstin?.trim() ? business.gstin.trim() : 'Unregistered (B2C)'}
            </div>
          </div>

          <div className="sm:text-right flex flex-col justify-end">
            <div className="inline-flex sm:justify-end items-center gap-1.5 text-emerald-700 font-bold">
              <CheckCircle2 className="w-4 h-4" />
              {supplyInfo.isIntraState
                ? 'Intra-State Supply (CGST + SGST)'
                : 'Inter-State Supply (IGST)'}
            </div>
            <div className="text-slate-500 mt-1">
              Status: <span className="font-bold text-emerald-700">Active Subscription</span>
            </div>
          </div>
        </div>

        {/* Line Items */}
        <div className="overflow-x-auto my-5">
          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="border border-slate-700 p-2 text-center w-10">#</th>
                <th className="border border-slate-700 p-2 text-left">Description of Service</th>
                <th className="border border-slate-700 p-2 text-center w-20">SAC</th>
                <th className="border border-slate-700 p-2 text-center w-16">Qty</th>
                <th className="border border-slate-700 p-2 text-right w-24">Rate (₹)</th>
                <th className="border border-slate-700 p-2 text-right w-24">Taxable (₹)</th>
                {supplyInfo.isIntraState ? (
                  <>
                    <th className="border border-slate-700 p-2 text-right w-20">CGST (9%)</th>
                    <th className="border border-slate-700 p-2 text-right w-20">SGST (9%)</th>
                  </>
                ) : (
                  <th className="border border-slate-700 p-2 text-right w-24">IGST (18%)</th>
                )}
                <th className="border border-slate-700 p-2 text-right w-28">Total (₹)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white">
                <td className="border border-slate-300 p-2 text-center">1</td>
                <td className="border border-slate-300 p-2 font-medium">
                  Stockman POS — Annual SaaS Subscription (Offline-First GST Billing, Inventory,
                  Barcode &amp; Cloud Sync License)
                </td>
                <td className="border border-slate-300 p-2 text-center font-mono">998314</td>
                <td className="border border-slate-300 p-2 text-center">1 Yr</td>
                <td className="border border-slate-300 p-2 text-right">
                  {totals.taxable.toFixed(2)}
                </td>
                <td className="border border-slate-300 p-2 text-right font-semibold">
                  {totals.taxable.toFixed(2)}
                </td>
                {supplyInfo.isIntraState ? (
                  <>
                    <td className="border border-slate-300 p-2 text-right">
                      {totals.cgst.toFixed(2)}
                    </td>
                    <td className="border border-slate-300 p-2 text-right">
                      {totals.sgst.toFixed(2)}
                    </td>
                  </>
                ) : (
                  <td className="border border-slate-300 p-2 text-right">
                    {totals.igst.toFixed(2)}
                  </td>
                )}
                <td className="border border-slate-300 p-2 text-right font-extrabold">
                  {totals.grandTotal.toFixed(2)}
                </td>
              </tr>
              <tr className="bg-slate-50/60">
                <td className="border border-slate-300 p-2 text-center">2</td>
                <td className="border border-slate-300 p-2 font-medium">
                  Initial Setup, Catalog Onboarding &amp; Staff Training (Promotional Waiver)
                </td>
                <td className="border border-slate-300 p-2 text-center font-mono">998313</td>
                <td className="border border-slate-300 p-2 text-center">1 Job</td>
                <td className="border border-slate-300 p-2 text-right">0.00</td>
                <td className="border border-slate-300 p-2 text-right font-semibold">0.00</td>
                {supplyInfo.isIntraState ? (
                  <>
                    <td className="border border-slate-300 p-2 text-right">0.00</td>
                    <td className="border border-slate-300 p-2 text-right">0.00</td>
                  </>
                ) : (
                  <td className="border border-slate-300 p-2 text-right">0.00</td>
                )}
                <td className="border border-slate-300 p-2 text-right font-extrabold">0.00</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Footer: Bank Details & Totals */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 pt-2">
          <div className="sm:col-span-7 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-1">
            <div className="font-extrabold uppercase text-slate-700 mb-1">
              Bank &amp; Settlement Details
            </div>
            <div>
              <span className="text-slate-500">Account Name:</span>{' '}
              <span className="font-bold">{SUPPLIER.legalName}</span>
            </div>
            <div>
              <span className="text-slate-500">Bank Name:</span>{' '}
              <span className="font-bold">{SUPPLIER.bankName}</span>
            </div>
            <div>
              <span className="text-slate-500">Account No.:</span>{' '}
              <span className="font-mono font-bold">{SUPPLIER.accountNumber}</span>
            </div>
            <div>
              <span className="text-slate-500">IFSC Code:</span>{' '}
              <span className="font-mono font-bold">{SUPPLIER.ifsc}</span>
            </div>
            <p className="text-[11px] text-slate-500 pt-2">
              1. Tax is not payable under Reverse Charge Mechanism (RCM).
              <br />
              2. Subject to Madhubani, Bihar jurisdiction.
            </p>
          </div>

          <div className="sm:col-span-5 flex flex-col justify-between">
            <div className="space-y-1.5 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-600">Taxable Amount:</span>
                <span className="font-bold">₹{totals.taxable.toFixed(2)}</span>
              </div>
              {supplyInfo.isIntraState ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-600">CGST (9%):</span>
                    <span className="font-bold">₹{totals.cgst.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">SGST (9%):</span>
                    <span className="font-bold">₹{totals.sgst.toFixed(2)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span className="text-slate-600">IGST (18%):</span>
                  <span className="font-bold">₹{totals.igst.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-extrabold text-slate-900">
                <span>Grand Total:</span>
                <span>₹{totals.grandTotal.toFixed(2)}</span>
              </div>
            </div>

            <div className="text-right mt-8 pt-4 text-xs">
              <div className="font-bold text-slate-800">For {SUPPLIER.legalName}</div>
              <div className="text-slate-500 mt-6">Authorized Signatory</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

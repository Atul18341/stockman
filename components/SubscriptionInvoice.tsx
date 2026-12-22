'use client';

import { useEffect, useState } from 'react';
import {
  Printer,
  CheckCircle2,
  Clock3,
  ArrowLeft,
  Building2,
  CalendarDays,
  CreditCard,
  FileText,
  MapPin,
  Phone,
  Mail,
  Landmark,
  ShieldCheck,
  PenTool,
} from 'lucide-react';
import Link from 'next/link';
import { getOrFetchSignatureUrl } from '@/lib/offlineDb';

export type SubscriptionLineItem = {
  id: string;
  description: string;
  sac: string;
  qty: number;
  unitLabel: string;
  rate: number;
  gstRate: number;
};

export type SavedSubscriptionInvoice = {
  id: number;
  invoiceNo: string;
  businessId: number;
  clientName: string;
  clientAddress: string | null;
  clientPhone: string | null;
  clientGstin: string | null;
  periodStart: string;
  periodEnd: string;
  invoiceDate: string;
  paymentMode: string;
  paymentStatus: string;
  paymentRef: string | null;
  placeOfSupply: string;
  isIntraState: boolean;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  items: SubscriptionLineItem[];
};

type SubscriptionInvoiceProps = {
  invoice: SavedSubscriptionInvoice;
  logoUrl?: string;
  signatureEndpoint?: string;
  canToggleSignature?: boolean;
  defaultShowSignature?: boolean;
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

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatIstDisplayDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  return `${String(ist.getUTCDate()).padStart(2, '0')} ${
    MONTHS[ist.getUTCMonth()]
  } ${ist.getUTCFullYear()}`;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const formatINR = (amount: number) =>
  new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(amount));

const money = (amount: number) => `₹${formatINR(amount)}`;

export default function SubscriptionInvoice({
  invoice,
  logoUrl = '/icons/lyss-logo.png',
  signatureEndpoint = '/api/assets/signature',
  canToggleSignature = false,
  defaultShowSignature = false,
}: SubscriptionInvoiceProps) {
  const [logoError, setLogoError] = useState(false);
  const [showSignature, setShowSignature] = useState(
    canToggleSignature && defaultShowSignature
  );
  const [sigObjectUrl, setSigObjectUrl] = useState<string | null>(null);
  const [sigError, setSigError] = useState(false);
  const [sigLoading, setSigLoading] = useState(false);

  const shouldDisplaySignature = canToggleSignature && showSignature;

  useEffect(() => {
    if (!shouldDisplaySignature) return;

    let active = true;
    let createdUrl: string | null = null;
    setSigLoading(true);
    setSigError(false);

    getOrFetchSignatureUrl(signatureEndpoint)
      .then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setSigObjectUrl(url);
        setSigError(!url);
      })
      .catch(() => {
        if (active) setSigError(true);
      })
      .finally(() => {
        if (active) setSigLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [shouldDisplaySignature, signatureEndpoint]);

  const invoiceDate = formatIstDisplayDate(invoice.invoiceDate);
  const periodStart = formatIstDisplayDate(invoice.periodStart);
  const periodEnd = formatIstDisplayDate(invoice.periodEnd);

  const isPaid = invoice.paymentStatus.toLowerCase() === 'paid';
  const statusClass = isPaid
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 print:border-emerald-400'
    : 'bg-amber-50 text-amber-700 border-amber-200 print:border-amber-400';

  const totalQty = invoice.items.reduce((sum, item) => sum + item.qty, 0);

  return (
    <main className="min-h-screen bg-slate-100/80 py-6 px-3 sm:px-6 print:min-h-0 print:bg-white print:p-0">
      {/* ACTION BAR */}
      <div className="max-w-5xl mx-auto mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm hover:bg-slate-50"
          >
            <ArrowLeft size={15} />
            Dashboard
          </Link>

          <div>
            <h1 className="text-base font-bold text-slate-900">
              Subscription Invoice
            </h1>
            <p className="text-[11px] text-slate-500">
              Stockman by LYSS Technology
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {canToggleSignature && (
            <button
              type="button"
              onClick={() => setShowSignature((prev) => !prev)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold shadow-sm transition cursor-pointer ${
                showSignature
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <PenTool size={15} />
              {showSignature ? 'Hide Signature' : 'Show Signature'}
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-indigo-800 cursor-pointer"
          >
            <Printer size={16} />
            Download / Print PDF
          </button>
        </div>
      </div>

      {/* INVOICE PAPER */}
      <article className="invoice-paper mx-auto max-w-5xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
        <div className="h-1.5 bg-gradient-to-r from-indigo-700 via-blue-600 to-emerald-500 print:bg-indigo-700" />

        <div className="p-5 sm:p-9 print:p-2">
          {/* HEADER */}
          <header className="flex flex-col gap-5 border-b border-slate-200 print:border-slate-400 pb-6 sm:flex-row sm:items-start sm:justify-between print:flex-row print:items-start print:justify-between">
            <div className="flex gap-4">
              <div className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-xl border border-slate-200 print:border-slate-300 bg-white p-2">
                {!logoError ? (
                  <img
                    src={logoUrl}
                    alt="LYSS Technology"
                    onError={() => setLogoError(true)}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xl font-black text-indigo-700">
                    LYSS
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div className="mb-2 inline-flex rounded bg-indigo-50 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.16em] text-indigo-700">
                  Technology • Innovation • Growth
                </div>

                <h2 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
                  {SUPPLIER.legalName}
                </h2>

                <p className="mt-1 max-w-md text-[11px] leading-relaxed text-slate-500">
                  {SUPPLIER.address}
                </p>

                <p className="mt-2 text-[11px] font-semibold text-slate-700">
                  GSTIN: {SUPPLIER.gstin}
                  <span className="mx-2 text-slate-300">|</span>
                  State: {SUPPLIER.stateName} ({SUPPLIER.stateCode})
                </p>

                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500">
                  <span className="flex items-center gap-1">
                    <Phone size={11} /> {SUPPLIER.phone}
                  </span>
                  <span className="flex items-center gap-1">
                    <Mail size={11} /> {SUPPLIER.email}
                  </span>
                </div>
              </div>
            </div>

            <div className="sm:min-w-[190px] sm:text-right print:min-w-[190px] print:text-right">
              <p className="text-3xl font-black tracking-tight text-slate-900">
                INVOICE
              </p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-indigo-600">
                Tax Invoice
              </p>

              <div
                className={`mt-4 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide ${statusClass}`}
              >
                {isPaid ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}
                <span>{invoice.paymentStatus}</span>
              </div>
            </div>
          </header>

          {/* INVOICE METADATA */}
          <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
            {[
              { label: 'Invoice Number', value: invoice.invoiceNo, icon: FileText },
              { label: 'Invoice Date', value: invoiceDate, icon: CalendarDays },
              {
                label: 'Billing Period',
                value: `${periodStart} – ${periodEnd}`,
                icon: Clock3,
              },
              { label: 'Place of Supply', value: invoice.placeOfSupply, icon: MapPin },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-200 print:border-slate-300 bg-slate-50/70 p-3"
              >
                <div className="mb-2 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  <item.icon size={12} />
                  {item.label}
                </div>
                <div className="break-words text-xs font-bold text-slate-800">
                  {item.value}
                </div>
              </div>
            ))}
          </section>

          {/* CUSTOMER AND PAYMENT INFORMATION */}
          <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
            <div className="rounded-xl border border-slate-200 print:border-slate-300 p-4">
              <div className="mb-3 flex items-center gap-2">
                <Building2 size={15} className="text-indigo-600" />
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  Billed To
                </h3>
              </div>

              <h4 className="text-base font-bold text-slate-900">
                {invoice.clientName}
              </h4>

              {invoice.clientAddress && (
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {invoice.clientAddress}
                </p>
              )}

              {invoice.clientPhone && (
                <p className="mt-2 text-xs text-slate-600">
                  Phone: {invoice.clientPhone}
                </p>
              )}

              <div className="mt-3 border-t border-slate-200 print:border-slate-300 pt-3">
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Customer GSTIN
                </p>
                <p className="mt-1 font-mono text-xs font-semibold text-slate-700">
                  {invoice.clientGstin?.trim()
                    ? invoice.clientGstin.trim()
                    : 'Unregistered (B2C)'}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 print:border-slate-300 p-4">
              <div className="mb-3 flex items-center gap-2">
                <CreditCard size={15} className="text-indigo-600" />
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  Payment Information
                </h3>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Payment Mode</span>
                  <span className="font-bold text-slate-800">
                    {invoice.paymentMode}
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Payment Status</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusClass}`}
                  >
                    {invoice.paymentStatus}
                  </span>
                </div>

                {invoice.paymentRef && (
                  <div>
                    <p className="text-slate-500">Transaction Reference</p>
                    <p className="mt-1 break-all font-mono text-[10px] font-semibold text-slate-800">
                      {invoice.paymentRef}
                    </p>
                  </div>
                )}

                <div className="border-t border-slate-200 print:border-slate-300 pt-2">
                  <p className="text-slate-500">Supply Type</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {invoice.isIntraState
                      ? 'Intra-State (CGST + SGST)'
                      : 'Inter-State (IGST)'}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* SERVICE TABLE */}
          <section className="mt-7">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Subscription Details
                </h3>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Description of services and applicable GST
                </p>
              </div>

              <span className="rounded-md bg-indigo-50 px-2.5 py-1 text-[10px] font-bold text-indigo-700">
                {invoice.items.length} ITEM(S)
              </span>
            </div>

            <div className="overflow-x-auto print:overflow-visible rounded-lg border border-slate-200 print:border-slate-300">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="px-2 py-3 text-center font-semibold">#</th>
                    <th className="px-3 py-3 text-left font-semibold">
                      Description
                    </th>
                    <th className="px-2 py-3 text-center font-semibold">SAC</th>
                    <th className="px-2 py-3 text-center font-semibold">Qty</th>
                    <th className="px-2 py-3 text-right font-semibold">Rate (₹)</th>
                    <th className="px-2 py-3 text-right font-semibold">
                      Taxable (₹)
                    </th>
                    {invoice.isIntraState ? (
                      <>
                        <th className="px-2 py-3 text-right font-semibold">
                          CGST (₹)
                        </th>
                        <th className="px-2 py-3 text-right font-semibold">
                          SGST (₹)
                        </th>
                      </>
                    ) : (
                      <th className="px-2 py-3 text-right font-semibold">
                        IGST (₹)
                      </th>
                    )}
                    <th className="px-3 py-3 text-right font-semibold">
                      Total (₹)
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {invoice.items.map((item, index) => {
                    const taxable = round2(Math.max(0, item.qty * item.rate));
                    const halfTax = invoice.isIntraState
                      ? round2(taxable * (item.gstRate / 200))
                      : 0;
                    const igst = invoice.isIntraState
                      ? 0
                      : round2((taxable * item.gstRate) / 100);
                    const lineTotal = round2(taxable + halfTax * 2 + igst);

                    return (
                      <tr
                        key={item.id || `${index}-${item.sac}`}
                        className="border-b border-slate-200 print:border-slate-300 even:bg-slate-50/70"
                      >
                        <td className="px-2 py-4 text-center text-slate-400">
                          {index + 1}
                        </td>
                        <td className="px-3 py-4 font-semibold text-slate-800">
                          {item.description}
                        </td>
                        <td className="px-2 py-4 text-center font-mono text-slate-500">
                          {item.sac}
                        </td>
                        <td className="px-2 py-4 text-center text-slate-700">
                          {item.qty} {item.unitLabel}
                        </td>
                        <td className="px-2 py-4 text-right tabular-nums text-slate-700">
                          {formatINR(item.rate)}
                        </td>
                        <td className="px-2 py-4 text-right font-semibold tabular-nums text-slate-800">
                          {formatINR(taxable)}
                        </td>
                        {invoice.isIntraState ? (
                          <>
                            <td className="px-2 py-4 text-right tabular-nums text-slate-600">
                              {formatINR(halfTax)}
                            </td>
                            <td className="px-2 py-4 text-right tabular-nums text-slate-600">
                              {formatINR(halfTax)}
                            </td>
                          </>
                        ) : (
                          <td className="px-2 py-4 text-right tabular-nums text-slate-600">
                            {formatINR(igst)}
                          </td>
                        )}
                        <td className="px-3 py-4 text-right font-bold tabular-nums text-slate-900">
                          {formatINR(lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-2 text-right text-[10px] text-slate-400">
              Total Quantity: {totalQty}
            </div>
          </section>

          {/* BOTTOM SECTION */}
          <section className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-12 print:grid-cols-12">
            {/* CONDITIONAL: PAYMENT CONFIRMATION (PAID) vs BANK DETAILS (UNPAID) */}
            <div className="sm:col-span-7 print:col-span-7">
              {isPaid ? (
                <div className="h-full rounded-xl border border-emerald-200 print:border-emerald-400 bg-emerald-50/50 p-4 flex flex-col justify-between">
                  <div>
                    <div className="mb-3 flex items-center gap-2">
                      <CheckCircle2 size={16} className="text-emerald-600" />
                      <h3 className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
                        Payment Confirmation
                      </h3>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-700">
                      This invoice has been paid in full. Thank you for your payment and for continuing with Stockman.
                    </p>

                    <div className="mt-4 space-y-2 text-xs">
                      <div className="flex justify-between gap-3 border-b border-emerald-200/60 print:border-emerald-300 pb-2">
                        <span className="text-slate-500">Payment Mode</span>
                        <span className="font-semibold text-slate-800">
                          {invoice.paymentMode}
                        </span>
                      </div>
                      {invoice.paymentRef && (
                        <div className="flex justify-between gap-3 border-b border-emerald-200/60 print:border-emerald-300 pb-2">
                          <span className="text-slate-500">Reference ID</span>
                          <span className="break-all font-mono text-[11px] font-semibold text-slate-800">
                            {invoice.paymentRef}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-500">Invoice Date</span>
                        <span className="font-semibold text-slate-800">
                          {invoiceDate}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-100 print:border-emerald-300 bg-white/80 p-3 text-[10px] leading-relaxed text-slate-500">
                    <ShieldCheck
                      size={14}
                      className="mt-0.5 shrink-0 text-emerald-600"
                    />
                    Tax is not payable under Reverse Charge Mechanism (RCM).
                  </div>
                </div>
              ) : (
                <div className="h-full rounded-xl border border-slate-200 print:border-slate-300 bg-slate-50/70 p-4">
                  <div className="mb-4 flex items-center gap-2">
                    <Landmark size={16} className="text-indigo-600" />
                    <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-600">
                      Bank &amp; Settlement Details
                    </h3>
                  </div>

                  <div className="space-y-3 text-xs">
                    {[
                      ['Account Name', SUPPLIER.legalName],
                      ['Bank Name', SUPPLIER.bankName],
                      ['Account Number', SUPPLIER.accountNumber],
                      ['IFSC Code', SUPPLIER.ifsc],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="flex justify-between gap-3 border-b border-slate-200 print:border-slate-300 pb-2"
                      >
                        <span className="text-slate-500">{label}</span>
                        <span className="break-all text-right font-semibold text-slate-800">
                          {value}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 print:border-slate-300 bg-white p-3 text-[10px] leading-relaxed text-slate-500">
                    <ShieldCheck
                      size={14}
                      className="mt-0.5 shrink-0 text-emerald-600"
                    />
                    Please use the invoice number ({invoice.invoiceNo}) as the payment reference.
                  </div>
                </div>
              )}
            </div>

            {/* TOTALS */}
            <div className="sm:col-span-5 print:col-span-5 flex flex-col justify-between">
              <div className="rounded-xl border border-slate-200 print:border-slate-300 bg-white p-4">
                <h3 className="mb-4 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  Invoice Summary
                </h3>

                <div className="space-y-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Taxable Amount</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {money(invoice.taxableAmount)}
                    </span>
                  </div>

                  {invoice.isIntraState ? (
                    <>
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-500">CGST</span>
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {money(invoice.cgstAmount)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-500">SGST</span>
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {money(invoice.sgstAmount)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">IGST</span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {money(invoice.igstAmount)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="my-4 border-t border-dashed border-slate-300 print:border-slate-400" />

                <div className="rounded-lg bg-indigo-700 p-4 text-white">
                  <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-indigo-200">
                    Grand Total
                  </p>
                  <p className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums">
                    {money(invoice.grandTotal)}
                  </p>
                  <div className="mt-2 border-t border-indigo-500 pt-2 text-[10px] text-indigo-100">
                    Inclusive of applicable GST
                  </div>
                </div>
              </div>

              {/* CONDITIONAL SIGNATURE AREA VS CLEAN DECLARATION */}
              <div className="mt-4 rounded-lg border border-slate-200 print:border-slate-300 bg-slate-50/70 px-3 py-2.5 text-right">
                <p className="text-[10px] font-bold text-slate-800">
                  For {SUPPLIER.legalName}
                </p>

                {shouldDisplaySignature ? (
                  <>
                    <div className="my-1 ml-auto flex h-12 w-36 items-end justify-end">
                      {sigLoading ? (
                        <span className="text-[9px] text-slate-400 print:hidden">
                          Loading...
                        </span>
                      ) : (
                        sigObjectUrl &&
                        !sigError && (
                          <img
                            src={sigObjectUrl}
                            alt="Authorized Signatory"
                            onError={() => setSigError(true)}
                            className="max-h-full max-w-full object-contain"
                          />
                        )
                      )}
                    </div>
                    <div className="ml-auto w-36 border-t border-slate-300 print:border-slate-400 pt-1 text-[9px] font-semibold text-slate-500">
                      Authorized Signatory
                    </div>
                  </>
                ) : (
                  <p className="mt-0.5 text-[9px] text-slate-500">
                    Computer-generated invoice — no physical signature required.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* FOOTER */}
          <footer className="mt-7 border-t border-slate-200 print:border-slate-400 pt-4 text-center">
            <p className="text-[10px] font-bold text-slate-700">
              Thank you for choosing Stockman!
            </p>
            <p className="mt-1 text-[9px] text-slate-400">
              Powered by LYSS Technology Private Limited
            </p>
            <p className="mt-2 text-[9px] font-medium text-slate-400">
              Subject to Madhubani, Bihar jurisdiction.
            </p>
          </footer>
        </div>
      </article>

      {/* PRINT STYLES */}
      <style jsx global>{`
        @page {
          size: A4 portrait;
          margin: 10mm;
        }

        @media print {
          html,
          body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          * {
            scrollbar-width: none !important;
          }

          *::-webkit-scrollbar {
            display: none !important;
          }

          .invoice-paper {
            width: 100% !important;
            max-width: none !important;
            border: none !important;
            box-shadow: none !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          .invoice-paper table {
            font-size: 8px !important;
            break-inside: auto;
          }

          .invoice-paper th,
          .invoice-paper td {
            padding: 7px 5px !important;
          }

          .invoice-paper section,
          .invoice-paper header,
          .invoice-paper footer,
          .invoice-paper tr {
            break-inside: avoid;
          }
        }
      `}</style>
    </main>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Printer,
  ArrowLeft,
  Receipt,
  FileText,
  WifiOff,
  AlertCircle,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { db } from '@/lib/offlineDb';

type PrintableItem = {
  id?: number;
  name: string;
  price: number;
  gstRate: number;
  qty: number;
};

type PrintableOrder = {
  displayId: string;
  clientOrderId?: string;
  serverOrderId?: number | null;
  items: PrintableItem[];
  isGstOn: boolean;
  customerName: string;
  customerPhone?: string;
  customerGst?: string;
  paymentMethod: string;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
  createdAt: string;
  syncStatus: 'pending' | 'synced' | 'server';
};

type PrintableBusiness = {
  name: string;
  address?: string | null;
  phone?: string | null;
  gstin?: string | null;
  logoImage?: string | null;
  signatureImage?: string | null;
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeBusiness(raw: unknown): PrintableBusiness | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  return {
    name: typeof b.name === 'string' && b.name.trim() ? b.name : 'Stockman Store',
    address: typeof b.address === 'string' ? b.address : null,
    phone: typeof b.phone === 'string' ? b.phone : null,
    gstin: typeof b.gstin === 'string' ? b.gstin : null,
    logoImage: typeof b.logoImage === 'string' ? b.logoImage : null,
    signatureImage: typeof b.signatureImage === 'string' ? b.signatureImage : null,
  };
}

export default function UnifiedPrintClient() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id')?.trim() ?? '';

  const [order, setOrder] = useState<PrintableOrder | null>(null);
  const [business, setBusiness] = useState<PrintableBusiness | null>(null);
  const [layout, setLayout] = useState<'thermal' | 'a4'>('thermal');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadReceipt() {
      if (!id) {
        setError('Missing receipt ID. Open this page from Billing or Sales History.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        // 1. Check IndexedDB first (0ms offline-first lookup)
        const [localOrder, localBiz] = await Promise.all([
          db.orders
            .filter((o) => {
              const rec = o as unknown as Record<string, unknown>;
              return (
                o.clientOrderId === id ||
                String(rec.serverOrderId ?? '') === id ||
                String(rec.id ?? '') === id
              );
            })
            .first(),
          db.business.toCollection().first(),
        ]);

        if (cancelled) return;

        if (localOrder) {
          const rec = localOrder as unknown as Record<string, unknown>;
          const serverId =
            typeof rec.serverOrderId === 'number' ? rec.serverOrderId : null;
          const shortCode = localOrder.clientOrderId.slice(0, 8).toUpperCase();

          setOrder({
            displayId: serverId ? `INV-${serverId}` : `OFF-${shortCode}`,
            clientOrderId: localOrder.clientOrderId,
            serverOrderId: serverId,
            items: localOrder.items,
            isGstOn: localOrder.isGstOn,
            customerName: localOrder.customerName || 'Cash Customer',
            customerPhone: localOrder.customerPhone || '',
            customerGst: localOrder.customerGst || '',
            paymentMethod: localOrder.paymentMethod || 'Cash',
            discountPercent: localOrder.discountPercent || 0,
            discountAmount: localOrder.discountAmount || 0,
            totalAmount: localOrder.totalAmount,
            createdAt: localOrder.offlineCreatedAt,
            syncStatus: localOrder.syncStatus === 'pending' ? 'pending' : 'synced',
          });
          setBusiness(normalizeBusiness(localBiz));
          setLoading(false);
          return;
        }

        // 2. Fallback to server API when online (e.g. older orders from Dashboard)
        if (!navigator.onLine) {
          setError(
            'This receipt is not cached on this device. Reconnect to the internet to load older server invoices.'
          );
          setLoading(false);
          return;
        }

        const res = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
          cache: 'no-store',
        });

        if (!res.ok) {
          throw new Error(
            res.status === 404
              ? 'Receipt not found or you do not have permission to view it.'
              : 'Unable to load receipt from server.'
          );
        }

        const data = (await res.json()) as {
          order: PrintableOrder;
          business: PrintableBusiness | null;
        };

        if (cancelled) return;
        setOrder(data.order);
        setBusiness(data.business ?? normalizeBusiness(localBiz));
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load receipt.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadReceipt();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const totals = useMemo(() => {
    if (!order) {
      return { subtotal: 0, totalCgst: 0, totalSgst: 0, discountAmount: 0, grandTotal: 0 };
    }

    let subtotal = 0;
    let totalCgst = 0;
    let totalSgst = 0;

    for (const item of order.items) {
      const base = item.price * item.qty;
      if (order.isGstOn && item.gstRate > 0) {
        const tax = base * (item.gstRate / 100);
        totalCgst += tax / 2;
        totalSgst += tax / 2;
      }
      subtotal += base;
    }

    const gross = subtotal + totalCgst + totalSgst;
    const discountAmount =
      order.discountAmount > 0
        ? order.discountAmount
        : order.discountPercent > 0
          ? gross * (order.discountPercent / 100)
          : 0;
    const grandTotal = Math.max(0, gross - discountAmount);

    return { subtotal, totalCgst, totalSgst, discountAmount, grandTotal };
  }, [order]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-sm font-medium text-slate-500">
        Loading receipt...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 shadow p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto">
            {typeof navigator !== 'undefined' && !navigator.onLine ? (
              <WifiOff className="w-6 h-6" />
            ) : (
              <AlertCircle className="w-6 h-6" />
            )}
          </div>
          <h1 className="text-base font-extrabold text-slate-800">Receipt Unavailable</h1>
          <p className="text-xs text-slate-500 leading-relaxed">{error}</p>
          <Link
            href="/billing"
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 transition"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Billing
          </Link>
        </div>
      </div>
    );
  }

  const isThermal = layout === 'thermal';

  return (
    <div className="min-h-screen bg-slate-100 py-4 px-3 print:bg-white print:p-0">
      {/* Screen-only Action Toolbar */}
      <div className="max-w-3xl mx-auto mb-4 bg-white border border-slate-200 rounded-xl p-3 shadow-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2">
          <Link
            href="/billing"
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition"
          >
            <ArrowLeft className="w-4 h-4" /> New Bill
          </Link>

          {order.syncStatus === 'pending' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold">
              <Clock className="w-3.5 h-3.5" /> Saved Offline (Pending Sync)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Synced
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex bg-slate-100 rounded-lg p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setLayout('thermal')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md transition cursor-pointer ${
                isThermal ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" /> 80mm
            </button>
            <button
              type="button"
              onClick={() => setLayout('a4')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md transition cursor-pointer ${
                !isThermal ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> A4
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {/* Printable Receipt Sheet */}
      <div
        className={`mx-auto bg-white text-slate-900 border border-slate-200 shadow-sm print:shadow-none print:border-0 ${
          isThermal
            ? 'max-w-[80mm] p-3 text-[11px] rounded-lg print:max-w-none print:w-full print:p-1'
            : 'max-w-3xl p-6 sm:p-8 text-xs rounded-xl print:max-w-none print:p-4'
        }`}
      >
        {/* Shop Header */}
        <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
          {business?.logoImage && (
            <img
              src={business.logoImage}
              alt={business.name}
              className={`mx-auto mb-2 object-contain ${isThermal ? 'h-10' : 'h-14'}`}
            />
          )}
          <h1 className={`font-extrabold uppercase tracking-wide ${isThermal ? 'text-sm' : 'text-xl'}`}>
            {business?.name || 'Stockman Store'}
          </h1>
          {business?.address && (
            <p className="text-slate-600 mt-0.5 whitespace-pre-line">{business.address}</p>
          )}
          {business?.phone && <p className="text-slate-600">Phone: {business.phone}</p>}
          {order.isGstOn && business?.gstin && (
            <p className="font-bold text-slate-800 mt-0.5">GSTIN: {business.gstin}</p>
          )}
          <div className="mt-2 inline-block px-2 py-0.5 border border-slate-400 rounded font-extrabold uppercase tracking-wider text-[10px]">
            {order.isGstOn ? 'Tax Invoice' : 'Estimate / Receipt'}
          </div>
        </div>

        {/* Invoice & Customer Meta */}
        <div
          className={`grid gap-1.5 border-b border-dashed border-slate-300 pb-3 mb-3 ${
            isThermal ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          <div>
            <div>
              <span className="font-bold">Bill No:</span> {order.displayId}
            </div>
            <div>
              <span className="font-bold">Date:</span> {formatDateTime(order.createdAt)}
            </div>
            <div>
              <span className="font-bold">Payment:</span> {order.paymentMethod}
            </div>
          </div>

          <div className={isThermal ? '' : 'text-right'}>
            <div>
              <span className="font-bold">Customer:</span> {order.customerName}
            </div>
            {order.customerPhone && (
              <div>
                <span className="font-bold">Mobile:</span> {order.customerPhone}
              </div>
            )}
            {order.customerGst && (
              <div>
                <span className="font-bold">Cust GSTIN:</span> {order.customerGst}
              </div>
            )}
          </div>
        </div>

        {/* Items Table */}
        <table className="w-full text-left border-collapse mb-3">
          <thead>
            <tr className="border-b border-slate-300 text-slate-600">
              <th className="py-1 pr-1">Item</th>
              <th className="py-1 px-1 text-center">Qty</th>
              <th className="py-1 px-1 text-right">Rate</th>
              <th className="py-1 pl-1 text-right">Amt</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dotted divide-slate-200">
            {order.items.map((item, idx) => {
              const base = item.price * item.qty;
              const tax = order.isGstOn && item.gstRate > 0 ? base * (item.gstRate / 100) : 0;
              return (
                <tr key={`${item.id ?? item.name}-${idx}`}>
                  <td className="py-1.5 pr-1">
                    <div className="font-bold text-slate-800">{item.name}</div>
                    {order.isGstOn && item.gstRate > 0 && (
                      <div className="text-[10px] text-slate-500">GST {item.gstRate}%</div>
                    )}
                  </td>
                  <td className="py-1.5 px-1 text-center font-medium">{item.qty}</td>
                  <td className="py-1.5 px-1 text-right whitespace-nowrap">
                    ₹{item.price.toFixed(2)}
                  </td>
                  <td className="py-1.5 pl-1 text-right font-bold whitespace-nowrap">
                    ₹{(base + tax).toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Totals */}
        <div className="border-t border-dashed border-slate-300 pt-2 space-y-1">
          <div className="flex justify-between">
            <span>Taxable Amount</span>
            <span>₹{totals.subtotal.toFixed(2)}</span>
          </div>

          {order.isGstOn && totals.totalCgst + totals.totalSgst > 0 && (
            <>
              <div className="flex justify-between text-slate-600">
                <span>CGST</span>
                <span>+ ₹{totals.totalCgst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>SGST</span>
                <span>+ ₹{totals.totalSgst.toFixed(2)}</span>
              </div>
            </>
          )}

          {totals.discountAmount > 0 && (
            <div className="flex justify-between text-slate-700 font-medium">
              <span>Discount ({order.discountPercent}%)</span>
              <span>- ₹{totals.discountAmount.toFixed(2)}</span>
            </div>
          )}

          <div
            className={`flex justify-between items-center border-t border-slate-800 pt-2 mt-1 font-extrabold ${
              isThermal ? 'text-sm' : 'text-base'
            }`}
          >
            <span>GRAND TOTAL</span>
            <span>₹{totals.grandTotal.toFixed(2)}</span>
          </div>
        </div>

        {/* Signature & Footer */}
        <div className="mt-5 pt-3 border-t border-dashed border-slate-300 flex items-end justify-between gap-4">
          <p className="text-[10px] text-slate-500">Thank you for shopping with us!</p>

          {business?.signatureImage && (
            <div className="text-right shrink-0">
              <img
                src={business.signatureImage}
                alt="Authorized Signature"
                className="h-9 ml-auto object-contain"
              />
              <div className="text-[9px] font-bold text-slate-500 border-t border-slate-300 pt-0.5 mt-0.5">
                Authorized Signatory
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
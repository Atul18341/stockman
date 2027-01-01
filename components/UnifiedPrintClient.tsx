'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toBlob } from 'html-to-image';
import {
  Printer,
  ArrowLeft,
  Receipt,
  FileText,
  WifiOff,
  AlertCircle,
  Clock,
  CheckCircle2,
  RefreshCw,
  MessageCircle,
  Share2,
} from 'lucide-react';
import { db } from '@/lib/offlineDb';
import { generateUpiQrDataUrl } from '@/lib/upiQR';
import { buildEscPosReceiptBytes, sendRawBTBase64 } from '@/lib/rawBT';
import { PrinterModeGuard } from './PrinterModeGuard';

const PRINT_LAYOUT_STORAGE_KEY = 'stockman_print_layout';

type PrintLayout = '58mm' | '80mm' | 'a4';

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
  upiId?: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  ifscCode?: string | null;
  terms?: string | null;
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

function readOptionalString(record: Record<string, unknown>, key: string): string | null {
  const val = record[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function normalizeBusiness(raw: unknown): PrintableBusiness | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  return {
    name: readOptionalString(b, 'name') ?? 'Stockman Store',
    address: readOptionalString(b, 'address'),
    phone: readOptionalString(b, 'phone'),
    gstin: readOptionalString(b, 'gstin'),
    logoImage: readOptionalString(b, 'logoImage'),
    signatureImage: readOptionalString(b, 'signatureImage'),
    upiId: readOptionalString(b, 'upiId'),
    bankName: readOptionalString(b, 'bankName'),
    accountNumber: readOptionalString(b, 'accountNumber'),
    ifscCode: readOptionalString(b, 'ifscCode'),
    terms: readOptionalString(b, 'terms'),
  };
}

function formatIndianPhone(phone?: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return null;
}

export default function UnifiedPrintClient() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id')?.trim() ?? '';

  const receiptRef = useRef<HTMLDivElement>(null);

  const [order, setOrder] = useState<PrintableOrder | null>(null);
  const [business, setBusiness] = useState<PrintableBusiness | null>(null);
  const [layout, setLayout] = useState<PrintLayout>('80mm');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOfflineError, setIsOfflineError] = useState(false);

  const [printingDirect, setPrintingDirect] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [creditQrUrl, setCreditQrUrl] = useState<string | null>(null);

  // Hydrate preferred paper format (58mm / 80mm / A4) after mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PRINT_LAYOUT_STORAGE_KEY);
      if (saved === '58mm' || saved === '80mm' || saved === 'a4') {
        setLayout(saved);
      } else if (saved === 'thermal') {
        setLayout('80mm');
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const changeLayout = (next: PrintLayout) => {
    setLayout(next);
    try {
      localStorage.setItem(PRINT_LAYOUT_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  };

  const loadReceipt = useCallback(async () => {
    if (!id) {
      setError('Missing receipt ID. Open this page from Billing or Sales History.');
      setIsOfflineError(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setIsOfflineError(false);

    const normalizedNumeric = id.replace(/^INV-/i, '');

    try {
      // 1. IndexedDB-First Lookup (0ms offline-ready)
      const [localOrder, localBiz] = await Promise.all([
        db.orders
          .filter((o) => {
            const rec = o as unknown as Record<string, unknown>;
            const serverId = rec.serverOrderId !== undefined ? String(rec.serverOrderId) : '';
            const rowId = rec.id !== undefined ? String(rec.id) : '';
            return (
              o.clientOrderId === id ||
              (serverId !== '' && (serverId === id || serverId === normalizedNumeric)) ||
              (rowId !== '' && rowId === id)
            );
          })
          .first(),
        db.business.toCollection().first(),
      ]);

      if (localOrder) {
        const rec = localOrder as unknown as Record<string, unknown>;
        const serverId = typeof rec.serverOrderId === 'number' ? rec.serverOrderId : null;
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

      // 2. Server Fallback when online (older bills or cross-device reprints)
      if (!navigator.onLine) {
        setIsOfflineError(true);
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
          res.status === 401
            ? 'Your session expired. Please sign in again to view server invoices.'
            : res.status === 404
              ? 'Receipt not found or you do not have permission to view it.'
              : 'Unable to load receipt from server.'
        );
      }

      const data = (await res.json()) as {
        order: PrintableOrder;
        business: PrintableBusiness | null;
      };

      setOrder(data.order);
      setBusiness(normalizeBusiness(data.business) ?? normalizeBusiness(localBiz));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load receipt.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadReceipt();
  }, [loadReceipt]);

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

  const isCreditBill = order?.paymentMethod?.trim().toLowerCase() === 'credit';

  // Generate dynamic UPI QR only for Credit bills with a configured UPI ID
  useEffect(() => {
    const upiId = business?.upiId?.trim() ?? '';
    if (!order || !isCreditBill || !upiId || totals.grandTotal <= 0) {
      setCreditQrUrl(null);
      return;
    }

    let cancelled = false;
    generateUpiQrDataUrl({
      upiId,
      payeeName: business?.name || 'Stockman Store',
      amount: totals.grandTotal,
      note: `Credit Bill ${order.displayId}`,
    })
      .then((url) => {
        if (!cancelled) setCreditQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setCreditQrUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [order, isCreditBill, business?.upiId, business?.name, totals.grandTotal]);

  // Direct thermal print via RawBT (Android) or WinBT (Windows port 8080)
  const handleDirectPrint = async () => {
    if (!order) return;
    setPrintingDirect(true);
    setShareNotice(null);

    try {
      const paperWidth = layout === '80mm' ? 80 : 58;
      const bytes = buildEscPosReceiptBytes(
        {
          businessName: business?.name || 'Stockman Store',
          businessAddress: business?.address || undefined,
          businessPhone: business?.phone || undefined,
          gstin: order.isGstOn ? business?.gstin || undefined : undefined,
          invoiceNo: order.displayId,
          dateStr: formatDateTime(order.createdAt),
          customerName: order.customerName || undefined,
          items: order.items.map((item) => ({
            name: item.name,
            qty: item.qty,
            price: item.price,
            gstRate: order.isGstOn ? item.gstRate : 0,
          })),
          subtotal: totals.subtotal,
          taxTotal: order.isGstOn ? totals.totalCgst + totals.totalSgst : 0,
          discount: totals.discountAmount,
          grandTotal: totals.grandTotal,
          paymentMode: order.paymentMethod,
          footerNote: business?.terms || 'Thank you for shopping with us!',
        },
        { paperWidth }
      );

      await sendRawBTBase64(bytes);
    } catch (err) {
      setShareNotice(
        err instanceof Error
          ? `Direct Print failed: ${err.message}. Check that RawBT / WinBT is running.`
          : 'Direct Print failed. Check that RawBT / WinBT is running.'
      );
    } finally {
      setPrintingDirect(false);
    }
  };

  // 1-click WhatsApp Text Receipt (works with unsaved numbers & offline bills)
  const handleWhatsAppText = () => {
    if (!order) return;

    const shopName = business?.name || 'Stockman Store';
    const lines: string[] = [
      `*${shopName}*`,
      order.isGstOn && business?.gstin ? `GSTIN: ${business.gstin}` : '',
      `Bill No: ${order.displayId}`,
      `Date: ${formatDateTime(order.createdAt)}`,
      `Customer: ${order.customerName}`,
      '--------------------',
      ...order.items.map((item) => {
        const base = item.price * item.qty;
        const tax = order.isGstOn && item.gstRate > 0 ? base * (item.gstRate / 100) : 0;
        const gstTag = order.isGstOn && item.gstRate > 0 ? ` (+${item.gstRate}% GST)` : '';
        return `• ${item.name} (${item.qty} × ₹${item.price.toFixed(2)}${gstTag}) = ₹${(base + tax).toFixed(2)}`;
      }),
      '--------------------',
      `${order.isGstOn ? 'Taxable' : 'Subtotal'}: ₹${totals.subtotal.toFixed(2)}`,
      order.isGstOn && totals.totalCgst + totals.totalSgst > 0
        ? `GST (CGST+SGST): ₹${(totals.totalCgst + totals.totalSgst).toFixed(2)}`
        : '',
      totals.discountAmount > 0
        ? `Discount (${order.discountPercent}%): -₹${totals.discountAmount.toFixed(2)}`
        : '',
      `*Grand Total: ₹${totals.grandTotal.toFixed(2)}*`,
      `Payment: ${order.paymentMethod}`,
      business?.upiId ? `UPI: ${business.upiId}` : '',
      'Thank you for shopping with us!',
    ].filter(Boolean);

    const text = encodeURIComponent(lines.join('\n'));
    const waPhone = formatIndianPhone(order.customerPhone);
    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${text}`
      : `https://wa.me/?text=${text}`;

    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Share Receipt PNG (Mobile OS Share Sheet -> Desktop Clipboard + WhatsApp Web -> Download)
  const handleShareImage = async () => {
    if (!receiptRef.current || !order) return;
    setSharingImage(true);
    setShareNotice(null);

    try {
      const blob = await toBlob(receiptRef.current, {
        backgroundColor: '#ffffff',
        pixelRatio: 2,
      });

      if (!blob) {
        throw new Error('Could not generate receipt image.');
      }

      const fileName = `receipt-${order.displayId}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      // 1. Mobile: Native OS Share Sheet (WhatsApp, Bluetooth, Gmail, etc.)
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `Bill ${order.displayId}`,
            text: `${business?.name || 'Stockman Store'} — Bill ${order.displayId}`,
          });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        }
      }

      // 2. Desktop Fallback: Copy PNG to clipboard & open customer's WhatsApp chat
      if (typeof navigator.clipboard?.write === 'function' && typeof ClipboardItem !== 'undefined') {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          const waPhone = formatIndianPhone(order.customerPhone);
          const waUrl = waPhone ? `https://wa.me/${waPhone}` : 'https://web.whatsapp.com';
          window.open(waUrl, '_blank', 'noopener,noreferrer');
          setShareNotice('Receipt image copied! Press Ctrl+V in WhatsApp to paste and send.');
          return;
        } catch {
          // Fall through to PNG download
        }
      }

      // 3. Last-resort fallback: Download PNG file
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      setShareNotice(`Saved ${fileName} to your device.`);
    } catch {
      setShareNotice('Unable to generate receipt image. Try WhatsApp Text or Print instead.');
    } finally {
      setSharingImage(false);
    }
  };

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
            {isOfflineError ? (
              <WifiOff className="w-6 h-6" />
            ) : (
              <AlertCircle className="w-6 h-6" />
            )}
          </div>
          <h1 className="text-base font-extrabold text-slate-800">Receipt Unavailable</h1>
          <p className="text-xs text-slate-500 leading-relaxed">{error}</p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void loadReceipt()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
            <Link
              href="/billing"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Billing
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const is58 = layout === '58mm';
  const isThermal = layout === '58mm' || layout === '80mm';
  const hasBankDetails = Boolean(
    business?.upiId || business?.bankName || business?.accountNumber || business?.ifscCode
  );

  const sheetWidthClass = is58
    ? 'max-w-[58mm] p-2 text-[10px] leading-tight rounded-lg print:max-w-none print:w-full print:p-0.5'
    : layout === '80mm'
      ? 'max-w-[80mm] p-3 text-[11px] rounded-lg print:max-w-none print:w-full print:p-1'
      : 'max-w-3xl p-6 sm:p-8 text-xs rounded-xl print:max-w-none print:p-2';

  return (
    <div className="min-h-screen bg-slate-100 py-4 px-3 print:min-h-0 print:bg-white print:p-0">
      <style>{`
        @media print {
          @page {
            size: ${is58 ? '58mm auto' : layout === '80mm' ? '80mm auto' : 'A4'};
            margin: ${isThermal ? '1mm' : '10mm'};
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>

      {/* Screen-only Action Toolbar */}
      <div className="max-w-3xl mx-auto mb-3 bg-white border border-slate-200 rounded-xl p-3 shadow-xs space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              href="/billing"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition"
            >
              <ArrowLeft className="w-4 h-4" /> New Bill
            </Link>

            {order.syncStatus === 'pending' ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold">
                <Clock className="w-3.5 h-3.5" /> Saved Offline
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" /> Synced
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 58mm / 80mm / A4 Selector */}
            <div className="inline-flex bg-slate-100 rounded-lg p-0.5 text-xs font-bold">
              {(
                [
                  { key: '58mm', label: '58mm', icon: Receipt },
                  { key: '80mm', label: '80mm', icon: Receipt },
                  { key: 'a4', label: 'A4', icon: FileText },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => changeLayout(opt.key)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md transition cursor-pointer ${
                      layout === opt.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {opt.label}
                  </button>
                );
              })}
            </div>

            {/* WhatsApp Text */}
            <button
              type="button"
              onClick={handleWhatsAppText}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
              title="Send itemized text bill on WhatsApp"
            >
              <MessageCircle className="w-4 h-4" /> WhatsApp
            </button>

            {/* Share Receipt Image */}
            <button
              type="button"
              onClick={() => void handleShareImage()}
              disabled={sharingImage}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
              title="Share receipt PNG image"
            >
              <Share2 className="w-4 h-4" /> {sharingImage ? 'Preparing...' : 'Share Image'}
            </button>

            {/* Direct Print (Thermal 58mm / 80mm) or Browser Print (A4) */}
            {isThermal ? (
              <button
                type="button"
                onClick={() => void handleDirectPrint()}
                disabled={printingDirect}
                title="Direct thermal print via RawBT (Android) or WinBT (Windows)"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-4 h-4" /> {printingDirect ? 'Printing...' : 'Direct Print'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print
              </button>
            )}
          </div>
        </div>

        {/* Printer Mode Status Badge & Mismatch Banner (Thermal only) */}
        {isThermal && <PrinterModeGuard expectedMode="receipt" />}
      </div>

      {/* Share / Print Notice Banner */}
      {shareNotice && (
        <div className="max-w-3xl mx-auto mb-3 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2 print:hidden">
          <span>{shareNotice}</span>
          <button
            type="button"
            onClick={() => setShareNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Printable Receipt Sheet */}
      <div
        ref={receiptRef}
        className={`mx-auto bg-white text-slate-900 border border-slate-200 shadow-sm print:shadow-none print:border-0 ${sheetWidthClass}`}
      >
        {/* Shop Header */}
        <div className="text-center border-b border-dashed border-slate-300 pb-2.5 mb-2.5">
          {business?.logoImage && (
            <img
              src={business.logoImage}
              alt={business.name}
              crossOrigin="anonymous"
              className={`mx-auto mb-1.5 object-contain ${
                is58 ? 'h-8' : layout === '80mm' ? 'h-10' : 'h-14'
              }`}
            />
          )}
          <h1
            className={`font-extrabold uppercase tracking-wide ${
              is58 ? 'text-xs' : layout === '80mm' ? 'text-sm' : 'text-xl'
            }`}
          >
            {business?.name || 'Stockman Store'}
          </h1>
          {business?.address && (
            <p className="text-slate-600 mt-0.5 whitespace-pre-line">{business.address}</p>
          )}
          {business?.phone && <p className="text-slate-600">Ph: {business.phone}</p>}
          {order.isGstOn && business?.gstin && (
            <p className="font-bold text-slate-800 mt-0.5">GSTIN: {business.gstin}</p>
          )}
          <div className="mt-1.5 inline-block px-2 py-0.5 border border-slate-400 rounded font-extrabold uppercase tracking-wider text-[9px]">
            {order.isGstOn ? 'Tax Invoice' : 'Estimate / Receipt'}
          </div>
        </div>

        {/* Invoice & Customer Metadata */}
        <div
          className={`grid gap-1 border-b border-dashed border-slate-300 pb-2.5 mb-2.5 ${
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

        {/* Line Items: Stacked 2-line layout on 58mm, classic table on 80mm & A4 */}
        {is58 ? (
          <div className="mb-2.5">
            <div className="flex justify-between font-bold text-slate-600 border-b border-slate-300 pb-1 mb-1">
              <span>Item / Qty × Rate</span>
              <span>Amt</span>
            </div>
            <div className="divide-y divide-dotted divide-slate-200">
              {order.items.map((item, idx) => {
                const base = item.price * item.qty;
                const tax = order.isGstOn && item.gstRate > 0 ? base * (item.gstRate / 100) : 0;
                return (
                  <div key={`${item.id ?? item.name}-${idx}`} className="py-1">
                    <div className="font-bold text-slate-800 break-words">{item.name}</div>
                    <div className="flex justify-between items-center text-slate-600">
                      <span>
                        {item.qty} × ₹{item.price.toFixed(2)}
                        {order.isGstOn && item.gstRate > 0 ? ` (${item.gstRate}%)` : ''}
                      </span>
                      <span className="font-bold text-slate-900 whitespace-nowrap">
                        ₹{(base + tax).toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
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
        )}

        {/* Totals */}
        <div className="border-t border-dashed border-slate-300 pt-2 space-y-1">
          <div className="flex justify-between">
            <span>{order.isGstOn ? 'Taxable Amount' : 'Subtotal'}</span>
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
            className={`flex justify-between items-center border-t border-slate-800 pt-1.5 mt-1 font-extrabold ${
              is58 ? 'text-xs' : layout === '80mm' ? 'text-sm' : 'text-base'
            }`}
          >
            <span>GRAND TOTAL</span>
            <span>₹{totals.grandTotal.toFixed(2)}</span>
          </div>
        </div>

        {/* UPI / Bank Details */}
        {hasBankDetails && (
          <div className="mt-2.5 pt-2 border-t border-dashed border-slate-300 text-[10px] text-slate-600 space-y-0.5">
            {business?.upiId && (
              <div className="break-all">
                <span className="font-bold text-slate-800">UPI ID:</span> {business.upiId}
              </div>
            )}
            {!isThermal && business?.bankName && (
              <div>
                <span className="font-bold text-slate-800">Bank:</span> {business.bankName}
                {business.accountNumber ? ` · A/C: ${business.accountNumber}` : ''}
                {business.ifscCode ? ` · IFSC: ${business.ifscCode}` : ''}
              </div>
            )}
          </div>
        )}

        {/* Dynamic UPI Payment QR — Credit Bills Only */}
        {isCreditBill && creditQrUrl && (
          <div className="mt-3 pt-2.5 border-t border-dashed border-slate-300 text-center">
            <div className="font-extrabold uppercase tracking-wide text-[10px] text-slate-800">
              Scan &amp; Pay Due Amount
            </div>
            <img
              src={creditQrUrl}
              alt={`UPI QR for ₹${totals.grandTotal.toFixed(2)}`}
              className={`mx-auto my-1.5 object-contain border border-slate-200 rounded p-1 bg-white ${
                is58 ? 'w-24 h-24' : 'w-28 h-28'
              }`}
            />
            <div className="text-[10px] font-bold text-slate-800">
              Due: ₹{totals.grandTotal.toFixed(2)}
            </div>
            {business?.upiId && (
              <div className="text-[9px] font-mono text-slate-500 break-all">
                {business.upiId}
              </div>
            )}
          </div>
        )}

        {/* Terms & Authorized Signature */}
        <div
          className={`mt-3 pt-2.5 border-t border-dashed border-slate-300 flex gap-3 ${
            is58 ? 'flex-col items-center text-center' : 'items-end justify-between'
          }`}
        >
          <div className="text-[10px] text-slate-500 space-y-0.5">
            {business?.terms && <p>{business.terms}</p>}
            <p className="font-medium text-slate-600">Thank you for shopping with us!</p>
          </div>

          {business?.signatureImage && (
            <div className={is58 ? 'text-center' : 'text-right shrink-0'}>
              <img
                src={business.signatureImage}
                alt="Authorized Signature"
                crossOrigin="anonymous"
                className={`object-contain mix-blend-multiply ${
                  is58 ? 'h-7 mx-auto' : 'h-9 ml-auto'
                }`}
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

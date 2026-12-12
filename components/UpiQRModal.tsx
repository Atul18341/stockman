'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { QrCode, X, CheckCircle2, AlertCircle } from 'lucide-react';
import { generateUpiQrDataUrl } from '@/lib/upiQR';

type UpiQrModalProps = {
  open: boolean;
  onClose: () => void;
  upiId?: string | null;
  businessName?: string | null;
  amount: number;
  onConfirmAndPrint: () => void;
  saving?: boolean;
};

export default function UpiQrModal({
  open,
  onClose,
  upiId,
  businessName,
  amount,
  onConfirmAndPrint,
  saving = false,
}: UpiQrModalProps) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cleanUpi = upiId?.trim() ?? '';

  useEffect(() => {
    if (!open || !cleanUpi || amount <= 0) {
      setQrUrl(null);
      return;
    }

    let cancelled = false;
    setError(null);

    generateUpiQrDataUrl({
      upiId: cleanUpi,
      payeeName: businessName || 'Stockman Store',
      amount,
      note: 'POS Bill Payment',
    })
      .then((url) => {
        if (!cancelled) setQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError('Failed to generate UPI QR code.');
      });

    return () => {
      cancelled = true;
    };
  }, [open, cleanUpi, businessName, amount]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
          <span className="font-bold text-sm flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-400" /> Scan &amp; Pay via UPI
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
            aria-label="Close UPI QR"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 text-center space-y-4">
          {!cleanUpi ? (
            <div className="py-4 space-y-3">
              <AlertCircle className="w-9 h-9 text-amber-500 mx-auto" />
              <p className="text-xs text-slate-600 leading-relaxed">
                No UPI ID is configured yet. Add your shop&apos;s UPI ID in{' '}
                <span className="font-bold text-slate-800">Settings &amp; Profile</span> to
                generate payment QR codes.
              </p>
              <Link
                href="/settings"
                className="inline-block px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 transition"
              >
                Open Settings
              </Link>
            </div>
          ) : error ? (
            <p className="text-xs text-red-600 font-bold py-6">{error}</p>
          ) : (
            <>
              <div>
                <div className="text-xs font-bold text-slate-500 uppercase">Amount to Pay</div>
                <div className="text-3xl font-extrabold text-emerald-600">
                  ₹{amount.toFixed(2)}
                </div>
                <div className="text-xs font-bold text-slate-700 mt-0.5">
                  {businessName || 'Stockman Store'}
                </div>
              </div>

              <div className="inline-flex items-center justify-center p-3 bg-white border-2 border-slate-200 rounded-xl shadow-xs">
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt={`UPI QR for ₹${amount.toFixed(2)}`}
                    className="w-56 h-56 object-contain"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400">
                    Generating QR...
                  </div>
                )}
              </div>

              <div className="text-[11px] font-mono bg-slate-100 text-slate-700 px-3 py-1.5 rounded-lg inline-block">
                {cleanUpi}
              </div>

              <p className="text-[11px] text-slate-500">
                Works with PhonePe, Google Pay, Paytm &amp; BHIM
              </p>

              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  onClose();
                  onConfirmAndPrint();
                }}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving ? 'SAVING...' : 'PAYMENT RECEIVED — PRINT BILL'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
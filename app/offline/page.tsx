import Link from 'next/link';
import { WifiOff, ArrowLeft } from 'lucide-react';

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
          <WifiOff className="w-6 h-6" />
        </div>
        <h1 className="text-base font-extrabold text-slate-900">You&apos;re Offline</h1>
        <p className="text-xs text-slate-500 leading-relaxed">
          This page isn&apos;t cached on this device yet. You can continue billing and printing
          receipts offline—everything will sync automatically when the connection returns.
        </p>
        <Link
          href="/billing"
          className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition"
        >
          <ArrowLeft className="w-4 h-4" /> Go to Offline Billing
        </Link>
      </div>
    </div>
  );
}
'use client';

import { Printer } from 'lucide-react';

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="bg-emerald-600 text-white px-6 py-2 rounded shadow hover:bg-emerald-700 font-bold flex items-center gap-2"
    >
      <Printer className="w-4 h-4" /> Print Invoice
    </button>
  );
}
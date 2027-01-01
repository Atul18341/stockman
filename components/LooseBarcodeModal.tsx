'use client';

import { useEffect, useState } from 'react';
import { Printer, RefreshCw, X, Check } from 'lucide-react';
import { generateLooseItemBarcode, formatLooseUnitPrice } from '@/lib/barcode';
import { buildEscPosLabelBytes, sendRawBTBase64 } from '@/lib/rawBT';
import BarcodeSvg from './BarcodeSvg';
import { PrinterModeGuard } from './PrinterModeGuard';

export type LooseProduct = {
  id: number;
  businessId: number;
  name: string;
  unit: string; // e.g. 'kg', '500g', 'L', 'pcs'
  sellingPrice: number;
  barcode?: string | null;
};

type LooseBarcodeModalProps = {
  product: LooseProduct;
  businessName?: string;
  businessPlace?: string;
  isOpen: boolean;
  onClose: () => void;
  onSaveBarcode: (productId: number, barcode: string) => Promise<void>;
};

export default function LooseBarcodeModal({
  product,
  businessName,
  businessPlace,
  isOpen,
  onClose,
  onSaveBarcode,
}: LooseBarcodeModalProps) {
  const [barcode, setBarcode] = useState(
    product.barcode?.trim() || generateLooseItemBarcode(product.businessId, product.id)
  );
  const [copies, setCopies] = useState(12);
  const [paperMode, setPaperMode] = useState<'a4' | 'thermal'>('a4');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setBarcode(
        product.barcode?.trim() || generateLooseItemBarcode(product.businessId, product.id)
      );
      setSaved(false);
    }
  }, [isOpen, product]);

  if (!isOpen) return null;

  const headerText = [businessName, businessPlace]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(', ');

  const handleRegenerate = () => {
    setBarcode(generateLooseItemBarcode(product.businessId));
    setSaved(false);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveBarcode(product.id, barcode);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  const handleDirectPrint = () => {
    if (!barcode.trim()) return;
    // Defaults to paperWidth: 58 and isContinuousRoll: false (\x0C gap feed)
    const bytes = buildEscPosLabelBytes([
      {
        businessName: businessName?.trim() || undefined,
        businessPlace: businessPlace?.trim() || undefined,
        name: product.name,
        priceLabel: formatLooseUnitPrice(product.sellingPrice, product.unit),
        barcode: barcode.trim(),
        copies: Math.max(1, Math.min(copies, 120)),
      },
    ]);
    sendRawBTBase64(bytes);
  };

  const labels = Array.from({ length: Math.max(1, Math.min(copies, 120)) });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:static print:bg-white print:p-0">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden print:max-w-none print:rounded-none print:border-0 print:shadow-none">
        {/* Header (Hidden in Print) */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 print:hidden">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Barcode Labels — {product.name}
            </h2>
            <p className="text-xs text-slate-500">
              Generate &amp; save internal in-store barcode for this loose item
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls (Hidden in Print) */}
        <div className="p-5 space-y-4 border-b border-slate-200 bg-slate-50/70 print:hidden">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Internal Barcode (EAN-13)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => {
                    setBarcode(e.target.value.trim());
                    setSaved(false);
                  }}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleRegenerate}
                  title="Generate new barcode"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> New
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                No. of Labels
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={copies}
                onChange={(e) => setCopies(Number(e.target.value) || 1)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPaperMode('a4')}
                className={`rounded-md px-3 py-1.5 cursor-pointer ${
                  paperMode === 'a4'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                A4 Sheet (3-Col)
              </button>
              <button
                type="button"
                onClick={() => setPaperMode('thermal')}
                className={`rounded-md px-3 py-1.5 cursor-pointer ${
                  paperMode === 'thermal'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Thermal (50×25mm)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !barcode}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : saved ? 'Saved to Product' : 'Save Barcode'}
              </button>
              <button
                type="button"
                onClick={handleDirectPrint}
                disabled={!barcode}
                title="Direct thermal print via RawBT (Android) or WinBT (Windows)"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Direct Print
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print Labels
              </button>
            </div>
          </div>

          {/* Printer Mode Status Badge & Mismatch Banner */}
          <PrinterModeGuard expectedMode="label" />
        </div>

        {/* Live Preview (Screen) */}
        <div className="p-5 flex justify-center bg-white print:hidden">
          <div className="w-56 rounded-lg border border-dashed border-slate-400 p-3 text-center">
            {headerText && (
              <p className="truncate text-[9px] font-bold uppercase tracking-wide text-slate-500 mb-0.5">
                {headerText}
              </p>
            )}
            <p className="truncate text-xs font-bold text-slate-900">
              {product.name}
            </p>
            <p className="text-[11px] font-semibold text-slate-600 mb-1">
              {formatLooseUnitPrice(product.sellingPrice, product.unit)}
            </p>
            <BarcodeSvg value={barcode} />
          </div>
        </div>

        {/* Printable Label Grid */}
        <div
          className={`hidden print:grid ${
            paperMode === 'thermal' ? 'grid-cols-1 gap-0' : 'grid-cols-3 gap-2 p-2'
          }`}
        >
          {labels.map((_, idx) => (
            <div
              key={idx}
              className={`border border-slate-300 bg-white text-center flex flex-col justify-center break-inside-avoid ${
                paperMode === 'thermal'
                  ? 'w-[50mm] h-[25mm] p-1 border-none'
                  : 'p-2 rounded'
              }`}
            >
              {headerText && (
                <p className="truncate text-[7px] font-bold uppercase tracking-wide text-slate-600 leading-none mb-0.5">
                  {headerText}
                </p>
              )}
              <p className="truncate text-[10px] font-bold text-slate-900 leading-tight">
                {product.name}
              </p>
              <p className="text-[9px] font-semibold text-slate-700 leading-tight mb-0.5">
                {formatLooseUnitPrice(product.sellingPrice, product.unit)}
              </p>
              <BarcodeSvg value={barcode} width={1.5} height={30} fontSize={10} />
            </div>
          ))}
        </div>
      </div>

      <style jsx global>{`
        @media print {
          @page {
            size: ${paperMode === 'thermal' ? '50mm 25mm' : 'A4 portrait'};
            margin: ${paperMode === 'thermal' ? '0mm' : '6mm'};
          }
          body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>
    </div>
  );
}
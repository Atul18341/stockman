'use client';

import { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { formatLooseUnitPrice } from '@/lib/barcode';
import { buildEscPosLabelBytes, sendRawBTBase64 } from '@/lib/rawBT';
import type { LooseProduct } from './LooseBarcodeModal';
import BarcodeSvg from './BarcodeSvg';
import { PrinterModeGuard } from './PrinterModeGuard';

export type BulkBarcodeItem = LooseProduct & {
  copies: number;
};

type BulkBarcodeSheetProps = {
  items: BulkBarcodeItem[];
  businessName?: string;
  businessPlace?: string;
  isOpen: boolean;
  onClose: () => void;
};

export default function BulkBarcodeSheet({
  items,
  businessName,
  businessPlace,
  isOpen,
  onClose,
}: BulkBarcodeSheetProps) {
  const [paperMode, setPaperMode] = useState<'a4-24' | 'a4-30' | 'thermal'>('a4-24');

  if (!isOpen) return null;

  const headerText = [businessName, businessPlace]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(', ');

  // Flatten all products × their requested copies into one printable label list
  const expandedLabels = items.flatMap((item) => {
    const code = item.barcode?.trim();
    if (!code || item.copies <= 0) return [];
    return Array.from({ length: Math.min(item.copies, 200) }, (_, idx) => ({
      key: `${item.id}-${idx}`,
      name: item.name,
      priceLabel: formatLooseUnitPrice(item.sellingPrice, item.unit),
      barcode: code,
    }));
  });

  const handleDirectPrint = () => {
    const payload = items
      .filter((item) => item.barcode?.trim() && item.copies > 0)
      .map((item) => ({
        businessName: businessName?.trim() || undefined,
        businessPlace: businessPlace?.trim() || undefined,
        name: item.name,
        priceLabel: formatLooseUnitPrice(item.sellingPrice, item.unit),
        barcode: item.barcode!.trim(),
        copies: item.copies,
      }));

    if (payload.length === 0) return;
    // Defaults to paperWidth: 58 and isContinuousRoll: false (\x0C gap feed)
    const bytes = buildEscPosLabelBytes(payload);
    sendRawBTBase64(bytes);
  };

  const gridColsClass =
    paperMode === 'thermal' ? 'grid-cols-1 gap-0' : 'grid-cols-3 gap-2 p-2';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:static print:bg-white print:p-0">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden print:max-w-none print:max-h-none print:rounded-none print:border-0 print:shadow-none">
        {/* Header (Hidden in Print) */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 print:hidden">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Bulk Barcode Print Sheet
            </h2>
            <p className="text-xs text-slate-500">
              {items.length} product(s) • {expandedLabels.length} total sticker(s)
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
        <div className="space-y-3 border-b border-slate-200 bg-slate-50 px-5 py-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPaperMode('a4-24')}
                className={`rounded-md px-3 py-1.5 cursor-pointer ${
                  paperMode === 'a4-24'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                A4 (3×8 = 24 labels)
              </button>
              <button
                type="button"
                onClick={() => setPaperMode('a4-30')}
                className={`rounded-md px-3 py-1.5 cursor-pointer ${
                  paperMode === 'a4-30'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                A4 (3×10 = 30 labels)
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
                Thermal Roll (50×25mm)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={expandedLabels.length === 0}
                onClick={handleDirectPrint}
                title="Direct thermal print via RawBT (Android) or WinBT (Windows)"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Direct Print
              </button>
              <button
                type="button"
                disabled={expandedLabels.length === 0}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print All {expandedLabels.length} Labels
              </button>
            </div>
          </div>

          {/* Printer Mode Status Badge & Mismatch Banner */}
          <PrinterModeGuard expectedMode="label" />
        </div>

        {/* Preview (Screen) & Full Sheet (Print) */}
        <div className="overflow-y-auto p-4 bg-white print:overflow-visible print:p-0">
          {expandedLabels.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No saved barcodes selected. Generate barcodes for your loose items first.
            </p>
          ) : (
            <div className={`grid ${gridColsClass}`}>
              {expandedLabels.map((label) => (
                <div
                  key={label.key}
                  className={`border border-slate-300 bg-white text-center flex flex-col justify-center break-inside-avoid ${
                    paperMode === 'thermal'
                      ? 'w-[50mm] h-[25mm] p-1 border-none'
                      : paperMode === 'a4-30'
                      ? 'h-[26mm] p-1.5 rounded'
                      : 'h-[33mm] p-2 rounded'
                  }`}
                >
                  {headerText && (
                    <p className="truncate text-[7px] font-bold uppercase tracking-wide text-slate-600 leading-none mb-0.5">
                      {headerText}
                    </p>
                  )}
                  <p className="truncate text-[10px] font-bold text-slate-900 leading-tight">
                    {label.name}
                  </p>
                  <p className="text-[9px] font-semibold text-slate-700 leading-tight mb-0.5">
                    {label.priceLabel}
                  </p>
                  <BarcodeSvg
                    value={label.barcode}
                    width={paperMode === 'thermal' ? 1.4 : 1.5}
                    height={30}
                    fontSize={10}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <style jsx global>{`
        @media print {
          @page {
            size: ${paperMode === 'thermal' ? '50mm 25mm' : 'A4 portrait'};
            margin: ${paperMode === 'thermal' ? '0mm' : '6mm'};
          }
          html,
          body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            overflow: visible !important;
          }
          * {
            scrollbar-width: none !important;
          }
          *::-webkit-scrollbar {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
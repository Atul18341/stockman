"use client";

import { usePrinterMode, PrinterMediaMode } from "@/hooks/usePrinterMode";

interface PrinterModeGuardProps {
  expectedMode: PrinterMediaMode;
}

export function PrinterModeGuard({ expectedMode }: PrinterModeGuardProps) {
  const { mode, isLoaded, isSwitching, error, switchMode } = usePrinterMode();

  if (!isLoaded) return null;

  const isMismatch = mode !== expectedMode;
  const labelText = mode === "receipt" ? "Receipt Mode" : "Label Mode";
  const expectedText = expectedMode === "receipt" ? "Receipt Mode" : "Label Mode";

  return (
    <div className="space-y-2">
      {/* Compact Read-Only Status Badge */}
      <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
        <span
          className={`h-2 w-2 rounded-full ${
            isMismatch ? "bg-amber-500" : "bg-emerald-500"
          }`}
        />
        Printer: {labelText}
      </div>

      {/* Conditional Mismatch Warning Banner */}
      {isMismatch && (
        <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold">
              Printer is set to {labelText}, but this page prints{" "}
              {expectedMode === "label" ? "stickers" : "receipts"}.
            </p>
            <p className="text-xs text-amber-800">
              Make sure the{" "}
              {expectedMode === "label"
                ? "50×25 mm label roll"
                : "58 mm receipt roll"}{" "}
              is loaded inside the PSF-58H before switching.
            </p>
          </div>

          <button
            type="button"
            onClick={() => switchMode(expectedMode)}
            disabled={isSwitching}
            className="shrink-0 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
          >
            {isSwitching ? "Switching..." : `Switch to ${expectedText}`}
          </button>
        </div>
      )}

      {/* Bridge Error Alert */}
      {error && (
        <p className="text-xs font-medium text-red-600">{error}</p>
      )}
    </div>
  );
}

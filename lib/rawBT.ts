// src/lib/rawBT.ts
'use client';

export type ThermalPaperWidth = 58 | 80;

export type RawBTLabelItem = {
  businessName?: string;
  businessPlace?: string;
  name: string;
  priceLabel: string;
  barcode: string;
  copies?: number;
};

export type RawBTReceiptItem = {
  name: string;
  qty: number;
  price: number;
  gstRate?: number;
};

export type RawBTReceiptData = {
  businessName: string;
  businessAddress?: string;
  businessPhone?: string;
  gstin?: string;
  invoiceNo: string;
  dateStr?: string;
  customerName?: string;
  items: RawBTReceiptItem[];
  subtotal: number;
  taxTotal?: number;
  discount?: number;
  grandTotal: number;
  paymentMode?: string;
  footerNote?: string;
};

function sanitizeAscii(text: string): string {
  return text
    .replace(/₹/g, 'Rs.')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
}

function padRight(text: string, width: number): string {
  const clean = text.slice(0, width);
  return clean + ' '.repeat(Math.max(0, width - clean.length));
}

function padLeft(text: string, width: number): string {
  const clean = text.slice(0, width);
  return ' '.repeat(Math.max(0, width - clean.length)) + clean;
}

function twoColLine(left: string, right: string, totalWidth: number): string {
  const rightStr = right.slice(0, totalWidth - 1);
  const maxLeft = Math.max(1, totalWidth - rightStr.length - 1);
  const leftStr = left.slice(0, maxLeft);
  const spaces = Math.max(1, totalWidth - leftStr.length - rightStr.length);
  return `${leftStr}${' '.repeat(spaces)}${rightStr}\n`;
}

function wrapText(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word.slice(0, width);
    } else if (current.length + 1 + word.length <= width) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, width);
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Detects whether the current browser is running on Android (RawBT) or Windows (WinBT).
 */
export function detectPrintTarget(): 'rawbt' | 'winbt' {
  if (typeof navigator === 'undefined') return 'rawbt';

  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('windows')) return 'winbt';
  return 'rawbt';
}

/**
 * Sends raw ESC/POS bytes to RawBT (Android) or WinBT (Windows)
 * using the matching protocol URL or local HTTP endpoint.
 */
export async function sendRawBTBase64(bytes: Uint8Array): Promise<void> {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);

  const target = detectPrintTarget();

  if (target === 'winbt') {
    const res = await fetch('http://localhost:8080', {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
      },
      body: base64,
    });

    if (!res.ok) {
      throw new Error(`WinBT print failed (${res.status})`);
    }
  } else {
    // RawBT Android intent URL
    window.location.href = `rawbt:base64,${base64}`;
  }
}

/**
 * Builds binary ESC/POS commands for barcode labels.
 * Uses Label Mode (Gap Sensor) with Form Feed (\x0C) by default (isContinuousRoll = false).
 * Supports both 58mm (~32 chars/line) and 80mm (~48 chars/line).
 * Use topMarginDots to push the label content slightly down from the top edge (default: 2 dots).
 */
export function buildEscPosLabelBytes(
  labels: RawBTLabelItem[],
  options: {
    paperWidth?: ThermalPaperWidth;
    isContinuousRoll?: boolean;
    topMarginDots?: number;
  } = {}
): Uint8Array {
  const ESC = '\x1B';
  const GS = '\x1D';
  const paperWidth = options.paperWidth ?? 58;
  // Default to Label Mode (Gap Sensor) so each sticker re-aligns with \x0C
  const isContinuousRoll = options.isContinuousRoll ?? false;
  // Clamp between 0 and 255 dots
  const topMarginDots = Math.max(0, Math.min(options.topMarginDots ?? 2, 255));

  // Adjustment 1: Line character limits by paper width
  const headerMax = paperWidth === 80 ? 44 : 32;
  const nameMax = paperWidth === 80 ? 40 : 26;
  const priceMax = paperWidth === 80 ? 32 : 20;

  const chunks: string[] = [];

  for (const label of labels) {
    const code = label.barcode.trim();
    if (!code) continue;

    const copies = Math.max(1, Math.min(label.copies ?? 1, 200));

    const header = sanitizeAscii(
      [label.businessName, label.businessPlace].filter(Boolean).join(', ')
    )
      .toUpperCase()
      .slice(0, headerMax);

    const safeName = sanitizeAscii(label.name).slice(0, nameMax);
    const safePrice = sanitizeAscii(label.priceLabel).slice(0, priceMax);

    const isEan13 = /^\d{13}$/.test(code);

    // Adjustment 3: Barcode width (GS w) scaled for 58mm vs 80mm
    let barWidth = '\x02';
    if (paperWidth === 80) {
      barWidth = isEan13 || code.length <= 12 ? '\x04' : '\x03';
    } else {
      barWidth = isEan13 || code.length <= 10 ? '\x03' : '\x02';
    }

    // Adjustment 2: Form Feed (\x0C) for gap-sensor labels, line feeds for continuous rolls
    const endFeed = isContinuousRoll ? '\n\n\n' : '\x0C';

    for (let i = 0; i < copies; i++) {
      chunks.push(
        `${ESC}@`,                               // Initialize printer
        // Add top margin in dots (ESC J n) before printing the first line
        topMarginDots > 0 ? `${ESC}J${String.fromCharCode(topMarginDots)}` : '',
        `${ESC}a\x01`,                           // Center align
        header ? `${header}\n` : '',             // e.g. KRISHNA SUPER MART, RAHIKA
        `${ESC}E\x01${safeName}${ESC}E\x00\n`,   // Bold product name
        `${safePrice}\n`,                        // Price line
        `${GS}h\x34`,                            // Barcode height = 52 dots (fits 25mm height cleanly)
        `${GS}w${barWidth}`,                     // Barcode module width
        `${GS}H\x02`,                            // Print human-readable digits below barcode
        isEan13
          ? `${GS}k\x43\x0C${code.slice(0, 12)}`
          : `${GS}k\x49${String.fromCharCode(code.length)}${code}`,
        endFeed
      );
    }
  }

  // Push the last printed label past the tear bar once at the end of the batch
  if (!isContinuousRoll && chunks.length > 0) {
    chunks.push('\x0C');
  }

  return new TextEncoder().encode(chunks.join(''));
}

/**
 * Builds binary ESC/POS commands for customer billing receipts.
 * Uses bold double-height headers/totals, 2-line stacked items on 58mm,
 * separated metadata lines, and word-wrapped footers preserving newlines.
 */
export function buildEscPosReceiptBytes(
  receipt: RawBTReceiptData,
  options: {
    paperWidth?: ThermalPaperWidth;
    autoCut?: boolean;
  } = {}
): Uint8Array {
  const ESC = '\x1B';
  const GS = '\x1D';
  const paperWidth = options.paperWidth ?? 58;
  const is58 = paperWidth === 58;
  const lineWidth = is58 ? 32 : 48;
  const autoCut = options.autoCut ?? paperWidth === 80;
  const divider = `${'-'.repeat(lineWidth)}\n`;

  const lines: string[] = [
    `${ESC}@`,                                           // Initialize
    `${ESC}a\x01`,                                       // Center align
    // Bold + double-height shop name
    `${ESC}E\x01${GS}!\x01${sanitizeAscii(receipt.businessName).toUpperCase().slice(0, lineWidth)}${GS}!\x00${ESC}E\x00\n`,
  ];

  if (receipt.businessAddress) {
    for (const ln of wrapText(sanitizeAscii(receipt.businessAddress), lineWidth)) {
      lines.push(`${ln}\n`);
    }
  }
  if (receipt.businessPhone) {
    lines.push(`Ph: ${sanitizeAscii(receipt.businessPhone)}\n`);
  }
  if (receipt.gstin) {
    lines.push(`GSTIN: ${sanitizeAscii(receipt.gstin)}\n`);
  }

  lines.push(
    receipt.gstin ? 'TAX INVOICE\n' : 'ESTIMATE / RECEIPT\n',
    divider,
    `${ESC}a\x00`,                                       // Left align
    `Bill No : ${sanitizeAscii(receipt.invoiceNo)}\n`
  );

  if (receipt.dateStr) {
    lines.push(`Date    : ${sanitizeAscii(receipt.dateStr)}\n`);
  }
  if (receipt.paymentMode) {
    lines.push(`Payment : ${sanitizeAscii(receipt.paymentMode)}\n`);
  }
  if (receipt.customerName) {
    lines.push(`Customer: ${sanitizeAscii(receipt.customerName).slice(0, lineWidth - 10)}\n`);
  }

  lines.push(divider);

  if (is58) {
    // Stacked 2-line layout on 58mm so long item names never clip
    lines.push(
      `${ESC}E\x01${twoColLine('Item / Qty x Rate', 'Amt', lineWidth)}${ESC}E\x00`,
      divider
    );
    for (const item of receipt.items) {
      const name = sanitizeAscii(item.name);
      const amount = (item.qty * item.price).toFixed(2);
      const qtyRate = `${item.qty} x Rs.${item.price.toFixed(2)}`;
      lines.push(
        `${ESC}E\x01${name.slice(0, lineWidth)}${ESC}E\x00\n`,
        twoColLine(`  ${qtyRate}`, `Rs.${amount}`, lineWidth)
      );
    }
  } else {
    // Classic 3-column table on 80mm
    const qtyCol = 5;
    const amtCol = 11;
    const nameCol = lineWidth - qtyCol - amtCol;
    lines.push(
      `${ESC}E\x01${padRight('ITEM', nameCol)}${padLeft('QTY', qtyCol)}${padLeft('AMT', amtCol)}${ESC}E\x00\n`,
      divider
    );
    for (const item of receipt.items) {
      const itemName = sanitizeAscii(item.name);
      const amount = (item.qty * item.price).toFixed(2);
      lines.push(
        `${padRight(itemName, nameCol)}${padLeft(String(item.qty), qtyCol)}${padLeft(amount, amtCol)}\n`
      );
    }
  }

  const subtotalLabel = receipt.gstin ? 'Taxable Amount' : 'Subtotal';

  lines.push(
    divider,
    twoColLine(subtotalLabel, `Rs.${receipt.subtotal.toFixed(2)}`, lineWidth)
  );

  if (receipt.taxTotal && receipt.taxTotal > 0) {
    lines.push(twoColLine('GST Total', `Rs.${receipt.taxTotal.toFixed(2)}`, lineWidth));
  }
  if (receipt.discount && receipt.discount > 0) {
    lines.push(twoColLine('Discount', `-Rs.${receipt.discount.toFixed(2)}`, lineWidth));
  }

  lines.push(
    `${'='.repeat(lineWidth)}\n`,
    // Bold + double-height Grand Total
    `${ESC}E\x01${GS}!\x01${twoColLine('GRAND TOTAL', `Rs.${receipt.grandTotal.toFixed(2)}`, lineWidth)}${GS}!\x00${ESC}E\x00`,
    divider,
    `${ESC}a\x01`
  );

  const rawFooter = receipt.footerNote ?? 'Thank you for shopping with us!';
  for (const paragraph of rawFooter.split(/\r?\n/)) {
    const clean = sanitizeAscii(paragraph);
    if (!clean) continue;
    for (const ln of wrapText(clean, lineWidth)) {
      lines.push(`${ln}\n`);
    }
  }

  lines.push('\n\n\n');

  // Auto-cutter command (typically supported on 80mm desktop receipt printers)
  if (autoCut) {
    lines.push(`${GS}V\x41\x03`);
  }

  return new TextEncoder().encode(lines.join(''));
}

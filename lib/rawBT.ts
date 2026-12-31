// src/lib/rawBT.ts
'use client';

export type RawBTLabelItem = {
  businessName?: string;
  name: string;
  priceLabel: string;
  barcode: string;
  copies?: number;
};

export function sendRawBTBase64(bytes: Uint8Array): void {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  window.location.href = `rawbt:base64,${base64}`;
}

export function buildEscPosLabelBytes(labels: RawBTLabelItem[]): Uint8Array {
  const ESC = '\x1B';
  const GS = '\x1D';
  const chunks: string[] = [];

  for (const label of labels) {
    const code = label.barcode.trim();
    if (!code) continue;

    const copies = Math.max(1, Math.min(label.copies ?? 1, 200));
    const safeShop = (label.businessName ?? '')
      .replace(/[^\x20-\x7E]/g, '')
      .trim()
      .toUpperCase()
      .slice(0, 28);
    const safeName = label.name
      .replace(/[^\x20-\x7E]/g, '')
      .trim()
      .slice(0, 26);
    const safePrice = label.priceLabel
      .replace(/₹/g, 'Rs.')
      .replace(/[^\x20-\x7E]/g, '')
      .trim()
      .slice(0, 20);

    for (let i = 0; i < copies; i++) {
      chunks.push(
        `${ESC}@`,                               // Initialize printer
        `${ESC}a\x01`,                           // Center align
        safeShop ? `${safeShop}\n` : '',         // Small shop name at top
        `${ESC}E\x01${safeName}${ESC}E\x00\n`,   // Bold product name
        `${safePrice}\n`,                        // Price line
        `${GS}h\x40`,                            // Barcode height = 64 dots
        `${GS}w\x02`,                            // Barcode width = 2
        `${GS}H\x02`,                            // Print human-readable digits below barcode
        // EAN-13 (67 / 0x43) for 13 digits, else CODE128 (73 / 0x49)
        /^\d{13}$/.test(code)
          ? `${GS}k\x43\x0C${code.slice(0, 12)}`
          : `${GS}k\x49${String.fromCharCode(code.length)}${code}`,
        '\x0C'                                   // Form Feed (advances to next sticker gap)
      );
    }
  }

  return new TextEncoder().encode(chunks.join(''));
}

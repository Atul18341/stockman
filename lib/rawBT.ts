// src/lib/rawbt.ts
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

export function buildTsplLabelsBytes(labels: RawBTLabelItem[]): Uint8Array {
  const chunks: string[] = [];

  for (const label of labels) {
    const code = label.barcode.trim();
    if (!code) continue;

    const copies = Math.max(1, Math.min(label.copies ?? 1, 200));
    const safeShop = (label.businessName ?? '')
      .replace(/"/g, '')
      .replace(/[^\x20-\x7E]/g, '')
      .trim()
      .toUpperCase()
      .slice(0, 30);
    const safeName = label.name
      .replace(/"/g, '')
      .replace(/[^\x20-\x7E]/g, '')
      .slice(0, 26);
    const safePrice = label.priceLabel
      .replace(/₹/g, 'Rs.')
      .replace(/"/g, '')
      .slice(0, 20);
    const barcodeType = /^\d{13}$/.test(code) ? 'EAN13' : '128';

    chunks.push(
      [
        'SIZE 50 mm, 25 mm',
        'GAP 2 mm, 0 mm',
        'DIRECTION 1',
        'CLS',
        // Small shop name at top (Y = 8)
        ...(safeShop ? [`TEXT 16,8,"1",0,1,1,"${safeShop}"`] : []),
        // Product name slightly lower (Y = 26)
        `TEXT 16,26,"2",0,1,1,"${safeName}"`,
        // Price line (Y = 54)
        `TEXT 16,54,"1",0,1,1,"${safePrice}"`,
        // Barcode (Y = 76, height = 68 so numbers still fit above Y = 200)
        `BARCODE 24,76,"${barcodeType}",68,1,0,2,2,"${code}"`,
        `PRINT 1,${copies}`,
        '',
      ].join('\r\n')
    );
  }

  return new TextEncoder().encode(chunks.join(''));
}

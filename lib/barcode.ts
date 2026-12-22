// src/lib/barcode.ts

/**
 * Generates a unique internal barcode for loose items using the in-store prefix "20".
 * Format: 20 + zero-padded businessId (3) + zero-padded itemId/random (7) + check digit (1) = 13 digits (EAN-13 compatible)
 */
export function generateLooseItemBarcode(
  businessId: number,
  productId?: number
): string {
  const prefix = '20';
  const biz = String(businessId % 1000).padStart(3, '0');
  const unique = productId
    ? String(productId % 10000000).padStart(7, '0')
    : String(Math.floor(1000000 + Math.random() * 8999999));

  const body = `${prefix}${biz}${unique}`; // 12 digits
  const checkDigit = calculateEan13CheckDigit(body);
  return `${body}${checkDigit}`;
}

function calculateEan13CheckDigit(twelveDigits: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(twelveDigits[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const remainder = sum % 10;
  return remainder === 0 ? 0 : 10 - remainder;
}

/**
 * Optional: Format price/weight label text for loose items
 */
export function formatLooseUnitPrice(price: number, unit: string): string {
  return `₹${price.toFixed(2)} / ${unit}`;
}

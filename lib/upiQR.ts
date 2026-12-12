import QRCode from 'qrcode';

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note?: string;
}): string {
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim() || 'Stockman Store',
    am: params.amount.toFixed(2),
    cu: 'INR',
  });

  if (params.note?.trim()) {
    query.set('tn', params.note.trim());
  }

  return `upi://pay?${query.toString()}`;
}

export async function generateUpiQrDataUrl(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note?: string;
}): Promise<string> {
  const uri = buildUpiUri(params);
  return QRCode.toDataURL(uri, {
    width: 280,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
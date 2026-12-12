import Dexie, { type EntityTable } from 'dexie';

export interface LocalProduct {
  id: number;
  name: string;
  barcode?: string | null;
  price: number;
  gstRate: number;
  quantity: number;
}

export interface LocalBusiness {
  id: number;
  name: string;
  phone?: string | null;
  address?: string | null;
  gstin?: string | null;
  upiId?: string | null;
  logoImage?: string | null;
  signatureImage?: string | null;
  terms: string;
}

export interface OfflineOrder {
  clientOrderId: string; // Primary key (UUID)
  serverOrderId?: number;
  items: { id: number; name: string; price: number; gstRate: number; qty: number }[];
  isGstOn: boolean;
  customerName: string;
  customerPhone: string;
  customerGst: string;
  paymentMethod: string;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
  offlineCreatedAt: string;
  syncStatus: 'pending' | 'synced' | 'failed';
  syncError?: string;
}
export interface LocalSession {
  key: 'current'; // Single active user record per terminal
  id: number;
  name: string;
  role: string;
  businessId: number;
  syncedAt: string;
}

const db = new Dexie('StockmanPOS') as Dexie & {
  products: EntityTable<LocalProduct, 'id'>;
  business: EntityTable<LocalBusiness, 'id'>;
  orders: EntityTable<OfflineOrder, 'clientOrderId'>;
  session: EntityTable<LocalSession, 'key'>;
};

db.version(3).stores({
  products: 'id, name, barcode',
  business: 'id',
  orders: 'clientOrderId, syncStatus, offlineCreatedAt',
  session: 'key',
});

export { db };
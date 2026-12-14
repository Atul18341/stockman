import Dexie, { type EntityTable } from 'dexie';

export interface LocalProduct {
  id: number; // Positive server ID, or negative temp ID if created offline
  clientProductId?: string;
  name: string;
  barcode?: string | null;
  price: number;
  gstRate: number;
  quantity: number;
  syncStatus?: 'pending' | 'synced';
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

export interface OfflineStockMutation {
  mutationId: string; // Primary key (UUID)
  productId: number; // Positive server ID or negative temp ID
  clientProductId?: string;
  delta: number; // e.g. +50 for restock, -2 for damaged
  reason: 'restock' | 'adjustment';
  createdAt: string;
  syncStatus: 'pending' | 'synced' | 'failed';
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
  stockMutations: EntityTable<OfflineStockMutation, 'mutationId'>;
};

db.version(4).stores({
  products: 'id, clientProductId, name, barcode, syncStatus',
  business: 'id',
  orders: 'clientOrderId, syncStatus, offlineCreatedAt',
  session: 'key',
  stockMutations: 'mutationId, productId, syncStatus, createdAt',
});

export { db };
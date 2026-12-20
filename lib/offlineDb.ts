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

export interface CachedAsset {
  id: string; // e.g. 'lyss-signature'
  blob: Blob;
  version: string; // Bump this if you ever rotate signature.png in R2
  updatedAt: number;
}

const db = new Dexie('StockmanPOS') as Dexie & {
  products: EntityTable<LocalProduct, 'id'>;
  business: EntityTable<LocalBusiness, 'id'>;
  orders: EntityTable<OfflineOrder, 'clientOrderId'>;
  session: EntityTable<LocalSession, 'key'>;
  stockMutations: EntityTable<OfflineStockMutation, 'mutationId'>;
  assets: EntityTable<CachedAsset, 'id'>;
};

db.version(4).stores({
  products: 'id, clientProductId, name, barcode, syncStatus',
  business: 'id',
  orders: 'clientOrderId, syncStatus, offlineCreatedAt',
  session: 'key',
  stockMutations: 'mutationId, productId, syncStatus, createdAt',
});

// Version 5: add `assets` table for offline binary/Blob caching (e.g. authorized signature)
db.version(5).stores({
  products: 'id, clientProductId, name, barcode, syncStatus',
  business: 'id',
  orders: 'clientOrderId, syncStatus, offlineCreatedAt',
  session: 'key',
  stockMutations: 'mutationId, productId, syncStatus, createdAt',
  assets: 'id',
});

const SIGNATURE_KEY = 'lyss-signature';
const SIGNATURE_VERSION = 'v1'; // Bump to 'v2' whenever signature.png is updated in R2

export async function getOrFetchSignatureUrl(
  endpoint = '/api/assets/signature'
): Promise<string | null> {
  try {
    // 1. Check Dexie cache first
    const cached = await db.assets.get(SIGNATURE_KEY);
    if (cached && cached.version === SIGNATURE_VERSION) {
      return URL.createObjectURL(cached.blob);
    }

    // 2. If offline and not cached (or outdated), return older cached version if present
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return cached ? URL.createObjectURL(cached.blob) : null;
    }

    // 3. Fetch from protected API route and store Blob in IndexedDB
    const res = await fetch(endpoint, { credentials: 'include' });
    if (!res.ok) {
      return cached ? URL.createObjectURL(cached.blob) : null;
    }

    const blob = await res.blob();

    await db.assets.put({
      id: SIGNATURE_KEY,
      blob,
      version: SIGNATURE_VERSION,
      updatedAt: Date.now(),
    });

    return URL.createObjectURL(blob);
  } catch (err) {
    console.warn('Signature cache/fetch failed:', err);
    return null;
  }
}

/** Call this in your logout handler to avoid leaving the signature on shared PCs */
export async function clearCachedSignature(): Promise<void> {
  await db.assets.delete(SIGNATURE_KEY);
}

export { db };



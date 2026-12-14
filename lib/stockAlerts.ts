import { sendBusinessPush } from '@/lib/push';

export type LowStockItem = {
  id: number;
  name: string;
  quantity: number;
};

export async function notifyLowStockProducts(
  businessId: number,
  lowProducts: LowStockItem[]
) {
  if (lowProducts.length === 0) return;

  const preview = lowProducts
    .slice(0, 3)
    .map((p) =>
      p.quantity === 0 ? `${p.name} (Out of stock)` : `${p.name} (${p.quantity} left)`
    )
    .join(', ');
  const extraCount = lowProducts.length - 3;
  const body =
    extraCount > 0
      ? `${preview}, and ${extraCount} more item(s) running low.`
      : `${preview} — restock soon.`;

  await sendBusinessPush(
    businessId,
    {
      title:
        lowProducts.length === 1
          ? `Low Stock: ${lowProducts[0].name}`
          : `Low Stock Alert (${lowProducts.length} items)`,
      body,
      url: '/products',
      tag: `low-stock-${businessId}`,
    },
    { adminOnly: true }
  );
}

export async function notifyOfflineBatchSynced(
  businessId: number,
  syncedBillsCount: number,
  totalAmount: number
) {
  if (syncedBillsCount <= 0) return;

  await sendBusinessPush(
    businessId,
    {
      title: `${syncedBillsCount} Offline ${syncedBillsCount === 1 ? 'Bill' : 'Bills'} Synced`,
      body: `₹${totalAmount.toFixed(2)} in queued counter sales reconciled to cloud.`,
      url: '/dashboard',
      tag: `offline-sync-${businessId}`,
    },
    { adminOnly: true }
  );
}
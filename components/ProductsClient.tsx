'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Package,
  Plus,
  Search,
  ScanBarcode,
  Camera,
  Pencil,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
  WifiOff,
  Barcode,
  Printer,
} from 'lucide-react';
import { db, type LocalProduct } from '@/lib/offlineDb';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import BarcodeScannerModal from '@/components/BarcodeScannerModal';
import LooseBarcodeModal, { type LooseProduct } from '@/components/LooseBarcodeModal';
import BulkBarcodeSheet, { type BulkBarcodeItem } from '@/components/BulkBarcodeSheet';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { playScanBeep } from '@/lib/scannerAudio';
import {
  createProductAction,
  updateProductAction,
  restockProductAction,
  deleteProductAction,
  type ProductRecord,
} from '@/app/actions/productActions';

const GST_SLABS = [0, 3, 5, 12, 18, 28];
const LOW_STOCK_THRESHOLD = 5;

function isLikelyBarcode(value: string): boolean {
  return /^[A-Za-z0-9._-]{4,}$/.test(value) && /\d/.test(value);
}

async function getPendingQtyByProduct() {
  const pendingOrders = await db.orders.where('syncStatus').equals('pending').toArray();
  const map = new Map<number, number>();
  for (const order of pendingOrders) {
    for (const item of order.items) {
      map.set(item.id, (map.get(item.id) ?? 0) + item.qty);
    }
  }
  return map;
}

export default function ProductsClient({
  initialProducts,
  businessId,
  businessName,
}: {
  initialProducts: ProductRecord[];
  businessId: number;
  businessName?: string;
}) {
  const { isOnline } = useOfflineSync();

  // Form state (shared between Add & Edit)
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [price, setPrice] = useState('');
  const [gstRate, setGstRate] = useState('0');
  const [quantity, setQuantity] = useState('');

  // Quick Lookup Combobox, Camera Scanner & Restock state
  const [scanInput, setScanInput] = useState('');
  const [lookupDropdownOpen, setLookupDropdownOpen] = useState(false);
  const [lookupActiveIndex, setLookupActiveIndex] = useState(0);
  const [scanMode, setScanMode] = useState<'lookup' | 'form' | null>(null);
  const [restockTarget, setRestockTarget] = useState<LocalProduct | null>(null);
  const [restockQty, setRestockQty] = useState('10');

  // Loose-Item Barcode Generation & Bulk Print state
  const [barcodeTarget, setBarcodeTarget] = useState<LooseProduct | null>(null);
  const [selectedCopies, setSelectedCopies] = useState<Record<number, number>>({});
  const [isBulkOpen, setIsBulkOpen] = useState(false);

  // Table filter & feedback state
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const scanInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const restockInputRef = useRef<HTMLInputElement>(null);

  // Hydrate IndexedDB products from server while preserving unsynced offline deductions
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pendingMap = await getPendingQtyByProduct();
      const adjusted: LocalProduct[] = initialProducts.map((p) => ({
        ...p,
        quantity: Math.max(0, p.quantity - (pendingMap.get(p.id) ?? 0)),
      }));

      if (cancelled) return;
      await db.transaction('rw', db.products, async () => {
        await db.products.clear();
        if (adjusted.length > 0) {
          await db.products.bulkPut(adjusted);
        }
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [initialProducts]);

  // Live view backed by IndexedDB so changes appear immediately and stay readable offline
  const liveProducts = useLiveQuery(
    () => db.products.orderBy('name').toArray(),
    [],
    initialProducts
  );
  const products = liveProducts ?? initialProducts;

  // Ranked partial-match suggestions for the top lookup bar (includes out-of-stock items)
  const lookupMatches = useMemo(() => {
    const q = scanInput.trim().toLowerCase();
    if (!q) return [];

    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        const aExactBarcode = a.barcode?.toLowerCase() === q ? 1 : 0;
        const bExactBarcode = b.barcode?.toLowerCase() === q ? 1 : 0;
        if (aExactBarcode !== bExactBarcode) return bExactBarcode - aExactBarcode;

        const aStarts = a.name.toLowerCase().startsWith(q) ? 1 : 0;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;

        return a.name.localeCompare(b.name);
      })
      .slice(0, 8);
  }, [products, scanInput]);

  // Sync a single server-returned product into IndexedDB (respecting pending offline orders)
  const syncProductToLocalDb = async (serverProduct: ProductRecord) => {
    const pendingMap = await getPendingQtyByProduct();
    const pendingDeduction = pendingMap.get(serverProduct.id) ?? 0;
    await db.products.put({
      ...serverProduct,
      quantity: Math.max(0, serverProduct.quantity - pendingDeduction),
    });
  };

  // Save generated loose-item barcode via existing updateProductAction + IndexedDB
  const handleSaveBarcode = async (productId: number, newBarcode: string) => {
    if (!isOnline) {
      setFeedback({ type: 'error', text: 'Go online to save generated barcodes to the server.' });
      return;
    }

    const existing = products.find((p) => p.id === productId);
    if (!existing) return;

    const result = await updateProductAction({
      id: existing.id,
      name: existing.name,
      barcode: newBarcode.trim() || null,
      price: existing.price,
      gstRate: existing.gstRate,
      quantity: existing.quantity,
    });

    if (result.ok) {
      await syncProductToLocalDb(result.product);
      setFeedback({
        type: 'success',
        text: `Saved barcode "${newBarcode}" for "${existing.name}".`,
      });
    } else {
      setFeedback({ type: 'error', text: result.error });
    }
  };

  const toggleBulkSelect = (productId: number) => {
    setSelectedCopies((prev) => {
      const next = { ...prev };
      if (next[productId]) {
        delete next[productId];
      } else {
        next[productId] = 10;
      }
      return next;
    });
  };

  const updateBulkCopies = (productId: number, copies: number) => {
    setSelectedCopies((prev) => ({
      ...prev,
      [productId]: Math.max(1, Math.min(copies || 1, 200)),
    }));
  };

  const bulkItems: BulkBarcodeItem[] = useMemo(
    () =>
      products
        .filter((p) => selectedCopies[p.id] && p.barcode?.trim())
        .map((p) => ({
          id: p.id,
          businessId,
          name: p.name,
          unit: 'unit',
          sellingPrice: p.price,
          barcode: p.barcode,
          copies: selectedCopies[p.id],
        })),
    [products, selectedCopies, businessId]
  );

  const totalBulkStickers = useMemo(
    () => bulkItems.reduce((sum, item) => sum + item.copies, 0),
    [bulkItems]
  );

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setBarcode('');
    setPrice('');
    setGstRate('0');
    setQuantity('');
  };

  const startEdit = (product: LocalProduct) => {
    setEditingId(product.id);
    setName(product.name);
    setBarcode(product.barcode ?? '');
    setPrice(String(product.price));
    setGstRate(String(product.gstRate));
    setQuantity(String(product.quantity));
    setFeedback(null);
    nameInputRef.current?.focus();
  };

  const openQuickRestock = (product: LocalProduct) => {
    setRestockTarget(product);
    setRestockQty('10');
    setScanInput('');
    setLookupDropdownOpen(false);
    setFeedback({
      type: 'success',
      text: `Found "${product.name}" (Stock: ${product.quantity}). Enter quantity to restock.`,
    });
    setTimeout(() => restockInputRef.current?.select(), 30);
  };

  const prefillNewProductFromQuery = (rawValue: string, forceBarcode = false) => {
    const cleaned = rawValue.trim();
    if (!cleaned) return;

    resetForm();
    setRestockTarget(null);
    setScanInput('');
    setLookupDropdownOpen(false);

    if (forceBarcode || isLikelyBarcode(cleaned)) {
      setBarcode(cleaned);
      setFeedback({
        type: 'success',
        text: `Barcode "${cleaned}" not in inventory yet — enter product details below to add it.`,
      });
    } else {
      setName(cleaned);
      setFeedback({
        type: 'success',
        text: `"${cleaned}" not in inventory yet — set price & stock below to add it.`,
      });
    }

    setTimeout(() => nameInputRef.current?.focus(), 30);
  };

  // Shared lookup handler for Camera Scanner, Global USB Scanner, and Lookup Form Submit
  const lookupBarcode = (rawCode: string, fromScanner = false) => {
    const code = rawCode.trim();
    if (!code) return;

    const lower = code.toLowerCase();
    const exactMatch = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === lower) ||
        (!fromScanner && p.name.toLowerCase() === lower)
    );

    if (exactMatch) {
      openQuickRestock(exactMatch);
      return;
    }

    if (!fromScanner && lookupMatches.length > 0) {
      const chosen = lookupMatches[lookupActiveIndex] ?? lookupMatches[0];
      openQuickRestock(chosen);
      return;
    }

    prefillNewProductFromQuery(code, fromScanner);
  };

  const handleCameraScan = (code: string) => {
    const cleaned = code.trim();
    if (!cleaned) return;

    if (scanMode === 'form') {
      setBarcode(cleaned);
      setFeedback({
        type: 'success',
        text: `Captured barcode "${cleaned}" into the product form.`,
      });
      if (!name.trim()) {
        setTimeout(() => nameInputRef.current?.focus(), 30);
      }
      return;
    }

    lookupBarcode(cleaned, true);
  };

  // Global USB / Bluetooth barcode gun listener (works even when lookup input isn't focused)
  useBarcodeScanner(
    (code) => {
      playScanBeep(true);
      lookupBarcode(code, true);
    },
    { enabled: scanMode === null && barcodeTarget === null && !isBulkOpen }
  );

  const handleLookupKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setLookupDropdownOpen(true);
      setLookupActiveIndex((prev) =>
        lookupMatches.length > 0 ? (prev + 1) % lookupMatches.length : 0
      );
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setLookupActiveIndex((prev) =>
        lookupMatches.length > 0
          ? (prev - 1 + lookupMatches.length) % lookupMatches.length
          : 0
      );
      return;
    }

    if (e.key === 'Escape') {
      setLookupDropdownOpen(false);
      return;
    }

    if (e.key === 'Enter') {
      const cleaned = scanInput.trim();
      if (!cleaned) return;

      e.preventDefault();
      const lower = cleaned.toLowerCase();

      const exactBarcode = products.find(
        (p) => p.barcode && p.barcode.toLowerCase() === lower
      );
      if (exactBarcode) {
        playScanBeep(true);
        openQuickRestock(exactBarcode);
        return;
      }

      if (lookupDropdownOpen && lookupMatches.length > 0) {
        const chosen = lookupMatches[lookupActiveIndex] ?? lookupMatches[0];
        openQuickRestock(chosen);
        return;
      }

      playScanBeep(false);
      prefillNewProductFromQuery(cleaned, false);
    }
  };

  const handleBarcodeScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookupBarcode(scanInput, false);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setFeedback({ type: 'error', text: 'Go online to add or edit products on the server.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    const payload = {
      name: name.trim(),
      barcode: barcode.trim() || null,
      price: Number(price),
      gstRate: Number(gstRate),
      quantity: Number.parseInt(quantity || '0', 10),
    };

    const result = editingId
      ? await updateProductAction({ id: editingId, ...payload })
      : await createProductAction(payload);

    if (result.ok) {
      await syncProductToLocalDb(result.product);
      if (restockTarget?.id === result.product.id) {
        setRestockTarget({ ...result.product });
      }
      setFeedback({
        type: 'success',
        text: editingId
          ? `Updated "${result.product.name}" and synced to local POS cache.`
          : `Added "${result.product.name}" — ready for offline & online billing.`,
      });
      resetForm();
    } else {
      setFeedback({ type: 'error', text: result.error });
    }

    setSubmitting(false);
  };

  const handleQuickRestock = async (productId: number, addQty: number) => {
    if (!isOnline) {
      setFeedback({ type: 'error', text: 'Go online to restock inventory.' });
      return;
    }

    setBusyId(productId);
    setFeedback(null);

    const result = await restockProductAction(productId, addQty);
    if (result.ok) {
      await syncProductToLocalDb(result.product);
      setFeedback({
        type: 'success',
        text: `Restocked "${result.product.name}" (+${addQty}) → New stock: ${result.product.quantity}`,
      });
      if (restockTarget?.id === productId) {
        setRestockTarget({ ...result.product });
      }
    } else {
      setFeedback({ type: 'error', text: result.error });
    }

    setBusyId(null);
  };

  const handleDelete = async (product: LocalProduct) => {
    if (!isOnline) {
      setFeedback({ type: 'error', text: 'Go online to delete products.' });
      return;
    }
    if (!confirm(`Delete "${product.name}" from inventory?`)) return;

    setBusyId(product.id);
    setFeedback(null);

    const result = await deleteProductAction(product.id);
    if (result.ok) {
      await db.products.delete(result.deletedId);
      setSelectedCopies((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      if (editingId === product.id) resetForm();
      if (restockTarget?.id === product.id) setRestockTarget(null);
      setFeedback({ type: 'success', text: `Deleted "${product.name}".` });
    } else {
      setFeedback({ type: 'error', text: result.error });
    }

    setBusyId(null);
  };

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let stockValue = 0;

    for (const p of products) {
      totalUnits += p.quantity;
      stockValue += p.price * p.quantity;
      if (p.quantity === 0) outOfStockCount += 1;
      else if (p.quantity <= LOW_STOCK_THRESHOLD) lowStockCount += 1;
    }

    return {
      totalSkus: products.length,
      totalUnits,
      lowStockCount,
      outOfStockCount,
      stockValue,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'low' && (p.quantity === 0 || p.quantity > LOW_STOCK_THRESHOLD)) {
        return false;
      }
      if (stockFilter === 'out' && p.quantity !== 0) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q)
      );
    });
  }, [products, search, stockFilter]);

  const isBarcodeModalOpen = Boolean(barcodeTarget) || isBulkOpen;

  return (
    <>
      <div
        className={`p-4 md:p-6 max-w-7xl mx-auto space-y-6 ${
          isBarcodeModalOpen ? 'print:hidden' : ''
        }`}
      >
        {/* Header & Smart Lookup Combobox + Camera Scan */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2">
              <Package className="w-6 h-6 text-emerald-600" /> Inventory Management
            </h1>
            <p className="text-sm text-slate-500">
              Add products, scan or search items to restock quickly, and print barcodes for loose items.
            </p>
          </div>

          {/* Dedicated Barcode / Partial-Name Lookup Bar */}
          <form onSubmit={handleBarcodeScanSubmit} className="flex gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-80">
              <ScanBarcode className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={scanInputRef}
                type="text"
                value={scanInput}
                onChange={(e) => {
                  setScanInput(e.target.value);
                  setLookupDropdownOpen(true);
                  setLookupActiveIndex(0);
                }}
                onFocus={() => setLookupDropdownOpen(true)}
                onBlur={() => setTimeout(() => setLookupDropdownOpen(false), 150)}
                onKeyDown={handleLookupKeyDown}
                placeholder="Scan barcode or type name to restock..."
                autoComplete="off"
                className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-300 rounded-lg text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs"
              />

              {lookupDropdownOpen && scanInput.trim().length > 0 && (
                <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100">
                  {lookupMatches.length === 0 ? (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        prefillNewProductFromQuery(scanInput, false);
                      }}
                      className="w-full p-3 text-left text-xs text-emerald-700 hover:bg-emerald-50 font-bold flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        Add &quot;{scanInput.trim()}&quot; as new product
                      </span>
                    </button>
                  ) : (
                    lookupMatches.map((product, idx) => (
                      <button
                        key={product.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          openQuickRestock(product);
                        }}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                          idx === lookupActiveIndex ? 'bg-emerald-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 truncate">{product.name}</div>
                          {product.barcode && (
                            <div className="text-[11px] font-mono text-slate-500">
                              {product.barcode}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-extrabold text-slate-800">
                            ₹{product.price.toFixed(2)}
                          </div>
                          <div
                            className={`text-[10px] font-bold ${
                              product.quantity === 0
                                ? 'text-red-600'
                                : product.quantity <= LOW_STOCK_THRESHOLD
                                  ? 'text-amber-600'
                                  : 'text-emerald-700'
                            }`}
                          >
                            Stock: {product.quantity}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2.5 rounded-lg transition cursor-pointer shrink-0"
            >
              Lookup
            </button>

            <button
              type="button"
              onClick={() => setScanMode('lookup')}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2.5 rounded-lg transition cursor-pointer shrink-0 inline-flex items-center gap-1.5"
              title="Scan barcode using camera"
            >
              <Camera className="w-4 h-4" /> Scan
            </button>
          </form>
        </div>

        {/* Offline Banner */}
        {!isOnline && (
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs font-bold flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            Offline Mode: Viewing cached local inventory. Reconnect to add, edit, or restock items.
          </div>
        )}

        {/* Feedback Toast */}
        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <span className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              {feedback.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Quick Restock Spotlight */}
        {restockTarget && (
          <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                Quick Restock Match
              </span>
              <h3 className="text-base font-extrabold text-slate-900">
                {restockTarget.name}{' '}
                {restockTarget.barcode && (
                  <span className="text-xs font-mono font-normal text-slate-600">
                    ({restockTarget.barcode})
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Current Stock: <span className="font-bold">{restockTarget.quantity}</span> · Price: ₹
                {restockTarget.price.toFixed(2)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[1, 5, 10, 24].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={!isOnline || busyId === restockTarget.id}
                  onClick={() => handleQuickRestock(restockTarget.id, preset)}
                  className="px-3 py-2 bg-white hover:bg-emerald-600 hover:text-white border border-emerald-300 text-emerald-800 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  +{preset}
                </button>
              ))}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number.parseInt(restockQty, 10);
                  if (parsed > 0) void handleQuickRestock(restockTarget.id, parsed);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  ref={restockInputRef}
                  type="number"
                  min={1}
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-20 p-2 bg-white border border-emerald-300 rounded-lg text-xs font-bold text-center outline-none"
                />
                <button
                  type="submit"
                  disabled={!isOnline || busyId === restockTarget.id}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  Add Stock
                </button>
              </form>

              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="p-2 text-slate-500 hover:text-slate-800 cursor-pointer"
                aria-label="Close quick restock"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs font-bold text-slate-500 uppercase">Total Products</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{metrics.totalSkus}</div>
            <div className="text-xs text-slate-500">{metrics.totalUnits} total units in stock</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs font-bold text-slate-500 uppercase">Inventory Value</div>
            <div className="text-2xl font-extrabold text-blue-600 mt-1">
              ₹{metrics.stockValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </div>
            <div className="text-xs text-slate-500">At retail selling price</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs font-bold text-amber-600 uppercase">Low Stock (≤ 5)</div>
            <div className="text-2xl font-extrabold text-amber-600 mt-1">
              {metrics.lowStockCount}
            </div>
            <div className="text-xs text-slate-500">Items needing restock soon</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs font-bold text-red-600 uppercase">Out of Stock</div>
            <div className="text-2xl font-extrabold text-red-600 mt-1">
              {metrics.outOfStockCount}
            </div>
            <div className="text-xs text-slate-500">Hidden from billing screen</div>
          </div>
        </div>

        {/* Main Split: Add/Edit Form + Inventory Table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Add / Edit Product Form */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-xs p-5 h-fit">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                {editingId ? (
                  <>
                    <Pencil className="w-4 h-4 text-blue-600" /> Edit Product
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-emerald-600" /> Add New Product
                  </>
                )}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Barcode (Optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        playScanBeep(true);
                        nameInputRef.current?.focus();
                      }
                    }}
                    placeholder="Scan or type EAN / SKU"
                    className="flex-1 p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setScanMode('form')}
                    className="px-3 bg-slate-100 hover:bg-emerald-600 text-slate-700 hover:text-white border border-slate-300 rounded-lg transition cursor-pointer shrink-0 inline-flex items-center justify-center"
                    title="Scan barcode into this field"
                    aria-label="Scan barcode into form field"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Product Name *
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Tata Salt 1kg"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                    Selling Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                    Stock Qty *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="0"
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  GST Slab (%)
                </label>
                <select
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {GST_SLABS.map((slab) => (
                    <option key={slab} value={slab}>
                      {slab === 0 ? '0% (Exempt / Nil)' : `${slab}% GST`}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={submitting || !isOnline}
                className={`w-full text-white font-bold py-2.5 rounded-lg text-sm transition cursor-pointer disabled:opacity-50 ${
                  editingId
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Update Product'
                    : 'Add to Inventory'}
              </button>
            </form>
          </div>

          {/* Right: Searchable Inventory Table */}
          <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row gap-3 justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by product name or barcode..."
                  className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={bulkItems.length === 0}
                  onClick={() => setIsBulkOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 px-3 py-2 text-xs font-bold text-white transition cursor-pointer disabled:opacity-40"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Bulk Labels ({totalBulkStickers})
                </button>

                <div className="inline-flex bg-white border border-slate-300 rounded-lg p-0.5 text-xs font-bold">
                  {(
                    [
                      { key: 'all', label: 'All' },
                      { key: 'low', label: 'Low Stock' },
                      { key: 'out', label: 'Out' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStockFilter(tab.key)}
                      className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                        stockFilter === tab.key
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="p-3 w-8 text-center">Pick</th>
                    <th className="p-3">Product &amp; Barcode</th>
                    <th className="p-3 text-right">Price</th>
                    <th className="p-3 text-center">GST</th>
                    <th className="p-3 text-center">Stock</th>
                    <th className="p-3 text-center">Quick Restock</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        {products.length === 0
                          ? 'No products yet. Add your first item on the left to start billing.'
                          : 'No products match your search or stock filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((product) => {
                      const isBusy = busyId === product.id;
                      const hasBarcode = Boolean(product.barcode?.trim());
                      const isSelected = Boolean(selectedCopies[product.id]);
                      const stockBadge =
                        product.quantity === 0
                          ? 'bg-red-100 text-red-700'
                          : product.quantity <= LOW_STOCK_THRESHOLD
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-700';

                      return (
                        <tr key={product.id} className="hover:bg-slate-50">
                          <td className="p-3 text-center">
                            <input
                              type="checkbox"
                              disabled={!hasBarcode}
                              checked={isSelected}
                              onChange={() => toggleBulkSelect(product.id)}
                              title={
                                hasBarcode
                                  ? 'Include in bulk barcode print'
                                  : 'Generate a barcode first'
                              }
                              className="h-3.5 w-3.5 accent-indigo-700 cursor-pointer disabled:cursor-not-allowed"
                            />
                            {isSelected && (
                              <input
                                type="number"
                                min={1}
                                max={200}
                                value={selectedCopies[product.id]}
                                onChange={(e) =>
                                  updateBulkCopies(product.id, Number(e.target.value))
                                }
                                title="Sticker copies"
                                className="mt-1 w-11 rounded border border-slate-300 px-1 py-0.5 text-[10px] font-bold text-center"
                              />
                            )}
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-slate-800">{product.name}</div>
                            {product.barcode ? (
                              <div className="text-[11px] font-mono text-slate-500">
                                {product.barcode}
                              </div>
                            ) : (
                              <div className="text-[10px] font-semibold text-amber-600">
                                No barcode
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-right font-bold text-slate-800 whitespace-nowrap">
                            ₹{product.price.toFixed(2)}
                          </td>
                          <td className="p-3 text-center text-slate-600">{product.gstRate}%</td>
                          <td className="p-3 text-center">
                            <span className={`px-2 py-0.5 rounded font-extrabold ${stockBadge}`}>
                              {product.quantity}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center justify-center gap-1">
                              {[1, 10].map((inc) => (
                                <button
                                  key={inc}
                                  type="button"
                                  disabled={!isOnline || isBusy}
                                  onClick={() => handleQuickRestock(product.id, inc)}
                                  className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 font-bold transition cursor-pointer disabled:opacity-40"
                                  title={`Add ${inc} to stock`}
                                >
                                  +{inc}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => openQuickRestock(product)}
                                className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition cursor-pointer"
                                title="Custom restock quantity"
                              >
                                +…
                              </button>
                            </div>
                          </td>
                          <td className="p-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setBarcodeTarget({
                                    id: product.id,
                                    businessId,
                                    name: product.name,
                                    unit: 'unit',
                                    sellingPrice: product.price,
                                    barcode: product.barcode,
                                  })
                                }
                                className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded transition cursor-pointer"
                                title={hasBarcode ? 'Print / edit barcode' : 'Generate barcode'}
                              >
                                <Barcode className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(product)}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition cursor-pointer"
                                title="Edit product"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={!isOnline || isBusy}
                                onClick={() => handleDelete(product)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition cursor-pointer disabled:opacity-40"
                                title="Delete product"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Single-Shot Offline Camera Barcode Scanner */}
      <BarcodeScannerModal
        open={scanMode !== null}
        onClose={() => setScanMode(null)}
        onScan={handleCameraScan}
        continuous={false}
        title={
          scanMode === 'form'
            ? 'Scan Barcode for Product Form'
            : 'Scan Barcode to Add or Restock'
        }
      />

      {/* Single-Item Loose Barcode Generation, Save & Quick Print Modal */}
      {barcodeTarget && (
        <LooseBarcodeModal
          product={barcodeTarget}
          businessName={businessName}
          isOpen={Boolean(barcodeTarget)}
          onClose={() => setBarcodeTarget(null)}
          onSaveBarcode={handleSaveBarcode}
        />
      )}

      {/* Bulk Barcode Print-Only Sheet */}
      <BulkBarcodeSheet
        items={bulkItems}
        businessName={businessName}
        isOpen={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
      />
    </>
  );
}

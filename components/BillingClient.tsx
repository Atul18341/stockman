'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Search,
  FileText,
  Receipt,
  Percent,
  Trash2,
  ScanBarcode,
  Plus,
  Minus,
  QrCode,
} from 'lucide-react';
import { db, type LocalBusiness, type LocalProduct } from '@/lib/offlineDb';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { showLocalNotification } from '@/lib/localNotify';
import BarcodeScannerModal from '@/components/BarcodeScannerModal';
import UpiQrModal from './UpiQRModal';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { playScanBeep } from '@/lib/scannerAudio';

const REFRESH_AFTER_PRINT_KEY = 'stockman_refresh_billing';
const LOW_STOCK_THRESHOLD = 5;

type SessionUser = {
  id: number;
  name: string;
  role: string;
  businessId: number;
};

type CartItem = LocalProduct & { qty: number };

type BillingClientProps = {
  initialUser?: SessionUser | null;
  initialBusiness?: LocalBusiness | null;
  initialProducts: LocalProduct[];
  initialIsGstRegistered: boolean;
  isOfflineBoot?: boolean;
};

// Works on both HTTPS/localhost and plain HTTP local LAN IPs (e.g. shop tablets)
function generateClientOrderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Converts /uploads/... images to base64 Data URLs so receipts print with logo & signature offline
async function cacheImageAsDataUrl(url?: string | null): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return url;
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : url);
      reader.onerror = () => resolve(url);
      reader.readAsDataURL(blob);
    });
  } catch {
    return url;
  }
}

export default function BillingClient({
  initialBusiness = null,
  initialProducts,
  initialIsGstRegistered,
  isOfflineBoot = false,
}: BillingClientProps) {
  const router = useRouter();
  const { flushQueue } = useOfflineSync();

  const searchInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<LocalProduct | null>(null);
  const [qty, setQty] = useState(1);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [upiQrOpen, setUpiQrOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const cartRef = useRef<CartItem[]>(cart);
  cartRef.current = cart;

  const [isGstOn, setIsGstOn] = useState(initialIsGstRegistered);
  const [gstTouched, setGstTouched] = useState(false);
  const [isDiscountOn, setIsDiscountOn] = useState(false);
  const [discountPercent, setDiscountPercent] = useState<number>(0);

  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [phoneError, setPhoneError] = useState(false);
  const [customerGst, setCustomerGst] = useState('');
  const [saving, setSaving] = useState(false);

  // 0. Refresh page cleanly when returning from /print (via "New Bill" link or browser Back/bfcache)
  useEffect(() => {
    const checkAndRefresh = () => {
      try {
        if (sessionStorage.getItem(REFRESH_AFTER_PRINT_KEY) === '1') {
          sessionStorage.removeItem(REFRESH_AFTER_PRINT_KEY);
          window.location.reload();
        }
      } catch {
        // Ignore storage errors in restricted browser modes
      }
    };

    checkAndRefresh();

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        checkAndRefresh();
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  // 1. Hydrate IndexedDB products from PostgreSQL on online boot without losing pending local deductions
  useEffect(() => {
    if (isOfflineBoot || initialProducts.length === 0) return;

    let cancelled = false;
    (async () => {
      const pendingOrders = await db.orders.where('syncStatus').equals('pending').toArray();
      const pendingQtyByProduct = new Map<number, number>();

      for (const order of pendingOrders) {
        for (const item of order.items) {
          pendingQtyByProduct.set(item.id, (pendingQtyByProduct.get(item.id) ?? 0) + item.qty);
        }
      }

      const adjustedProducts = initialProducts.map((p) => ({
        ...p,
        quantity: Math.max(0, p.quantity - (pendingQtyByProduct.get(p.id) ?? 0)),
      }));

      if (cancelled) return;
      await db.transaction('rw', db.products, async () => {
        await db.products.clear();
        await db.products.bulkPut(adjustedProducts);
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [initialProducts, isOfflineBoot]);

  // 2. Hydrate IndexedDB business profile (including cached logo/signature) on online boot
  useEffect(() => {
    if (isOfflineBoot || !initialBusiness) return;

    let cancelled = false;
    (async () => {
      const [logoDataUrl, sigDataUrl] = await Promise.all([
        cacheImageAsDataUrl(initialBusiness.logoImage),
        cacheImageAsDataUrl(initialBusiness.signatureImage),
      ]);

      if (cancelled) return;
      await db.business.put({
        ...initialBusiness,
        logoImage: logoDataUrl,
        signatureImage: sigDataUrl,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [initialBusiness, isOfflineBoot]);

  // 3. Read live catalog & business config from IndexedDB (0ms offline access)
  const localProducts = useLiveQuery(
    () => db.products.filter((p) => p.quantity > 0).toArray(),
    [],
    initialProducts
  );
  const localBusiness = useLiveQuery(() => db.business.toCollection().first(), []);
  const activeBusiness = localBusiness ?? initialBusiness;

  const products = localProducts.length > 0 ? localProducts : initialProducts;
  const isGstRegistered = initialIsGstRegistered || Boolean(localBusiness?.gstin);

  // Sync default GST toggle after offline boot once IndexedDB resolves business profile
  useEffect(() => {
    if (!gstTouched && localBusiness) {
      setIsGstOn(Boolean(localBusiness.gstin));
    }
  }, [localBusiness, gstTouched]);

  // Unified cart addition with stock validation (shared across typing, USB gun, and camera)
  const addProductToCart = (product: LocalProduct, addQty = 1): boolean => {
    if (addQty < 1) return false;

    const currentCart = cartRef.current;
    const existing = currentCart.find((i) => i.id === product.id);
    const nextQty = (existing?.qty ?? 0) + addQty;

    if (nextQty > product.quantity) {
      playScanBeep(false);
      setScanFeedback({
        tone: 'error',
        text: `Only ${product.quantity} unit(s) of "${product.name}" in stock.`,
      });
      return false;
    }

    const updatedCart = existing
      ? currentCart.map((i) => (i.id === product.id ? { ...i, qty: i.qty + addQty } : i))
      : [...currentCart, { ...product, qty: addQty }];

    cartRef.current = updatedCart;
    setCart(updatedCart);
    setScanFeedback({
      tone: 'success',
      text: `Added ${product.name} (Qty: ${nextQty}) — ₹${product.price}`,
    });
    return true;
  };

  // Inline - / + quantity adjustment synced with cartRef and live stock
  const updateCartItemQty = (productId: number, delta: number) => {
    const currentCart = cartRef.current;
    const target = currentCart.find((i) => i.id === productId);
    if (!target) return;

    const nextQty = target.qty + delta;
    if (nextQty < 1) return;

    const liveStock = products.find((p) => p.id === productId)?.quantity ?? target.quantity;
    if (nextQty > liveStock) {
      playScanBeep(false);
      setScanFeedback({
        tone: 'error',
        text: `Only ${liveStock} unit(s) of "${target.name}" in stock.`,
      });
      return;
    }

    const updatedCart = currentCart.map((i) =>
      i.id === productId ? { ...i, qty: nextQty } : i
    );
    cartRef.current = updatedCart;
    setCart(updatedCart);
  };

  const removeCartItem = (productId: number) => {
    const updatedCart = cartRef.current.filter((i) => i.id !== productId);
    cartRef.current = updatedCart;
    setCart(updatedCart);
  };

  // Reused by BarcodeScannerModal and global USB/Bluetooth scanner hook
  const handleScannedBarcode = (code: string) => {
    const cleaned = code.trim().toLowerCase();
    const match = products.find(
      (p) => p.barcode && p.barcode.toLowerCase() === cleaned
    );

    if (!match) {
      playScanBeep(false);
      setScanFeedback({
        tone: 'error',
        text: `Barcode "${code}" not found in inventory.`,
      });
      return;
    }

    addProductToCart(match, 1);
  };

  // Global USB / Bluetooth barcode gun listener (works even when search box isn't focused)
  useBarcodeScanner(
    (code) => {
      playScanBeep(true);
      handleScannedBarcode(code);
    },
    { enabled: !scannerOpen }
  );

  // Ranked partial-match suggestions for typing or barcode entry
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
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
  }, [products, search]);

  const handleSearchChange = (val: string) => {
    setSearch(val);
    setDropdownOpen(true);
    setActiveIndex(0);

    const cleaned = val.trim().toLowerCase();
    const exactMatch =
      products.find(
        (p) =>
          p.name.toLowerCase() === cleaned ||
          (p.barcode && p.barcode.toLowerCase() === cleaned)
      ) ?? null;

    setSelectedProduct(exactMatch);
  };

  const selectSuggestion = (product: LocalProduct) => {
    setSelectedProduct(product);
    setSearch(product.name);
    setDropdownOpen(false);
    setTimeout(() => qtyInputRef.current?.select(), 0);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setDropdownOpen(true);
      setActiveIndex((prev) =>
        filteredProducts.length > 0 ? (prev + 1) % filteredProducts.length : 0
      );
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredProducts.length > 0
          ? (prev - 1 + filteredProducts.length) % filteredProducts.length
          : 0
      );
      return;
    }

    if (e.key === 'Escape') {
      setDropdownOpen(false);
      return;
    }

    if (e.key === 'Enter') {
      const cleaned = search.trim().toLowerCase();
      if (!cleaned) return;

      // 1. Exact barcode match (USB gun scanned directly into search box) -> instant add
      const barcodeMatch = products.find(
        (p) => p.barcode && p.barcode.toLowerCase() === cleaned
      );
      if (barcodeMatch) {
        e.preventDefault();
        playScanBeep(true);
        if (addProductToCart(barcodeMatch, 1)) {
          setSearch('');
          setSelectedProduct(null);
          setDropdownOpen(false);
        }
        return;
      }

      // 2. Typed search with dropdown open -> pick highlighted item & jump to Qty
      if (dropdownOpen && filteredProducts.length > 0) {
        e.preventDefault();
        const chosen = filteredProducts[activeIndex] ?? filteredProducts[0];
        selectSuggestion(chosen);
        return;
      }

      // 3. No matches (e.g. unknown barcode) -> alert & highlight text so next scan overwrites it
      if (filteredProducts.length === 0) {
        e.preventDefault();
        playScanBeep(false);
        setScanFeedback({
          tone: 'error',
          text: `No in-stock product found for "${search.trim()}".`,
        });
        searchInputRef.current?.select();
      }
    }
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const target = selectedProduct ?? filteredProducts[0] ?? null;
    if (!target) {
      setScanFeedback({ tone: 'error', text: 'Select a valid product first.' });
      return;
    }

    const parsedQty = Math.max(1, Number.parseInt(String(qty), 10) || 1);
    if (addProductToCart(target, parsedQty)) {
      setSearch('');
      setSelectedProduct(null);
      setQty(1);
      setDropdownOpen(false);
      searchInputRef.current?.focus();
    }
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let totalCgst = 0;
    let totalSgst = 0;

    cart.forEach((item) => {
      const base = item.price * item.qty;
      if (isGstOn && item.gstRate > 0) {
        const tax = base * (item.gstRate / 100);
        totalCgst += tax / 2;
        totalSgst += tax / 2;
      }
      subtotal += base;
    });

    let grandTotal = subtotal + totalCgst + totalSgst;
    let discountAmount = 0;
    const safePercent = isDiscountOn ? Math.min(Math.max(discountPercent || 0, 0), 100) : 0;

    if (isDiscountOn && safePercent > 0) {
      discountAmount = grandTotal * (safePercent / 100);
    }
    grandTotal = Math.max(0, grandTotal - discountAmount);

    return { subtotal, totalCgst, totalSgst, discountAmount, safePercent, grandTotal };
  }, [cart, isGstOn, isDiscountOn, discountPercent]);

  // 4. Instant Offline-First Checkout: Validate Mobile -> Write to IndexedDB -> Notify/Sync -> Print
  const handleCheckout = async () => {
    if (cart.length === 0) {
      playScanBeep(false);
      setScanFeedback({ tone: 'error', text: 'Cart is empty! Add at least one item.' });
      return;
    }

    const cleanedPhone = customerPhone.replace(/\D/g, '');
    if (cleanedPhone.length !== 10) {
      playScanBeep(false);
      setPhoneError(true);
      setScanFeedback({
        tone: 'error',
        text: 'Enter a valid 10-digit customer mobile number before printing.',
      });
      phoneInputRef.current?.focus();
      return;
    }

    setPhoneError(false);
    setSaving(true);

    try {
      const clientOrderId = generateClientOrderId();
      const orderItems = cart.map((i) => ({
        id: i.id,
        name: i.name,
        price: i.price,
        gstRate: i.gstRate,
        qty: i.qty,
      }));
      const lowStockCrossed: { name: string; quantity: number }[] = [];

      await db.transaction('rw', db.orders, db.products, async () => {
        await db.orders.add({
          clientOrderId,
          items: orderItems,
          isGstOn,
          customerName: customerName.trim() || 'Cash Customer',
          customerPhone: cleanedPhone,
          customerGst: customerGst.trim().toUpperCase(),
          paymentMethod,
          discountPercent: totals.safePercent,
          discountAmount: totals.discountAmount,
          totalAmount: totals.grandTotal,
          offlineCreatedAt: new Date().toISOString(),
          syncStatus: 'pending',
        });

        for (const item of orderItems) {
          const existing = await db.products.get(item.id);
          if (existing) {
            const nextQty = Math.max(0, existing.quantity - item.qty);
            await db.products.update(item.id, {
              quantity: nextQty,
            });

            if (
              (existing.quantity > LOW_STOCK_THRESHOLD && nextQty <= LOW_STOCK_THRESHOLD) ||
              (existing.quantity > 0 && nextQty === 0)
            ) {
              lowStockCrossed.push({ name: existing.name, quantity: nextQty });
            }
          }
        }
      });

      // Alert counter immediately when offline and an item crosses the low-stock threshold
      if (typeof navigator !== 'undefined' && !navigator.onLine && lowStockCrossed.length > 0) {
        const preview = lowStockCrossed
          .slice(0, 3)
          .map((p) => `${p.name} (${p.quantity} left)`)
          .join(', ');
        const extra = lowStockCrossed.length - 3;

        void showLocalNotification({
          title:
            lowStockCrossed.length === 1
              ? `Low Stock (Offline): ${lowStockCrossed[0].name}`
              : `Low Stock Warning (${lowStockCrossed.length} items)`,
          body:
            extra > 0
              ? `${preview}, and ${extra} more item(s) running low.`
              : `${preview} — restock soon.`,
          url: '/products',
          tag: 'stockman-local-low-stock',
        });
      }

      // Mark billing screen to refresh cleanly upon returning from /print
      try {
        sessionStorage.setItem(REFRESH_AFTER_PRINT_KEY, '1');
      } catch {
        // Ignore storage errors
      }

      // Fire background sync without blocking the receipt screen
      void flushQueue();

      // Open local offline receipt immediately
      router.push(`/print?id=${encodeURIComponent(clientOrderId)}`);
    } catch (err) {
      console.error('Offline checkout error:', err);
      alert('Failed to save bill locally. Please check browser storage permissions.');
      setSaving(false);
    }
  };

  return (
    <div className="p-3 sm:p-4 lg:h-full">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-full">
        {/* LEFT PANEL: Product Search & Scanner */}
        <div className="lg:col-span-5 flex flex-col bg-white rounded-xl shadow border border-slate-200 lg:h-full lg:overflow-hidden">
          <div className="p-3 bg-slate-800 text-white font-bold flex items-center justify-between text-sm gap-2 rounded-t-xl shrink-0">
            <span className="flex items-center gap-2 min-w-0">
              <Search className="w-4 h-4 shrink-0" />
              <span className="truncate">Find Product</span>
              <span className="text-[11px] font-normal text-slate-300 shrink-0">
                ({products.length} in stock)
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setScanFeedback(null);
                setScannerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-2.5 py-1 rounded-lg transition cursor-pointer shrink-0"
            >
              <ScanBarcode className="w-3.5 h-3.5" /> Camera Scan
            </button>
          </div>

          <div className="p-4 lg:flex-1 lg:overflow-y-auto">
            {scanFeedback && (
              <div
                className={`mb-3 px-3 py-2 rounded-lg text-xs font-bold ${
                  scanFeedback.tone === 'success'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {scanFeedback.text}
              </div>
            )}

            <form onSubmit={handleAddItem} className="space-y-4">
              <div className="relative">
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Product Name or Barcode
                </label>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onFocus={() => setDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setDropdownOpen(false), 150)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Type product name or scan barcode..."
                  autoComplete="off"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                />

                {dropdownOpen && search.trim().length > 0 && (
                  <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {filteredProducts.length === 0 ? (
                      <div className="p-3 text-xs text-slate-400 text-center">
                        No matching products in stock.
                      </div>
                    ) : (
                      filteredProducts.map((product, idx) => (
                        <button
                          key={product.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectSuggestion(product);
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                            idx === activeIndex ? 'bg-emerald-50' : 'hover:bg-slate-50'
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
                            <div className="font-extrabold text-emerald-700">
                              ₹{product.price.toFixed(2)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Stock: {product.quantity}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Price</label>
                  <input
                    type="number"
                    value={selectedProduct?.price ?? ''}
                    readOnly
                    className="w-full p-2.5 bg-slate-100 rounded font-bold text-slate-600 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Qty</label>
                  <input
                    ref={qtyInputRef}
                    type="number"
                    min={1}
                    max={selectedProduct?.quantity}
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value) || 1)}
                    className="w-full p-2.5 border border-slate-300 rounded text-center font-bold text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full bg-blue-600 text-white font-bold py-2.5 rounded-lg hover:bg-blue-700 text-sm transition cursor-pointer"
              >
                ADD ITEM
              </button>
            </form>
          </div>
        </div>

        {/* RIGHT PANEL: Cart & Compact Totals */}
        <div className="lg:col-span-7 flex flex-col bg-white rounded-xl shadow border border-slate-200 overflow-hidden lg:h-full">
          {/* Header */}
          <div className="p-3 bg-slate-100 border-b border-slate-200 flex justify-between items-center gap-2 shrink-0">
            <h2 className="font-bold text-slate-700 text-sm flex items-center gap-2">
              {isGstOn ? (
                <FileText className="w-4 h-4 shrink-0" />
              ) : (
                <Receipt className="w-4 h-4 shrink-0" />
              )}
              <span>{isGstOn ? 'Tax Invoice' : 'Estimate / Receipt'}</span>
              {cart.length > 0 && (
                <span className="text-[11px] font-bold bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded-full">
                  {cart.reduce((sum, item) => sum + item.qty, 0)}
                </span>
              )}
            </h2>

            {isGstRegistered ? (
              <label className="flex items-center gap-2 cursor-pointer shrink-0">
                <span className="text-xs font-bold text-slate-500 uppercase">GST Bill:</span>
                <input
                  type="checkbox"
                  checked={isGstOn}
                  onChange={(e) => {
                    setGstTouched(true);
                    setIsGstOn(e.target.checked);
                  }}
                  className="w-4 h-4 accent-emerald-600 cursor-pointer"
                />
              </label>
            ) : (
              <span className="text-xs text-slate-400 font-medium bg-slate-200 px-2 py-0.5 rounded shrink-0">
                Simple Mode
              </span>
            )}
          </div>

          {/* Cart Table */}
          <div className="min-h-[220px] max-h-[45vh] lg:max-h-none lg:flex-1 overflow-y-auto overflow-x-auto p-2">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 sticky top-0 text-xs">
                <tr>
                  <th className="p-2">Item</th>
                  <th className="p-2 text-center">Qty</th>
                  <th className="p-2 text-right">Price</th>
                  <th className="p-2 text-right">Total</th>
                  <th className="p-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cart.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-xs text-slate-400">
                      No items added yet. Search or scan a product above to build this bill.
                    </td>
                  </tr>
                ) : (
                  cart.map((item) => {
                    const maxStock =
                      products.find((p) => p.id === item.id)?.quantity ?? item.quantity;
                    const base = item.price * item.qty;
                    const tax = isGstOn && item.gstRate > 0 ? base * (item.gstRate / 100) : 0;

                    return (
                      <tr key={item.id} className="hover:bg-blue-50/50">
                        <td className="p-2">
                          <div className="font-bold text-slate-700">{item.name}</div>
                          {isGstOn && item.gstRate > 0 && (
                            <div className="text-[10px] text-red-500 font-bold">
                              GST {item.gstRate}% included
                            </div>
                          )}
                        </td>
                        <td className="p-2 text-center">
                          <div className="inline-flex items-center gap-1 bg-slate-100 rounded-lg p-0.5 border border-slate-200">
                            <button
                              type="button"
                              onClick={() => updateCartItemQty(item.id, -1)}
                              disabled={item.qty <= 1}
                              className="w-6 h-6 inline-flex items-center justify-center rounded bg-white text-slate-700 hover:bg-slate-200 disabled:opacity-40 disabled:hover:bg-white transition cursor-pointer touch-manipulation"
                              aria-label={`Decrease quantity of ${item.name}`}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="min-w-[1.5rem] text-center font-bold text-xs text-slate-800">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartItemQty(item.id, 1)}
                              disabled={item.qty >= maxStock}
                              className="w-6 h-6 inline-flex items-center justify-center rounded bg-white text-slate-700 hover:bg-emerald-600 hover:text-white disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-slate-700 transition cursor-pointer touch-manipulation"
                              aria-label={`Increase quantity of ${item.name}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="p-2 text-right text-slate-500 whitespace-nowrap">
                          ₹{item.price}
                        </td>
                        <td className="p-2 text-right font-bold text-slate-800 whitespace-nowrap">
                          ₹{(base + tax).toFixed(2)}
                        </td>
                        <td className="p-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeCartItem(item.id)}
                            className="text-red-400 hover:text-red-600 cursor-pointer p-1"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Compact Totals Box */}
          <div className="bg-slate-50 p-3 shrink-0 border-t border-slate-200">
            {/* Compact Discount Toggle */}
            <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-200 gap-2">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isDiscountOn}
                  onChange={(e) => {
                    setIsDiscountOn(e.target.checked);
                    if (!e.target.checked) setDiscountPercent(0);
                  }}
                  className="w-4 h-4 accent-emerald-600 cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1">
                  <Percent className="w-3 h-3 text-emerald-500" /> Discount
                </span>
              </label>

              {isDiscountOn && (
                <div className="relative w-20">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={discountPercent || ''}
                    onChange={(e) => setDiscountPercent(Number(e.target.value))}
                    placeholder="0"
                    className="w-full p-1 pr-5 border border-slate-300 rounded outline-none focus:ring-1 focus:ring-emerald-500 text-xs font-bold text-emerald-600 text-right bg-white"
                  />
                  <span className="absolute right-1.5 top-1 text-xs font-bold text-slate-400">%</span>
                </div>
              )}
            </div>

            {/* Math Breakdown */}
            <div className="space-y-0.5 mb-2">
              <div className="flex justify-between text-xs">
                <span className="font-bold text-slate-600">Taxable Amount:</span>
                <span className="font-bold text-slate-800">₹{totals.subtotal.toFixed(2)}</span>
              </div>
              {isGstOn && totals.totalCgst + totals.totalSgst > 0 && (
                <>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Total CGST:</span>
                    <span>+ ₹{totals.totalCgst.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Total SGST:</span>
                    <span>+ ₹{totals.totalSgst.toFixed(2)}</span>
                  </div>
                </>
              )}
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-[11px] text-emerald-600 font-bold">
                  <span>Discount Applied ({totals.safePercent}%):</span>
                  <span>- ₹{totals.discountAmount.toFixed(2)}</span>
                </div>
              )}
            </div>

            <div className="flex justify-between items-center border-t border-slate-300 pt-1.5 mb-2 gap-2">
              <span className="text-sm font-extrabold text-slate-900">Grand Total:</span>
              <div className="flex items-center gap-2">
                {paymentMethod === 'UPI' && totals.grandTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => setUpiQrOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg transition cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-emerald-400" /> Show UPI QR
                  </button>
                )}
                <span className="text-lg font-extrabold text-blue-600">
                  ₹{totals.grandTotal.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Compact Payment & Print Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="p-2 border border-slate-300 rounded text-xs font-bold bg-white outline-none"
              >
                <option>Cash</option>
                <option>UPI</option>
                <option>Card</option>
                <option>Credit</option>
              </select>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer Name"
                className="p-2 border border-slate-300 rounded text-xs bg-white outline-none"
              />
              <input
                ref={phoneInputRef}
                type="tel"
                inputMode="numeric"
                required
                maxLength={10}
                value={customerPhone}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                  setCustomerPhone(digits);
                  if (phoneError && digits.length === 10) setPhoneError(false);
                }}
                placeholder="Mobile No *"
                aria-invalid={phoneError}
                className={`p-2 border rounded text-xs bg-white outline-none ${
                  phoneError
                    ? 'border-red-500 ring-1 ring-red-500'
                    : 'border-slate-300 focus:border-emerald-500'
                }`}
              />
              <input
                type="text"
                maxLength={15}
                value={customerGst}
                onChange={(e) => setCustomerGst(e.target.value.toUpperCase())}
                placeholder="GSTIN (Opt)"
                className="p-2 border border-slate-300 rounded text-xs bg-white uppercase outline-none"
              />
              <button
                type="button"
                onClick={handleCheckout}
                disabled={saving}
                className="col-span-2 lg:col-span-1 bg-emerald-600 text-white font-bold rounded hover:bg-emerald-700 shadow py-2.5 lg:py-2 text-xs transition disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'SAVING...' : 'PRINT'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Continuous Offline Camera Barcode Scanner */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScannedBarcode}
        continuous
        title="Scan Product to Cart"
        feedbackText={scanFeedback?.text ?? null}
        feedbackTone={scanFeedback?.tone ?? 'success'}
      />

      {/* Offline UPI Payment QR Modal */}
      <UpiQrModal
        open={upiQrOpen}
        onClose={() => setUpiQrOpen(false)}
        upiId={(activeBusiness as { upiId?: string | null } | null)?.upiId}
        businessName={activeBusiness?.name}
        amount={totals.grandTotal}
        onConfirmAndPrint={handleCheckout}
        saving={saving}
      />
    </div>
  );
}
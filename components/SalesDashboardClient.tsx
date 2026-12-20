'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IndianRupee,
  Receipt,
  Search,
  Printer,
  Download,
  Calendar,
  FileText,
  TrendingUp,
  AlertTriangle,
  ArrowRight,
  FileSpreadsheet,
} from 'lucide-react';

export type DashboardOrder = {
  id: number;
  clientOrderId: string;
  customerName: string;
  customerPhone: string | null;
  customerGst: string | null;
  paymentMethod: string;
  isGst: boolean;
  taxableAmount: number;
  gstAmount: number;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
  itemCount: number;
  cashierName: string;
  createdAt: string;
};

const RANGE_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: '90d', label: '90 Days' },
  { key: 'all', label: 'All Time' },
];

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function toIstDateKey(isoString: string): string {
  const ist = new Date(new Date(isoString).getTime() + 5.5 * 60 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatIstDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return `${d} ${MONTHS_SHORT[Number(m) - 1] ?? m} ${y}`;
}

function formatIstDateTime(isoString: string): string {
  const ist = new Date(new Date(isoString).getTime() + 5.5 * 60 * 60 * 1000);
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const month = MONTHS_SHORT[ist.getUTCMonth()];
  let hours = ist.getUTCHours();
  const minutes = String(ist.getUTCMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  return `${day} ${month}, ${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export default function SalesDashboardClient({
  orders,
  activeRange,
  missingProfileFields = [],
  serverTodayKey,
}: {
  orders: DashboardOrder[];
  activeRange: string;
  missingProfileFields?: string[];
  serverTodayKey: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [billType, setBillType] = useState<'all' | 'gst' | 'estimate'>('all');
  const [paymentFilter, setPaymentFilter] = useState('All');

  const todayKey = serverTodayKey;

  // Filter invoice history client-side for instant search
  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (billType === 'gst' && !order.isGst) return false;
      if (billType === 'estimate' && order.isGst) return false;
      if (paymentFilter !== 'All' && order.paymentMethod !== paymentFilter) {
        return false;
      }
      if (!q) return true;

      const invNo = `inv-${String(order.id).padStart(5, '0')}`;
      return (
        invNo.includes(q) ||
        String(order.id).includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        (order.customerPhone ?? '').toLowerCase().includes(q) ||
        (order.customerGst ?? '').toLowerCase().includes(q) ||
        order.cashierName.toLowerCase().includes(q)
      );
    });
  }, [orders, query, billType, paymentFilter]);

  // Compute KPI metrics + Daily Revenue aggregation
  const stats = useMemo(() => {
    let todayRevenue = 0;
    let todayBills = 0;
    let totalRevenue = 0;
    let totalGst = 0;
    let totalDiscount = 0;
    let gstBillCount = 0;

    const paymentTotals: Record<string, number> = {
      Cash: 0,
      UPI: 0,
      Card: 0,
      Credit: 0,
    };

    const dailyMap = new Map<
      string,
      { dateKey: string; revenue: number; gst: number; bills: number }
    >();

    for (const order of filteredOrders) {
      const dateKey = toIstDateKey(order.createdAt);

      totalRevenue += order.totalAmount;
      totalGst += order.gstAmount;
      totalDiscount += order.discountAmount;
      if (order.isGst) gstBillCount += 1;

      if (dateKey === todayKey) {
        todayRevenue += order.totalAmount;
        todayBills += 1;
      }

      paymentTotals[order.paymentMethod] =
        (paymentTotals[order.paymentMethod] ?? 0) + order.totalAmount;

      const day = dailyMap.get(dateKey) ?? {
        dateKey,
        revenue: 0,
        gst: 0,
        bills: 0,
      };
      day.revenue += order.totalAmount;
      day.gst += order.gstAmount;
      day.bills += 1;
      dailyMap.set(dateKey, day);
    }

    const dailyBreakdown = Array.from(dailyMap.values()).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey)
    );
    const maxDailyRevenue = Math.max(
      1,
      ...dailyBreakdown.map((d) => d.revenue)
    );

    return {
      todayRevenue,
      todayBills,
      totalRevenue,
      totalGst,
      totalDiscount,
      gstBillCount,
      paymentTotals,
      dailyBreakdown,
      maxDailyRevenue,
    };
  }, [filteredOrders, todayKey]);

  // Export filtered invoices to CSV (ready for GSTR-1 / Excel)
  const handleExportCsv = () => {
    if (filteredOrders.length === 0) return;

    const headers = [
      'Invoice No',
      'Date (IST)',
      'Customer Name',
      'Phone',
      'Customer GSTIN',
      'Type',
      'Payment',
      'Cashier',
      'Taxable (INR)',
      'CGST (INR)',
      'SGST (INR)',
      'Total GST (INR)',
      'Discount (INR)',
      'Grand Total (INR)',
    ];

    const escapeCsv = (val: string | number | null) =>
      `"${String(val ?? '').replace(/"/g, '""')}"`;

    const rows = filteredOrders.map((o) => [
      `INV-${String(o.id).padStart(5, '0')}`,
      formatIstDateTime(o.createdAt),
      o.customerName,
      o.customerPhone ?? '',
      o.customerGst ?? '',
      o.isGst ? 'Tax Invoice' : 'Estimate',
      o.paymentMethod,
      o.cashierName,
      o.taxableAmount.toFixed(2),
      (o.gstAmount / 2).toFixed(2),
      (o.gstAmount / 2).toFixed(2),
      o.gstAmount.toFixed(2),
      o.discountAmount.toFixed(2),
      o.totalAmount.toFixed(2),
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stockman-sales-${activeRange}-${todayKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Right Subscription Bill Buttons */}
      <div className="flex flex-wrap justify-end items-center gap-3">
        <Link
          href="/subscription-bill"
          title="View & Download Stockman SaaS Subscription Bill"
          className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold px-3.5 py-2.5 rounded-lg shadow-xs transition"
        >
          <FileSpreadsheet className="w-4 h-4 text-indigo-600" /> My Plan
        </Link>
        <Link
          href="/subscription-bill"
          title="View & Download Stockman SaaS Subscription Bill"
          className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold px-3.5 py-2.5 rounded-lg shadow-xs transition"
        >
          <FileSpreadsheet className="w-4 h-4 text-indigo-600" /> My Subscription Bill
        </Link>
      </div>

      {/* Header & Range Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800">
            Sales Dashboard
          </h1>
          <p className="text-sm text-slate-500">
            Monitor daily revenue, GST liability, and synced invoice history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-slate-200 rounded-lg p-1 shadow-xs">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => router.push(`/dashboard?range=${opt.key}`)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                  activeRange === opt.key
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2.5 rounded-lg shadow-xs transition disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* Incomplete Business Profile Reminder */}
      {missingProfileFields.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900">
                Complete your business profile before printing receipts
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Missing:{' '}
                <span className="font-semibold">
                  {missingProfileFields.join(', ')}
                </span>
                . Add your store details (and optional GSTIN, logo, or signature) in Settings.
              </p>
            </div>
          </div>

          <Link
            href="/settings"
            className="inline-flex items-center justify-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-4 py-2 rounded-lg shrink-0 transition"
          >
            Setup Profile <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Today's Revenue */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
            <span>Today&apos;s Revenue</span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {formatInr(stats.todayRevenue)}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {stats.todayBills} bill{stats.todayBills === 1 ? '' : 's'} today
          </p>
        </div>

        {/* Period Total Revenue */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
            <span>Filtered Revenue</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-blue-600 mt-2">
            {formatInr(stats.totalRevenue)}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {filteredOrders.length} bills · Discounts:{' '}
            {formatInr(stats.totalDiscount)}
          </p>
        </div>

        {/* Total GST Collected */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
            <span>Total GST Collected</span>
            <FileText className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-extrabold text-purple-700 mt-2">
            {formatInr(stats.totalGst)}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            CGST {formatInr(stats.totalGst / 2)} · SGST{' '}
            {formatInr(stats.totalGst / 2)} ({stats.gstBillCount} GST bills)
          </p>
        </div>

        {/* Payment Split */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase mb-2">
            <span>Payment Split</span>
            <Receipt className="w-4 h-4 text-amber-600" />
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {Object.entries(stats.paymentTotals).map(([method, amt]) => (
              <div key={method} className="flex justify-between">
                <span className="text-slate-500 font-medium">{method}:</span>
                <span className="font-bold text-slate-800">
                  ₹{amt.toFixed(0)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Daily Revenue Breakdown */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-bold text-slate-700 text-sm flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-500" /> Daily Revenue
            Breakdown
          </h2>
          <span className="text-xs text-slate-500">
            Showing {stats.dailyBreakdown.length} active day(s)
          </span>
        </div>

        {stats.dailyBreakdown.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-400">
            No sales recorded for the selected filters.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {stats.dailyBreakdown.map((day) => {
              const barWidth = Math.max(
                4,
                Math.round((day.revenue / stats.maxDailyRevenue) * 100)
              );
              const labelDate = formatIstDateLabel(day.dateKey);

              return (
                <div
                  key={day.dateKey}
                  className="px-5 py-3 grid grid-cols-12 items-center gap-3 text-xs hover:bg-slate-50"
                >
                  <div className="col-span-4 sm:col-span-3 font-bold text-slate-700">
                    {labelDate}
                    {day.dateKey === todayKey && (
                      <span className="ml-1.5 text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded uppercase">
                        Today
                      </span>
                    )}
                  </div>
                  <div className="hidden sm:block sm:col-span-4">
                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                  <div className="col-span-2 text-right text-slate-500">
                    {day.bills} bill{day.bills === 1 ? '' : 's'}
                  </div>
                  <div className="col-span-3 sm:col-span-1 text-right text-purple-700 font-semibold">
                    GST ₹{day.gst.toFixed(0)}
                  </div>
                  <div className="col-span-3 sm:col-span-2 text-right font-extrabold text-slate-900">
                    {formatInr(day.revenue)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Searchable Invoice History */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row gap-3 justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Invoice #, Customer, Phone, GSTIN, or Cashier..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={billType}
              onChange={(e) =>
                setBillType(e.target.value as 'all' | 'gst' | 'estimate')
              }
              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 outline-none"
            >
              <option value="all">All Bill Types</option>
              <option value="gst">GST Tax Invoices</option>
              <option value="estimate">Estimates Only</option>
            </select>

            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 outline-none"
            >
              <option value="All">All Payments</option>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
              <option value="Credit">Credit</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="p-3">Invoice #</th>
                <th className="p-3">Date &amp; Time</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Cashier</th>
                <th className="p-3">Mode</th>
                <th className="p-3">Type</th>
                <th className="p-3 text-right">GST</th>
                <th className="p-3 text-right">Total</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    No matching invoices found.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-slate-800">
                      #INV-{String(order.id).padStart(5, '0')}
                    </td>
                    <td className="p-3 text-slate-600 whitespace-nowrap">
                      {formatIstDateTime(order.createdAt)}
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-800">
                        {order.customerName}
                      </div>
                      {(order.customerPhone || order.customerGst) && (
                        <div className="text-[11px] text-slate-500">
                          {order.customerPhone}
                          {order.customerPhone && order.customerGst ? ' · ' : ''}
                          {order.customerGst}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-slate-600">{order.cashierName}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                        {order.paymentMethod}
                      </span>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded font-bold ${
                          order.isGst
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {order.isGst ? 'GST' : 'Est'}
                      </span>
                    </td>
                    <td className="p-3 text-right text-purple-700 font-semibold">
                      {order.gstAmount > 0 ? formatInr(order.gstAmount) : '-'}
                    </td>
                    <td className="p-3 text-right font-extrabold text-slate-900">
                      {formatInr(order.totalAmount)}
                    </td>
                    <td className="p-3 text-right">
                      <Link
                        href={`/print?id=${order.clientOrderId}`}
                        className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-bold bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded transition"
                      >
                        <Printer className="w-3.5 h-3.5" /> Print
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}


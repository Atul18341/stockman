import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import PrintButton from '@/components/PrintButton';

export default async function PrintInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await prisma.order.findUnique({
    where: { id: Number(id) },
    include: { business: true, items: true },
  });

  if (!order) return notFound();

  const biz = order.business;
  const isGstBill = order.isGst;

  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;

  return (
    <div className="bg-slate-100 min-h-screen p-4 md:p-8 font-sans text-slate-900 print:bg-white print:p-0">
      {/* Action Bar */}
      <div className="max-w-4xl mx-auto mb-4 flex justify-between items-center print:hidden">
        <Link
          href="/billing"
          className="bg-slate-800 text-white px-4 py-2 rounded shadow hover:bg-slate-700 flex items-center gap-2 text-sm font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Billing
        </Link>
        <PrintButton />
      </div>

      {/* A4 Invoice Canvas */}
      <div className="max-w-4xl mx-auto bg-white p-8 border border-slate-300 shadow-lg print:border-black print:shadow-none">
        {/* Header: Logo + Business Details */}
        <div className="flex items-center justify-between mb-6">
          <div className="w-1/4">
            {biz.logoImage && (
              <img src={biz.logoImage} alt="Business Logo" className="max-h-24 max-w-full object-contain" />
            )}
          </div>
          <div className="w-3/4 text-right">
            <h1 className="text-2xl font-extrabold uppercase tracking-wider text-slate-800">{biz.name}</h1>
            {biz.address && <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{biz.address}</p>}
            {biz.phone && (
              <p className="text-sm text-slate-600 mt-1">
                <span className="font-bold">Phone:</span> {biz.phone}
              </p>
            )}
            {isGstBill && biz.gstin && (
              <p className="text-sm font-bold mt-1 text-slate-800">GSTIN: {biz.gstin}</p>
            )}
          </div>
        </div>

        <div className="border-b-2 border-slate-800 mb-6 print:border-black" />

        {/* Title */}
        <div className="text-center mb-6">
          <span className="bg-slate-100 px-4 py-1 border border-slate-300 font-bold uppercase tracking-widest text-sm print:border-black">
            {isGstBill ? 'TAX INVOICE' : 'ESTIMATE / RECEIPT'}
          </span>
        </div>

        {/* Meta Details */}
        <div className="flex justify-between mb-8 text-sm">
          <div>
            <p>
              <span className="font-bold">Bill To:</span> {order.customerName}
            </p>
            {order.customerPhone && (
              <p>
                <span className="font-bold">Phone:</span> {order.customerPhone}
              </p>
            )}
            {isGstBill && order.customerGst && (
              <p>
                <span className="font-bold">GSTIN:</span> {order.customerGst}
              </p>
            )}
          </div>
          <div className="text-right">
            <p>
              <span className="font-bold">Invoice No:</span> #INV-{String(order.id).padStart(5, '0')}
            </p>
            <p>
              <span className="font-bold">Date:</span> {new Date(order.createdAt).toLocaleString('en-IN')}
            </p>
            <p>
              <span className="font-bold">Payment:</span> {order.paymentMethod}
            </p>
          </div>
        </div>

        {/* Items Table */}
        <table className="w-full text-left text-sm mb-6 border-collapse border border-slate-300 print:border-black">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 print:border-black">
              <th className="p-2 border-r border-slate-300 w-10 text-center">#</th>
              <th className="p-2 border-r border-slate-300">Item Description</th>
              <th className="p-2 border-r border-slate-300 text-center w-16">Qty</th>
              <th className="p-2 border-r border-slate-300 text-right w-24">Rate (₹)</th>
              {isGstBill && (
                <>
                  <th className="p-2 border-r border-slate-300 text-right w-24">Taxable</th>
                  <th className="p-2 border-r border-slate-300 text-right w-20">CGST</th>
                  <th className="p-2 border-r border-slate-300 text-right w-20">SGST</th>
                </>
              )}
              <th className="p-2 text-right w-28">Total (₹)</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item, idx) => {
              const taxable = item.price * item.quantity;
              const tax = isGstBill && item.gstRate > 0 ? taxable * (item.gstRate / 100) : 0;
              const cgst = tax / 2;
              const sgst = tax / 2;
              totalTaxable += taxable;
              totalCgst += cgst;
              totalSgst += sgst;

              return (
                <tr key={item.id} className="border-b border-slate-300 print:border-black">
                  <td className="p-2 border-r border-slate-300 text-center">{idx + 1}</td>
                  <td className="p-2 border-r border-slate-300 font-medium">{item.productName}</td>
                  <td className="p-2 border-r border-slate-300 text-center">{item.quantity}</td>
                  <td className="p-2 border-r border-slate-300 text-right">{item.price.toFixed(2)}</td>
                  {isGstBill && (
                    <>
                      <td className="p-2 border-r border-slate-300 text-right">{taxable.toFixed(2)}</td>
                      <td className="p-2 border-r border-slate-300 text-right text-xs">
                        {item.gstRate > 0 ? `${item.gstRate / 2}% (${cgst.toFixed(2)})` : '-'}
                      </td>
                      <td className="p-2 border-r border-slate-300 text-right text-xs">
                        {item.gstRate > 0 ? `${item.gstRate / 2}% (${sgst.toFixed(2)})` : '-'}
                      </td>
                    </>
                  )}
                  <td className="p-2 text-right font-bold">{(taxable + tax).toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Totals */}
        <div className="flex justify-end mb-12">
          <div className="w-64 text-sm">
            {isGstBill && (
              <>
                <div className="flex justify-between py-1">
                  <span className="font-bold text-slate-600">Total Taxable:</span>
                  <span>₹{totalTaxable.toFixed(2)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="font-bold text-slate-600">Total CGST:</span>
                  <span>₹{totalCgst.toFixed(2)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="font-bold text-slate-600">Total SGST:</span>
                  <span>₹{totalSgst.toFixed(2)}</span>
                </div>
              </>
            )}

            {order.discountAmount > 0 && (
              <div className="flex justify-between py-1 text-emerald-600 font-bold">
                <span>Discount {order.discountPercent > 0 ? `(${order.discountPercent}%)` : ''}:</span>
                <span>- ₹{order.discountAmount.toFixed(2)}</span>
              </div>
            )}

            <div className="flex justify-between py-2 border-t-2 border-slate-800 mt-2 text-lg font-extrabold text-slate-900 print:border-black">
              <span>Grand Total:</span>
              <span>₹{order.totalAmount.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Smart Footer & Signatures */}
        <div className="flex justify-between items-end text-sm mt-16 pt-8">
          <div className="text-slate-500 italic">
            <p>Thank you for your business!</p>
            <p className="text-xs mt-1">{biz.terms}</p>
          </div>

          {isGstBill ? (
            <div className="text-center">
              {biz.signatureImage ? (
                <img
                  src={biz.signatureImage}
                  alt="Signature"
                  className="h-16 mx-auto mb-1 mix-blend-multiply"
                />
              ) : (
                <div className="border-b border-slate-400 w-40 mb-2 print:border-black" />
              )}
              <p className="font-bold text-slate-700">Authorized Signatory</p>
            </div>
          ) : (
            <div className="text-right text-slate-400 text-xs mt-8">
              <p>*** This is a computer-generated receipt ***</p>
              <p>No signature is required.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
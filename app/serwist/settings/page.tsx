import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import AppShell from '@/components/AppShell';
import PushNotificationToggle from '@/components/PushNotificationToggle';
import { updateBusinessSettings } from '@/app/actions/settingsActions';

function SettingsFallback() {
  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
        <div className="space-y-2">
          <div className="h-7 w-48 bg-slate-200 rounded-lg" />
          <div className="h-4 w-72 bg-slate-200 rounded" />
        </div>
        <div className="h-[520px] bg-white border border-slate-200 rounded-2xl" />
      </div>
    </div>
  );
}

async function SettingsContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin') redirect('/billing');

  const business = await prisma.business.findUnique({
    where: { id: user.businessId },
  });

  return (
    <AppShell user={user}>
      <div className="p-6 max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Settings &amp; Profile</h1>
          <p className="text-sm text-slate-500">
            Manage business details, logo, signature, and payment info.
          </p>
        </div>

        <form
          action={updateBusinessSettings}
          className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden"
        >
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Business Name
              </label>
              <input
                type="text"
                name="business_name"
                defaultValue={business?.name ?? ''}
                required
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-bold text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Phone Number
              </label>
              <input
                type="text"
                name="business_phone"
                defaultValue={business?.phone ?? ''}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                GSTIN (Optional)
              </label>
              <input
                type="text"
                name="gstin"
                defaultValue={business?.gstin ?? ''}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm uppercase"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Full Address
              </label>
              <textarea
                name="business_address"
                rows={2}
                defaultValue={business?.address ?? ''}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              />
            </div>

            {/* Logo Upload */}
            <div className="border-t border-slate-200 pt-4">
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">
                Business Logo
              </label>
              {business?.logoImage && (
                <img
                  src={business.logoImage}
                  alt="Logo"
                  className="h-14 mb-2 object-contain border rounded p-1"
                />
              )}
              <input type="file" name="logo" accept="image/*" className="text-xs text-slate-500" />
            </div>

            {/* Signature Upload */}
            <div className="border-t border-slate-200 pt-4">
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">
                Digital Signature / Stamp
              </label>
              {business?.signatureImage && (
                <img
                  src={business.signatureImage}
                  alt="Signature"
                  className="h-14 mb-2 mix-blend-multiply border rounded p-1"
                />
              )}
              <input
                type="file"
                name="signature"
                accept="image/*"
                className="text-xs text-slate-500"
              />
            </div>

            {/* Bank & Terms */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">UPI ID</label>
              <input
                type="text"
                name="upi_id"
                defaultValue={business?.upiId ?? ''}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Bank Name
              </label>
              <input
                type="text"
                name="bank_name"
                defaultValue={business?.bankName ?? ''}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Account Number
              </label>
              <input
                type="text"
                name="account_number"
                defaultValue={business?.accountNumber ?? ''}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                IFSC Code
              </label>
              <input
                type="text"
                name="ifsc_code"
                defaultValue={business?.ifscCode ?? ''}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm uppercase"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Bill Terms &amp; Conditions
              </label>
              <input
                type="text"
                name="terms"
                defaultValue={business?.terms ?? 'Goods once sold will not be taken back.'}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="px-6 py-4 bg-slate-100 border-t border-slate-200 flex justify-end">
            <button
              type="submit"
              className="bg-slate-800 hover:bg-slate-900 text-white font-bold py-2.5 px-6 rounded-lg text-sm transition cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>

        {/* Device Push Notification Switch */}
        <PushNotificationToggle variant="settings" />
      </div>
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <SettingsContent />
    </Suspense>
  );
}
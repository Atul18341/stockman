'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { Store, WifiOff, ArrowRight } from 'lucide-react';
import { registerBusinessAction } from '@/app/actions/authActions';

export default function SignupForm() {
  const [state, formAction, isPending] = useActionState(registerBusinessAction, null);
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return (
    <main className="min-h-screen w-full flex bg-slate-50 font-sans">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-1/2 bg-slate-900 text-white flex-col justify-between p-12 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-emerald-900/30 via-slate-900 to-black pointer-events-none" />

        <div className="relative z-10">
          <span className="inline-block px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-bold rounded-full uppercase tracking-wider mb-6">
            Stockman POS
          </span>
          <h1 className="text-4xl font-extrabold tracking-tight text-white mb-4">
            Register Your Shop in Seconds
          </h1>
          <p className="text-slate-400 text-sm max-w-md leading-relaxed">
            Enter your shop name and admin credentials to start billing right away. You can add your GSTIN, phone, address, logo, and digital signature anytime in Settings.
          </p>
        </div>

        <div className="relative z-10 border-t border-slate-800 pt-6">
          <p className="text-xs text-slate-500">
            Already have a Stockman account?{' '}
            <Link href="/login" className="text-emerald-400 font-semibold hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </div>

      {/* Right Registration Card */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm bg-white p-6 sm:p-8 rounded-2xl shadow-xl border border-slate-200">
          <div className="text-center mb-6">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center mx-auto mb-3">
              <Store className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900">Create Shop Account</h2>
            <p className="text-xs text-slate-500 mt-1">
              Add GSTIN, address, and logo later in Profile Settings
            </p>
          </div>

          {!isOnline && (
            <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs font-bold flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              Internet connection is required to register a new business.
            </div>
          )}

          {state?.error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-bold text-center">
              {state.error}
            </div>
          )}

          <form action={formAction} className="space-y-4">
            <div>
              <label htmlFor="businessName" className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Business / Shop Name
              </label>
              <input
                id="businessName"
                name="businessName"
                type="text"
                required
                minLength={2}
                maxLength={100}
                defaultValue={state?.values?.businessName ?? ''}
                placeholder="e.g. Mithila Mart"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="username" className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Admin Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                required
                autoComplete="username"
                defaultValue={state?.values?.username ?? ''}
                placeholder="e.g. shop_admin"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="Min. 6 characters"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Confirm Password
              </label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="Re-enter password"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={isPending || !isOnline}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-lg text-sm shadow transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isPending ? 'Creating Account...' : 'Sign Up & Open Dashboard'}
              {!isPending && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-500">
            Already registered?{' '}
            <Link href="/login" className="font-bold text-slate-800 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
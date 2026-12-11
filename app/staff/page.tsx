'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { Menu, X, Receipt, Settings, Users, LogOut, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { db } from '@/lib/offlineDb';
import { logoutAction } from '@/app/actions/authActions';
import { useOfflineSync } from '@/hooks/useOfflineSync';

export type SessionUser = {
  id: number;
  name: string;
  role: string;
  businessId: number;
};

export default function AppShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user?: SessionUser | null;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { isOnline, isSyncing, pendingCount, flushQueue } = useOfflineSync();

  // Mirror server session into IndexedDB whenever online
  useEffect(() => {
    if (user) {
      db.session.put({
        key: 'current',
        ...user,
        syncedAt: new Date().toISOString(),
      });
    }
  }, [user]);

  // Fall back to cached IndexedDB user if booted offline (user === null)
  const cachedUser = useLiveQuery(() => db.session.get('current'), []);
  const activeUser = user ?? cachedUser;

  const handleLogout = async () => {
    if (pendingCount > 0) {
      const proceed = confirm(
        `You have ${pendingCount} unsynced offline bill(s). Logging out now will pause syncing until someone signs back in. Continue?`
      );
      if (!proceed) return;
    }

    await db.session.delete('current');
    await logoutAction();
  };

  return (
    <div className="flex h-[100dvh] bg-slate-50 text-slate-800 overflow-hidden">
      {/* Mobile Dark Overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden backdrop-blur-sm"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white transform transition-transform duration-300 ease-in-out lg:relative lg:translate-x-0 flex flex-col h-full shrink-0 print:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 flex items-center justify-between border-b border-slate-800">
          <h2 className="text-2xl font-bold tracking-wider text-emerald-400">Stockman</h2>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="w-6 h-6" />
          </button>
        </div>

        <nav className="p-4 space-y-2 flex-1">
          <Link
            href="/billing"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-slate-800 font-medium transition"
          >
            <Receipt className="w-5 h-5 text-emerald-400" /> Billing POS
          </Link>

          {activeUser?.role === 'admin' && (
            <>
              <Link
                href="/staff"
                onClick={() => setSidebarOpen(false)}
                className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-slate-800 font-medium transition"
              >
                <Users className="w-5 h-5 text-purple-400" /> Staff Management
              </Link>
              <Link
                href="/settings"
                onClick={() => setSidebarOpen(false)}
                className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-slate-800 font-medium transition"
              >
                <Settings className="w-5 h-5 text-blue-400" /> Settings & Profile
              </Link>
            </>
          )}
        </nav>
      </aside>

      {/* Main Area */}
      <div className="flex flex-col flex-1 w-full h-full overflow-hidden">
        <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSidebarOpen(true)}
              className="text-slate-600 hover:text-slate-900 lg:hidden p-1"
              aria-label="Open menu"
            >
              <Menu className="w-6 h-6" />
            </button>
            <span className="font-bold text-slate-700">Stockman POS</span>
          </div>

          <div className="flex items-center gap-3">
            {/* Offline / Sync Status Pill */}
            <button
              type="button"
              onClick={() => flushQueue()}
              title="Click to sync pending offline bills"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : isOnline ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              <span>{isOnline ? 'Online' : 'Offline'}</span>
              {pendingCount > 0 && (
                <span className="ml-1 bg-slate-800 text-white px-1.5 py-0.2 rounded-full text-[10px]">
                  {pendingCount} pending
                </span>
              )}
            </button>

            {activeUser && (
              <span className="hidden sm:inline text-xs font-bold text-slate-600 uppercase">
                {activeUser.name} ({activeUser.role})
              </span>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="text-xs font-bold text-red-500 hover:text-red-700 flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Logout
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
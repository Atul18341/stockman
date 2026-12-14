'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  BarChart3,
  Receipt,
  Settings,
  Users,
  LogOut,
  Wifi,
  WifiOff,
  RefreshCw,
  Package,
} from 'lucide-react';
import { db } from '@/lib/offlineDb';
import { logoutAction } from '@/app/actions/authActions';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import InstallPwaButton from '@/components/InstallPwaButton';
import PushNotificationToggle from '@/components/PushNotificationToggle';

const SIDEBAR_STORAGE_KEY = 'stockman_sidebar_open';

export type SessionUser = {
  id: number;
  name: string;
  role: string;
  businessId: number;
};

type AppShellProps = {
  children: React.ReactNode;
  initialUser?: SessionUser | null;
  user?: SessionUser | null;
};

export default function AppShell({ children, initialUser, user }: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const { isOnline, isSyncing, pendingCount, flushQueue } = useOfflineSync();

  // Support both `initialUser` (offline-boot pages like /billing) and `user` (/dashboard, /staff, /settings)
  const serverUser = initialUser ?? user ?? null;

  // Hydrate saved desktop sidebar state after mount to avoid SSR hydration mismatch
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved !== null) {
        setDesktopOpen(saved === 'true');
      }
    } catch {
      // Ignore storage access errors in restricted browser modes
    }
  }, []);

  // Hydrate fresh server session into IndexedDB whenever online
  useEffect(() => {
    if (serverUser) {
      db.session.put({
        key: 'current',
        id: serverUser.id,
        name: serverUser.name,
        role: serverUser.role,
        businessId: serverUser.businessId,
        syncedAt: new Date().toISOString(),
      });
    }
  }, [serverUser]);

  // Fall back to cached IndexedDB session if booted offline (serverUser === null)
  const cachedUser = useLiveQuery(() => db.session.get('current'), []);
  const activeUser = serverUser ?? cachedUser ?? null;

  const navItems = [
    ...(activeUser?.role === 'admin'
      ? [{ href: '/dashboard', label: 'Sales Dashboard', icon: BarChart3, color: 'text-amber-400' }]
      : []),
    { href: '/products', label: 'Inventory', icon: Package, color: 'text-sky-400' },
    { href: '/billing', label: 'Billing POS', icon: Receipt, color: 'text-emerald-400' },
    ...(activeUser?.role === 'admin'
      ? [
          { href: '/staff', label: 'Staff Management', icon: Users, color: 'text-purple-400' },
          { href: '/settings', label: 'Settings & Profile', icon: Settings, color: 'text-blue-400' },
        ]
      : []),
  ];

  // Hide sidebar and toggle buttons automatically for single-route roles (e.g. Cashier)
  const showSidebar = navItems.length > 1;

  const toggleDesktopSidebar = () => {
    setDesktopOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  };

  const handleLogout = async () => {
    if (pendingCount > 0) {
      const proceed = confirm(
        `You have ${pendingCount} unsynced offline bill(s). Logging out now will pause syncing until someone signs back in. Continue?`
      );
      if (!proceed) return;
    }

    await db.session.delete('current');

    try {
      await logoutAction();
    } catch {
      // If completely offline, server redirect cannot complete; send user to login route
      window.location.href = '/login';
    }
  };

  return (
    <div className="flex h-[100dvh] bg-slate-50 text-slate-800 overflow-hidden">
      {/* Mobile Dark Overlay */}
      {showSidebar && mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden backdrop-blur-sm"
        />
      )}

      {/* Sidebar (only rendered when user has multiple routes) */}
      {showSidebar && (
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white transition-all duration-300 ease-in-out flex flex-col h-full shrink-0 overflow-hidden print:hidden lg:relative lg:translate-x-0 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          } ${desktopOpen ? 'lg:w-64' : 'lg:w-0'}`}
        >
          {/* Fixed-width inner wrapper prevents text wrapping during collapse animation */}
          <div className="w-64 flex flex-col h-full">
            <div className="p-4 flex items-center justify-between border-b border-slate-800">
              <h2 className="text-2xl font-bold tracking-wider text-emerald-400">Stockman</h2>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="lg:hidden text-slate-400 hover:text-white p-1 cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <nav className="p-4 space-y-2 flex-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition ${
                      isActive
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${item.color}`} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </aside>
      )}

      {/* Main Area */}
      <div className="flex flex-col flex-1 w-full h-full overflow-hidden">
        <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            {showSidebar && (
              <>
                {/* Mobile Sidebar Toggle */}
                <button
                  type="button"
                  onClick={() => setMobileOpen((prev) => !prev)}
                  className="text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg lg:hidden p-2 transition cursor-pointer"
                  aria-label={mobileOpen ? 'Hide sidebar' : 'Show sidebar'}
                  aria-expanded={mobileOpen}
                >
                  <Menu className="w-5 h-5" />
                </button>

                {/* Desktop Sidebar Show/Hide Toggle */}
                <button
                  type="button"
                  onClick={toggleDesktopSidebar}
                  className="hidden lg:inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg p-2 transition cursor-pointer"
                  title={desktopOpen ? 'Hide sidebar' : 'Show sidebar'}
                  aria-label={desktopOpen ? 'Hide sidebar' : 'Show sidebar'}
                  aria-expanded={desktopOpen}
                >
                  {desktopOpen ? (
                    <PanelLeftClose className="w-5 h-5" />
                  ) : (
                    <PanelLeftOpen className="w-5 h-5" />
                  )}
                </button>
              </>
            )}

            <span className="font-bold text-slate-700">Stockman POS</span>
          </div>

          <div className="flex items-center gap-3">
            {/* PWA Install Button (auto-hides once installed or unsupported) */}
            <InstallPwaButton />

            {/* One-Click Push Alert Opt-In (auto-hides once enabled) */}
            <PushNotificationToggle variant="header" />

            {/* Live Online/Offline & Sync Queue Status */}
            <button
              type="button"
              onClick={() => flushQueue()}
              disabled={!isOnline || isSyncing}
              title="Click to sync pending offline bills"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border transition ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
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
                <span className="ml-1 bg-slate-800 text-white px-1.5 py-0.5 rounded-full text-[10px] leading-none">
                  {pendingCount} pending
                </span>
              )}
            </button>

            {/* Active User Badge */}
            {activeUser && (
              <span className="hidden sm:inline text-xs font-bold text-slate-600 uppercase">
                {activeUser.name} ({activeUser.role})
              </span>
            )}

            {/* Protected Logout */}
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
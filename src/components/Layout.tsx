import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  Layers,
  History,
  Settings,
  Store,
  Menu,
  X,
  LogIn,
  LogOut,
  CheckCircle2,
  Link2,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/library', label: 'Product Library', icon: Package },
  { to: '/templates', label: 'Store Templates', icon: Layers },
  { to: '/history', label: 'Import History', icon: History },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/library': 'Product Library',
  '/templates': 'Store Templates',
  '/history': 'Import History',
  '/settings': 'Settings',
};

export function Layout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const {
    isEmbedded,
    user,
    signInWithGoogle,
    signOutUser,
    shopifyStore,
    setConnectModalOpen,
  } = useApp();

  const currentTitle = PAGE_TITLES[location.pathname] || 'Dashboard';

  return (
    <div className="min-h-screen flex bg-[#F1F2F4] text-[#1A1C1E]">
      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Shopify Admin Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 bg-[#EBEBEB] border-r border-[#DCDFE3] flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#DCDFE3]">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-7 h-7 rounded-lg bg-[#008060] flex items-center justify-center text-white font-display font-bold text-sm">
              S
            </div>
            <span className="font-display font-bold text-base tracking-tight text-[#1A1C1E] whitespace-nowrap">
              SeedShop
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-[#616A75] hover:bg-black/5"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-[#1A1C1E] shadow-xs border border-[#E1E3E5]'
                      : 'text-[#4A5056] hover:bg-black/5 hover:text-[#1A1C1E]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Connected Shopify Store Status */}
        <div className="p-3 border-t border-[#DCDFE3] space-y-2.5">
          <div className="bg-white border border-[#E1E3E5] rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#616A75]">Shopify Store</span>
              {shopifyStore ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#008060]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Connected
                </span>
              ) : (
                <span className="text-xs font-medium text-[#616A75]">Not connected</span>
              )}
            </div>
            {shopifyStore ? (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#1A1C1E] truncate">
                  {shopifyStore.shopName}
                </p>
                <p className="text-[11px] font-mono-nums text-[#616A75] truncate">
                  {shopifyStore.shopDomain}
                </p>
                {!isEmbedded && (
                  <button
                    type="button"
                    onClick={() => navigate('/settings')}
                    className="w-full mt-1 text-left text-xs font-medium text-[#005BD3] hover:underline"
                  >
                    Manage connection
                  </button>
                )}
              </div>
            ) : isEmbedded ? (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full text-left text-xs font-medium text-[#005BD3] hover:underline"
              >
                Reload to reconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1C1E] text-white text-xs font-medium hover:bg-[#2E3236] transition-colors whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                Connect Store
              </button>
            )}
          </div>

          {/* Account Sync (standalone website only: no separate login inside the Shopify admin) */}
          {isEmbedded ? null : user ? (
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#1A1C1E] truncate">
                  {user.displayName || 'Account'}
                </p>
                <p className="text-[11px] text-[#616A75] truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => void signOutUser()}
                title="Sign out"
                className="p-1.5 rounded-md text-[#616A75] hover:bg-black/5 hover:text-[#1A1C1E] shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#DCDFE3] text-xs font-medium text-[#1A1C1E] hover:bg-[#F7F8F9] transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in to Save History
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean 3-Zone Top Bar */}
        <header className="h-14 bg-white border-b border-[#E1E3E5] px-4 lg:px-8 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-[#4A5056] hover:bg-[#F1F2F4]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm whitespace-nowrap shrink-0">
              <span className="text-[#616A75]">SeedShop</span>
              <span className="text-[#8C9196]" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-[#1A1C1E]">{currentTitle}</h1>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-6 text-sm text-[#616A75]">
            <button
              type="button"
              onClick={() => navigate('/library')}
              className="hover:text-[#1A1C1E] transition-colors whitespace-nowrap shrink-0"
            >
              620 Products
            </button>
            <button
              type="button"
              onClick={() => navigate('/templates')}
              className="hover:text-[#1A1C1E] transition-colors whitespace-nowrap shrink-0"
            >
              6 Templates
            </button>
            <button
              type="button"
              onClick={() => navigate('/history')}
              className="hover:text-[#1A1C1E] transition-colors whitespace-nowrap shrink-0"
            >
              Import Log
            </button>
          </div>

          <div className="shrink-0">
            {shopifyStore || isEmbedded ? (
              <button
                type="button"
                onClick={() => navigate('/library')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] transition-colors whitespace-nowrap shrink-0"
              >
                <Store className="w-3.5 h-3.5" />
                Browse &amp; Import
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] transition-colors whitespace-nowrap shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                Connect Shopify Store
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1280px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

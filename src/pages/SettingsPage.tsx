import React, { useState } from 'react';
import { Store, CheckCircle2, Globe, ShieldCheck, Unplug, Link2, BarChart3, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useSeedShopStats, type SeedShopStats } from '../lib/useSeedShopStats.ts';

function StatTile({ label, value, hint, tone }: { label: string; value: number; hint: string; tone: string }) {
  return (
    <div className="p-4 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5]">
      <p className="text-xs text-[#616A75]">{label}</p>
      <p className={`text-2xl font-display font-bold font-mono-nums mt-1 ${tone}`}>{value.toLocaleString()}</p>
      <p className="text-[11px] text-[#8C9196] mt-0.5">{hint}</p>
    </div>
  );
}

function ImportStatsSection({
  stats,
  loading,
  error,
  onReload,
}: {
  stats: SeedShopStats | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
}) {
  return (
    <section className="bg-white border border-[#E1E3E5] rounded-xl p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <BarChart3 className="w-5 h-5 text-[#1A1C1E] mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-[#1A1C1E]">Import Statistics</h3>
            <p className="text-xs text-[#616A75] mt-0.5">
              Everything SeedShop has added to this store since it was installed, including items removed later.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onReload}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C9CCCF] bg-white text-xs font-medium text-[#1A1C1E] hover:bg-[#F1F2F4] disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && !stats ? (
        <p className="text-xs text-[#D72C0D]">Couldn&apos;t load statistics: {error}</p>
      ) : !stats ? (
        <p className="text-xs text-[#616A75]">Loading statistics…</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <StatTile
              label="Total products imported"
              value={stats.products.imported}
              hint="All time, even if removed"
              tone="text-[#1A1C1E]"
            />
            <StatTile
              label="Total products removed"
              value={stats.products.removed}
              hint="Cleaned up here or deleted in Shopify"
              tone="text-[#D72C0D]"
            />
            <StatTile
              label="Live in store now"
              value={stats.products.live}
              hint="SeedShop products still in the store"
              tone="text-[#008060]"
            />
          </div>
          <p className="text-xs text-[#616A75]">
            Collections: <span className="font-mono-nums text-[#1A1C1E]">{stats.collections.imported}</span> imported ·{' '}
            <span className="font-mono-nums text-[#1A1C1E]">{stats.collections.removed}</span> removed ·{' '}
            <span className="font-mono-nums text-[#1A1C1E]">{stats.collections.live}</span> live now
          </p>
        </>
      )}
    </section>
  );
}

export function SettingsPage() {
  const {
    isEmbedded,
    shopifyStore,
    shopifyConfig,
    setConnectModalOpen,
    disconnectStore,
    mediaBaseUrl,
    setMediaBaseUrl,
  } = useApp();

  const { stats, loading: statsLoading, error: statsError, reload: reloadStats } = useSeedShopStats();
  const [cdnInput, setCdnInput] = useState(mediaBaseUrl);
  const [savedCdn, setSavedCdn] = useState(false);

  const handleSaveCdn = (e: React.FormEvent) => {
    e.preventDefault();
    setMediaBaseUrl(cdnInput.trim());
    setSavedCdn(true);
    window.setTimeout(() => setSavedCdn(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-lg font-display font-bold text-[#1A1C1E]">Settings</h2>
        <p className="text-xs text-[#616A75] mt-0.5">
          {isEmbedded
            ? 'Your store connection and everything SeedShop has added to this store.'
            : 'Manage your Shopify store connection, image CDN host, and app webhook endpoints.'}
        </p>
      </div>

      {/* Connected Shopify Store */}
      <section className="bg-white border border-[#E1E3E5] rounded-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Store className="w-5 h-5 text-[#1A1C1E] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#1A1C1E]">
                Shopify Store Connection
              </h3>
              <p className="text-xs text-[#616A75] mt-0.5">
                {isEmbedded
                  ? 'SeedShop connects to this store automatically when you open it from your Shopify admin.'
                  : 'Access tokens are encrypted on the backend and never exposed to browser scripts.'}
              </p>
            </div>
          </div>
          {shopifyStore ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#008060] whitespace-nowrap">
              <CheckCircle2 className="w-4 h-4" />
              Connected
            </span>
          ) : null}
        </div>

        {shopifyStore ? (
          <div className="p-4 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5] space-y-2 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-[#616A75]">Store Name</span>
              <span className="font-semibold text-[#1A1C1E]">{shopifyStore.shopName}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#616A75]">Domain</span>
              <span className="font-mono-nums text-[#1A1C1E]">{shopifyStore.shopDomain}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#616A75]">Auth Method</span>
              <span className="text-[#1A1C1E] capitalize">
                {shopifyStore.connectionMethod.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#616A75]">Shopify Admin API Version</span>
              <span className="font-mono-nums text-[#1A1C1E]">
                {shopifyConfig?.apiVersion || '—'}
              </span>
            </div>
            {!isEmbedded && (
              <div className="pt-3 border-t border-[#E1E3E5] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#C9CCCF] bg-white text-xs font-medium text-[#1A1C1E] hover:bg-[#F1F2F4]"
                >
                  Switch Store
                </button>
                <button
                  type="button"
                  onClick={() => void disconnectStore()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#D72C0D] bg-white text-[#D72C0D] text-xs font-medium hover:bg-[#FFF4F4]"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              </div>
            )}
          </div>
        ) : isEmbedded ? (
          <div className="flex items-center justify-between p-4 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5]">
            <span className="text-xs text-[#616A75]">SeedShop couldn&apos;t reach your store.</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52]"
            >
              Reload
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between p-4 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5]">
            <span className="text-xs text-[#616A75]">
              No Shopify store currently connected.
            </span>
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52]"
            >
              <Link2 className="w-3.5 h-3.5" />
              Connect Store
            </button>
          </div>
        )}
      </section>

      {shopifyStore && (
        <ImportStatsSection
          stats={stats}
          loading={statsLoading}
          error={statsError}
          onReload={() => void reloadStats()}
        />
      )}

      {/* Media CDN / R2 Storage URL (standalone website only: developer configuration) */}
      {!isEmbedded && (
      <section className="bg-white border border-[#E1E3E5] rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Globe className="w-5 h-5 text-[#1A1C1E] mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-[#1A1C1E]">
              Product Image Host / Cloudflare R2 Base URL
            </h3>
            <p className="text-xs text-[#616A75] mt-0.5">
              Shopify fetches product photography over public HTTPS during <span className="font-mono-nums">productCreateMedia</span>. Defaults to this app&apos;s public URL or your Cloudflare R2 bucket domain.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveCdn} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={cdnInput}
            onChange={(e) => setCdnInput(e.target.value)}
            placeholder="https://cdn.example.com"
            className="flex-1 px-3 py-2 text-xs font-mono-nums border border-[#C9CCCF] rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#1A1C1E] text-white text-xs font-semibold hover:bg-[#2E3236] whitespace-nowrap"
          >
            {savedCdn ? 'Saved' : 'Update Host'}
          </button>
        </form>
      </section>
      )}

      {/* Shopify App Review & Webhook Endpoints (standalone website only) */}
      {shopifyConfig && !isEmbedded && (
        <section className="bg-white border border-[#E1E3E5] rounded-xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#008060] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#1A1C1E]">
                Shopify Partner App &amp; Compliance Endpoints
              </h3>
              <p className="text-xs text-[#616A75] mt-0.5">
                Configure these endpoints in your Shopify Partners Dashboard for OAuth installation and mandatory GDPR/uninstall webhooks.
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5]">
              <p className="text-[#616A75] font-medium">Allowed OAuth Redirection URL</p>
              <p className="font-mono-nums text-[#1A1C1E] mt-1 break-all">
                {shopifyConfig.callbackUrl}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5]">
              <p className="text-[#616A75] font-medium">
                HMAC-Verified Webhook Endpoint (app/uninstalled, customers/data_request, customers/redact, shop/redact)
              </p>
              <p className="font-mono-nums text-[#1A1C1E] mt-1 break-all">
                {shopifyConfig.webhookUrl}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5]">
              <p className="text-[#616A75] font-medium">Requested API Scopes</p>
              <p className="font-mono-nums text-[#1A1C1E] mt-1 break-all">
                {shopifyConfig.scopes}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

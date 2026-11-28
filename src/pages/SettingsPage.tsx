import React, { useState } from 'react';
import { Store, CheckCircle2, Globe, ShieldCheck, Unplug, Link2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

export function SettingsPage() {
  const {
    shopifyStore,
    shopifyConfig,
    setConnectModalOpen,
    disconnectStore,
    mediaBaseUrl,
    setMediaBaseUrl,
  } = useApp();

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
          Manage your Shopify store connection, image CDN host, and app webhook endpoints.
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
                Access tokens are encrypted on the backend and never exposed to browser scripts.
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
                {shopifyConfig?.apiVersion || '2025-01'}
              </span>
            </div>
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

      {/* Media CDN / R2 Storage URL */}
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

      {/* Shopify App Review & Webhook Endpoints */}
      {shopifyConfig && (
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

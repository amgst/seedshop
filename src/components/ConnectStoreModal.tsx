import React, { useState } from 'react';
import { X, ExternalLink, KeyRound, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

export function ConnectStoreModal() {
  const {
    isEmbedded,
    connectModalOpen,
    setConnectModalOpen,
    shopifyConfig,
    connectWithOAuth,
    connectWithToken,
  } = useApp();

  const [mode, setMode] = useState<'token' | 'oauth'>(
    shopifyConfig?.oauthConfigured ? 'oauth' : 'token'
  );
  const [shopDomain, setShopDomain] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inside the Shopify admin the current store is connected automatically.
  if (!connectModalOpen || isEmbedded) return null;

  const handleOAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await connectWithOAuth(shopDomain);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Shopify OAuth.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await connectWithToken(shopDomain, accessToken);
      setAccessToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify store token.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white border border-[#E1E3E5] rounded-xl max-w-lg w-full overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#E1E3E5] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#1A1C1E]">
              Connect Shopify Store
            </h2>
            <p className="text-xs text-[#616A75] mt-0.5">
              Connect a development or production store via Shopify Admin API.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConnectModalOpen(false)}
            className="p-1.5 rounded-lg text-[#616A75] hover:bg-[#F1F2F4]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Connection Method Switcher */}
          <div className="flex items-center gap-1 p-1 bg-[#F1F2F4] rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('token');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'token'
                  ? 'bg-white text-[#1A1C1E] shadow-xs'
                  : 'text-[#616A75] hover:text-[#1A1C1E]'
              }`}
            >
              Custom App Admin Token
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('oauth');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'oauth'
                  ? 'bg-white text-[#1A1C1E] shadow-xs'
                  : 'text-[#616A75] hover:text-[#1A1C1E]'
              }`}
            >
              Shopify OAuth Install
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FFF4F4] border border-[#FED3D1] text-xs text-[#8E1F0B]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'token' ? (
            <form onSubmit={handleTokenSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#1A1C1E]">
                  Shopify Store Domain
                </label>
                <input
                  type="text"
                  required
                  value={shopDomain}
                  onChange={(e) => setShopDomain(e.target.value)}
                  placeholder="my-dev-store.myshopify.com"
                  className="w-full px-3 py-2 text-sm border border-[#C9CCCF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#008060] focus:border-transparent"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#1A1C1E]">
                  Admin API Access Token
                </label>
                <input
                  type="password"
                  required
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder="shpat_xxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full px-3 py-2 text-sm font-mono-nums border border-[#C9CCCF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#008060] focus:border-transparent"
                />
                <p className="text-[11px] text-[#616A75]">
                  Create a custom app in Shopify Admin &rarr; Settings &rarr; Apps and sales channels &rarr; Develop apps with{' '}
                  <span className="font-mono-nums">read_products, write_products</span> scopes. Tokens are encrypted on the server and never stored in browser code.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#4A5056] hover:bg-[#F1F2F4] rounded-lg whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  Verify &amp; Connect
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleOAuthSubmit} className="space-y-4">
              {!shopifyConfig?.oauthConfigured && (
                <div className="p-3 rounded-lg bg-[#FFF8EB] border border-[#F5D693] text-xs text-[#6B4A00] space-y-1">
                  <p className="font-medium">Partner App OAuth secrets not detected</p>
                  <p>
                    Set <span className="font-mono-nums">SHOPIFY_API_KEY</span> and{' '}
                    <span className="font-mono-nums">SHOPIFY_API_SECRET</span> in your server secrets, or use the Custom App Admin Token tab for immediate dev store access.
                  </p>
                </div>
              )}

              {shopifyConfig?.oauthConfigured && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-[#F1F8F5] border border-[#BBE5D6] text-xs text-[#005E46]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Shopify OAuth client configured and ready.</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#1A1C1E]">
                  Shopify Store Domain
                </label>
                <input
                  type="text"
                  required
                  value={shopDomain}
                  onChange={(e) => setShopDomain(e.target.value)}
                  placeholder="my-dev-store.myshopify.com"
                  className="w-full px-3 py-2 text-sm border border-[#C9CCCF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#008060] focus:border-transparent"
                />
              </div>

              {shopifyConfig && (
                <div className="p-3 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5] space-y-1">
                  <p className="text-[11px] font-medium text-[#616A75]">
                    Allowed OAuth Redirection URL
                  </p>
                  <p className="text-[11px] font-mono-nums text-[#1A1C1E] break-all">
                    {shopifyConfig.callbackUrl}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#4A5056] hover:bg-[#F1F2F4] rounded-lg whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5" />
                  )}
                  Install via Shopify OAuth
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

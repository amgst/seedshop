import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';

export interface SeedShopStats {
  products: { imported: number; removed: number; live: number };
  collections: { imported: number; removed: number; live: number };
  coffee: { bought: number; testMode: boolean; priceUsd: number; available: boolean };
}

/** Lifetime import stats and coffee purchases for the connected store (GET /api/shopify/stats). */
export function useSeedShopStats() {
  const { shopifyStore, apiFetch } = useApp();
  const [stats, setStats] = useState<SeedShopStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shopDomain = shopifyStore?.shopDomain;

  const reload = useCallback(async () => {
    if (!shopDomain) {
      setStats(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/shopify/stats');
      const data = (await res.json().catch(() => ({}))) as SeedShopStats & { error?: string };
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [shopDomain, apiFetch]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { stats, loading, error, reload };
}

/** Starts the Shopify-billed coffee purchase and sends the merchant to Shopify's approval page. */
export async function startCoffeePurchase(
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>
): Promise<void> {
  const res = await apiFetch('/api/billing/coffee', { method: 'POST' });
  const data = (await res.json().catch(() => ({}))) as { confirmationUrl?: string; error?: string };
  if (!res.ok || !data.confirmationUrl) {
    throw new Error(data.error || 'Could not open the Shopify payment page.');
  }
  // Inside the Shopify admin the app runs in an iframe: the approval page must open at the top level.
  if (window.top !== window.self) {
    window.open(data.confirmationUrl, '_top');
  } else {
    window.location.assign(data.confirmationUrl);
  }
}

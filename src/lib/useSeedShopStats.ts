import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';

export interface SeedShopStats {
  products: { imported: number; removed: number; live: number };
  collections: { imported: number; removed: number; live: number };
}

/** Lifetime import stats for the connected store (GET /api/shopify/stats). */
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

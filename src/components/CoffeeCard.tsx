import { useState } from 'react';
import { Coffee, Heart } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { startCoffeePurchase, type SeedShopStats } from '../lib/useSeedShopStats.ts';

/** Optional, Shopify-billed "buy SeedShop a coffee" card. Nothing in the app is locked behind it. */
export function CoffeeCard({ coffee }: { coffee: SeedShopStats['coffee'] | undefined }) {
  const { apiFetch } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!coffee || !coffee.available) return null;

  const price = `$${coffee.priceUsd % 1 === 0 ? coffee.priceUsd : coffee.priceUsd.toFixed(2)}`;
  const supporter = coffee.bought > 0;

  const handleBuy = async () => {
    setBusy(true);
    setError(null);
    try {
      await startCoffeePurchase(apiFetch);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <section className="bg-white border border-[#E1E3E5] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center gap-4">
      <div className="flex items-start gap-3 flex-1">
        <div className="w-10 h-10 rounded-lg bg-[#FFF5E6] flex items-center justify-center shrink-0">
          <Coffee className="w-5 h-5 text-[#B76E00]" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-[#1A1C1E] flex items-center gap-2">
            {supporter ? 'Thanks for the coffee!' : 'Enjoying SeedShop?'}
            {supporter && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E3F1DF] text-[#008060] text-[11px] font-medium">
                <Heart className="w-3 h-3 fill-current" />
                Supporter{coffee.bought > 1 ? ` ×${coffee.bought}` : ''}
              </span>
            )}
          </h3>
          <p className="text-xs text-[#616A75] mt-0.5">
            SeedShop is free. If it saved you time, you can buy us a coffee for {price}. It&apos;s a one-time
            charge on your Shopify bill.
            {coffee.testMode && ' This is a development store, so the charge is a free test.'}
          </p>
          {error && <p className="text-xs text-[#D72C0D] mt-1">{error}</p>}
        </div>
      </div>
      <button
        type="button"
        onClick={() => void handleBuy()}
        disabled={busy}
        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A1C1E] text-white text-xs font-semibold hover:bg-[#2E3236] disabled:opacity-60 whitespace-nowrap"
      >
        <Coffee className="w-3.5 h-3.5" />
        {busy ? 'Opening Shopify…' : supporter ? `Buy another coffee (${price})` : `Buy a coffee (${price})`}
      </button>
    </section>
  );
}

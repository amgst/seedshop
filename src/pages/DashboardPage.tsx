import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Package,
  Layers,
  AlertCircle,
  Clock,
  Store,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type { CategoryName, StoreTemplate } from '../shared/types.ts';
import { catalogFetch } from '../lib/catalogApi.ts';

interface CatalogSummary {
  totalProducts: number;
  totalCollections: number;
  totalTemplates: number;
  categoryCounts: Record<CategoryName, number>;
}

const CATEGORY_CARDS: Array<{
  name: CategoryName;
  subtitle: string;
  image: string;
}> = [
  {
    name: 'Fashion',
    subtitle: 'Apparel, knitwear, leather bags & footwear',
    image: '/media/images/demo_fashion_apparel_1795857725011.jpg',
  },
  {
    name: 'Electronics',
    subtitle: 'Studio headphones, DACs, keyboards & GaN power',
    image: '/media/images/demo_electronics_audio_1795857726169.jpg',
  },
  {
    name: 'Furniture',
    subtitle: 'Oak seating, desks, lighting & storage',
    image: '/media/images/demo_furniture_chair_1795857726035.jpg',
  },
  {
    name: 'Beauty',
    subtitle: 'Botanical serums, cleansers & barrier creams',
    image: '/media/images/demo_beauty_skincare_1795857726973.jpg',
  },
  {
    name: 'Home Decor',
    subtitle: 'Stoneware vases, beeswax candles & linen throws',
    image: '/media/images/demo_homedecor_vase_1795857726755.jpg',
  },
  {
    name: 'Digital Print',
    subtitle: 'Instant photo prints, sticky photo tiles, magnets & mugs',
    image: '/media/images/demo_photo_prints_1795859581360.jpg',
  },
];

export function DashboardPage() {
  const navigate = useNavigate();
  const {
    isEmbedded,
    shopifyStore,
    shopifyLoading,
    setConnectModalOpen,
    importJobs,
    importedResources,
    customProducts,
  } = useApp();

  const [summary, setSummary] = useState<CatalogSummary | null>(null);
  const [templates, setTemplates] = useState<StoreTemplate[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [sumRes, tplRes] = await Promise.all([
          catalogFetch('/api/catalog/summary'),
          catalogFetch('/api/catalog/templates'),
        ]);
        if (!active) return;
        if (sumRes.ok) {
          setSummary((await sumRes.json()) as CatalogSummary);
        }
        if (tplRes.ok) {
          const data = (await tplRes.json()) as { items: StoreTemplate[] };
          setTemplates(data.items || []);
        }
      } catch (err) {
        console.error('Failed loading dashboard catalog:', err);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const totalAvailable = (summary?.totalProducts || 620) + customProducts.length;
  const totalCategories = summary ? Object.keys(summary.categoryCounts).length : 6;
  const importedProductsCount = importedResources.filter(
    (r) => r.resourceType === 'product' && r.status === 'imported'
  ).length;

  return (
    <div className="space-y-6">
      {/* Welcome banner. Keep pricing out of this copy: it appears in App Store screenshots,
          and Shopify doesn't allow pricing in listing images. */}
      <div className="bg-white border border-[#BBE5D6] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#008060] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-[#1A1C1E]">
              Fill your store with realistic demo products in a few clicks.
            </p>
            <p className="text-xs text-[#616A75] mt-0.5">
              Import single products, collections or a complete store template, and remove everything SeedShop added in one step.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/library')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] transition-colors whitespace-nowrap"
          >
            <Package className="w-3.5 h-3.5" />
            Product Library
          </button>
          <button
            type="button"
            onClick={() => navigate('/templates')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#C9CCCF] bg-white text-[#1A1C1E] text-xs font-semibold hover:bg-[#F7F8F9] transition-colors whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" />
            Store Templates
          </button>
        </div>
      </div>

      {/* Inside the Shopify admin the store connects automatically; only a failure needs a prompt. */}
      {isEmbedded && !shopifyStore && !shopifyLoading && (
        <div className="bg-white border border-[#E1E3E5] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Store className="w-5 h-5 text-[#4A5056] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-[#1A1C1E]">SeedShop couldn&apos;t reach your store</h2>
              <p className="text-xs text-[#616A75] mt-0.5">
                This is usually temporary. Reload SeedShop to connect again.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A1C1E] text-white text-xs font-semibold hover:bg-[#2E3236] transition-colors whitespace-nowrap shrink-0"
          >
            Reload
          </button>
        </div>
      )}

      {/* Store Connection Prompt if Disconnected (standalone website) */}
      {!isEmbedded && !shopifyStore && (
        <div className="bg-white border border-[#E1E3E5] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Store className="w-5 h-5 text-[#4A5056] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-[#1A1C1E]">
                Connect a Shopify development or production store
              </h2>
              <p className="text-xs text-[#616A75] mt-0.5">
                Authenticate with Shopify OAuth or a Custom App Admin API token to import live products, variants, images, and collections.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A1C1E] text-white text-xs font-semibold hover:bg-[#2E3236] transition-colors whitespace-nowrap shrink-0"
          >
            Connect Shopify Store
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E1E3E5] rounded-xl p-5">
          <p className="text-xs font-medium text-[#616A75]">Available Demo Products</p>
          <p className="text-2xl font-display font-bold font-mono-nums text-[#1A1C1E] mt-1.5">
            {totalAvailable}
          </p>
          <p className="text-[11px] text-[#616A75] mt-1">
            Across {totalCategories} retail categories
          </p>
        </div>

        <div className="bg-white border border-[#E1E3E5] rounded-xl p-5">
          <p className="text-xs font-medium text-[#616A75]">Imported to Shopify</p>
          <p className="text-2xl font-display font-bold font-mono-nums text-[#008060] mt-1.5">
            {importedProductsCount}
          </p>
          <p className="text-[11px] text-[#616A75] mt-1">
            Tracked for safe 1-click reset
          </p>
        </div>

        <div className="bg-white border border-[#E1E3E5] rounded-xl p-5">
          <p className="text-xs font-medium text-[#616A75]">Product Categories</p>
          <p className="text-2xl font-display font-bold font-mono-nums text-[#1A1C1E] mt-1.5">
            {totalCategories}
          </p>
          <p className="text-[11px] text-[#616A75] mt-1">
            {summary?.totalCollections || 26} curated collections
          </p>
        </div>

        <div className="bg-white border border-[#E1E3E5] rounded-xl p-5">
          <p className="text-xs font-medium text-[#616A75]">Store Templates</p>
          <p className="text-2xl font-display font-bold font-mono-nums text-[#1A1C1E] mt-1.5">
            {summary?.totalTemplates || 6}
          </p>
          <p className="text-[11px] text-[#616A75] mt-1">Full store presets ready</p>
        </div>
      </div>

      {/* Product Categories */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#1A1C1E]">
            Browse by Category
          </h2>
          <button
            type="button"
            onClick={() => navigate('/library')}
            className="text-xs font-medium text-[#005BD3] hover:underline inline-flex items-center gap-1"
          >
            View all products
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {CATEGORY_CARDS.map((cat) => {
            const count = summary?.categoryCounts?.[cat.name] ?? 100;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => navigate(`/library?category=${encodeURIComponent(cat.name)}`)}
                className="group bg-white border border-[#E1E3E5] rounded-xl overflow-hidden text-left hover:border-[#008060] transition-colors flex flex-col"
              >
                <div className="aspect-[4/3] w-full bg-[#F7F8F9] overflow-hidden">
                  <img
                    src={cat.image}
                    alt={cat.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                </div>
                <div className="p-3.5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#1A1C1E]">
                        {cat.name}
                      </span>
                      <span className="text-xs font-mono-nums text-[#616A75]">
                        {count}
                      </span>
                    </div>
                    <p className="text-xs text-[#616A75] mt-1 line-clamp-2">
                      {cat.subtitle}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick Store Templates & Recent Activity Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Store Templates Quick Access */}
        <section className="bg-white border border-[#E1E3E5] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#1A1C1E]">
                Ready-Made Store Templates
              </h2>
              <p className="text-xs text-[#616A75] mt-0.5">
                Populate products, variants, images, and collections together.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/templates')}
              className="text-xs font-medium text-[#005BD3] hover:underline whitespace-nowrap"
            >
              Open templates
            </button>
          </div>

          <div className="divide-y divide-[#E1E3E5] flex-1">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#1A1C1E] truncate">
                    {tpl.name}
                  </p>
                  <p className="text-xs text-[#616A75] font-mono-nums">
                    {tpl.productCount} products &middot; {tpl.collectionCount} collections
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/templates?preview=${encodeURIComponent(tpl.id)}`)}
                  className="px-3 py-1.5 rounded-lg border border-[#C9CCCF] bg-white text-xs font-medium text-[#1A1C1E] hover:bg-[#F7F8F9] transition-colors whitespace-nowrap shrink-0"
                >
                  Preview
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Recent Import Activity */}
        <section className="bg-white border border-[#E1E3E5] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#1A1C1E]">
                Recent Import Activity
              </h2>
              <p className="text-xs text-[#616A75] mt-0.5">
                Latest Shopify GraphQL import jobs and outcomes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/history')}
              className="text-xs font-medium text-[#005BD3] hover:underline whitespace-nowrap"
            >
              Full history
            </button>
          </div>

          {importJobs.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <Clock className="w-7 h-7 text-[#8C9196] mb-2" />
              <p className="text-sm font-medium text-[#1A1C1E]">No imports recorded yet</p>
              <p className="text-xs text-[#616A75] mt-1 max-w-xs">
                Connect your Shopify store and import products from the Product Library or Store Templates.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E1E3E5]">
              {importJobs.slice(0, 5).map((job) => (
                <div
                  key={job.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#1A1C1E] truncate">
                      {job.templateName || `${job.jobType.toUpperCase()} Import (${job.totalCount} items)`}
                    </p>
                    <p className="text-[#616A75] font-mono-nums mt-0.5">
                      {job.shopDomain} &middot;{' '}
                      {new Date(job.createdAtMs).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        job.failedCount > 0 ? 'text-[#D72C0D]' : 'text-[#008060]'
                      }`}
                    >
                      {job.failedCount > 0 ? (
                        <AlertCircle className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span className="font-mono-nums">
                        {job.successCount}/{job.totalCount}
                      </span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

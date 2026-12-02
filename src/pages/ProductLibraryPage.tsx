import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  UploadCloud,
  Eye,
  Plus,
  LayoutGrid,
  List,
  CheckSquare,
  Square,
  ChevronLeft,
  ChevronRight,
  Loader2,
  X,
  CheckCircle2,
} from 'lucide-react';
import { CATEGORIES, type CategoryName, type DemoProduct } from '../shared/types.ts';
import { useApp } from '../context/AppContext.tsx';
import { ProductPreviewDrawer } from '../components/ProductPreviewDrawer.tsx';
import { catalogFetch } from '../lib/catalogApi.ts';

interface ProductsApiResponse {
  items: DemoProduct[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  productTypes: string[];
}

export function ProductLibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCat = searchParams.get('category') || 'All';

  const { customProducts, addCustomProduct, startProductImport, user, importedProductIds, refreshImportedResources } = useApp();
  useEffect(() => {
    refreshImportedResources();
  }, [refreshImportedResources]);

  const [category, setCategory] = useState<string>(initialCat);
  const [productType, setProductType] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [data, setData] = useState<ProductsApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectingCategory, setSelectingCategory] = useState<boolean>(false);
  const [importingBusy, setImportingBusy] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [previewProduct, setPreviewProduct] = useState<DemoProduct | null>(null);
  const [showAddCustom, setShowAddCustom] = useState<boolean>(false);
  const [customForm, setCustomForm] = useState({
    title: '',
    description: '',
    price: '49.00',
    category: 'Fashion' as CategoryName,
    productType: 'Apparel',
    vendor: 'SeedShop Studio',
    sku: 'CUSTOM-001',
    tags: 'custom, demo',
    status: 'ACTIVE' as 'ACTIVE' | 'DRAFT',
  });
  const [customSaving, setCustomSaving] = useState(false);

  // Sync URL category param
  useEffect(() => {
    const paramCat = searchParams.get('category');
    if (paramCat && paramCat !== category) {
      setCategory(paramCat);
      setPage(1);
    }
  }, [searchParams, category]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        category,
        productType,
        status: statusFilter,
        search: debouncedSearch,
        page: String(page),
        limit: '24',
      });
      const res = await catalogFetch(`/api/catalog/products?${params.toString()}`);
      if (res.ok) {
        setData((await res.json()) as ProductsApiResponse);
      }
    } catch (err) {
      console.error('Failed loading catalog products:', err);
    } finally {
      setLoading(false);
    }
  }, [category, productType, statusFilter, debouncedSearch, page]);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  // Merge user custom Firestore products on page 1 when matching filters
  const visibleItems = useMemo(() => {
    const baseItems = data?.items || [];
    if (page !== 1) return baseItems;
    const matchingCustom = customProducts.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (
        debouncedSearch &&
        !p.title.toLowerCase().includes(debouncedSearch.toLowerCase()) &&
        !p.sku.toLowerCase().includes(debouncedSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
    return [...matchingCustom, ...baseItems];
  }, [data, customProducts, page, category, statusFilter, debouncedSearch]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectPageItems = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of visibleItems) {
        if (!importedProductIds.has(item.id)) next.add(item.id);
      }
      return next;
    });
  };

  const selectAllMatching = async () => {
    setSelectingCategory(true);
    try {
      const params = new URLSearchParams({
        category,
        productType,
        status: statusFilter,
        search: debouncedSearch,
        idsOnly: 'true',
      });
      const res = await catalogFetch(`/api/catalog/products?${params.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as { ids: string[] };
        const next = new Set(json.ids.filter((id) => !importedProductIds.has(id)));
        for (const cp of customProducts) {
          if ((category === 'All' || cp.category === category) && !importedProductIds.has(cp.id)) next.add(cp.id);
        }
        setSelectedIds(next);
      }
    } finally {
      setSelectingCategory(false);
    }
  };

  const handleBulkImport = async () => {
    if (selectedIds.size === 0) return;
    setActionError(null);
    setImportingBusy(true);
    try {
      const customSet = new Map(customProducts.map((p) => [p.id, p]));
      const builtInIds: string[] = [];
      const customSelected: DemoProduct[] = [];
      for (const id of selectedIds) {
        if (importedProductIds.has(id)) continue;
        const cp = customSet.get(id);
        if (cp) customSelected.push(cp);
        else builtInIds.push(id);
      }
      await startProductImport(builtInIds, customSelected);
      setSelectedIds(new Set());
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to start import.');
    } finally {
      setImportingBusy(false);
    }
  };

  const handleQuickImportSingle = async (item: DemoProduct) => {
    setActionError(null);
    setImportingBusy(true);
    try {
      await startProductImport(
        item.isCustom ? [] : [item.id],
        item.isCustom ? [item] : []
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to import product.');
    } finally {
      setImportingBusy(false);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomSaving(true);
    setActionError(null);
    try {
      await addCustomProduct({
        title: customForm.title,
        description: customForm.description,
        price: Number(customForm.price),
        category: customForm.category,
        productType: customForm.productType,
        vendor: customForm.vendor,
        sku: customForm.sku,
        tags: customForm.tags.split(','),
        status: customForm.status,
      });
      setShowAddCustom(false);
      setCustomForm({
        title: '',
        description: '',
        price: '49.00',
        category: 'Fashion',
        productType: 'Apparel',
        vendor: 'SeedShop Studio',
        sku: 'CUSTOM-002',
        tags: 'custom, demo',
        status: 'ACTIVE',
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save custom product.');
    } finally {
      setCustomSaving(false);
    }
  };

  const handleCategoryChange = (nextCat: string) => {
    setCategory(nextCat);
    setProductType('All');
    setPage(1);
    if (nextCat === 'All') {
      searchParams.delete('category');
    } else {
      searchParams.set('category', nextCat);
    }
    setSearchParams(searchParams, { replace: true });
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-[#1A1C1E]">
            Product Library
          </h2>
          <p className="text-xs text-[#616A75] mt-0.5">
            Search, preview, and bulk-import realistic demo products with variants and studio imagery.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {user && (
            <button
              type="button"
              onClick={() => setShowAddCustom(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C9CCCF] bg-white text-xs font-semibold text-[#1A1C1E] hover:bg-[#F7F8F9] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Custom Product
            </button>
          )}
          <div className="inline-flex items-center p-1 bg-[#E4E5E7] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-md ${
                viewMode === 'grid' ? 'bg-white text-[#1A1C1E] shadow-xs' : 'text-[#616A75]'
              }`}
              aria-label="Grid view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-md ${
                viewMode === 'table' ? 'bg-white text-[#1A1C1E] shadow-xs' : 'text-[#616A75]'
              }`}
              aria-label="Table view"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Category Filter Tabs + Search */}
      <div className="bg-white border border-[#E1E3E5] rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {['All', ...CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => handleCategoryChange(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                category === cat
                  ? 'bg-[#1A1C1E] text-white'
                  : 'bg-[#F1F2F4] text-[#4A5056] hover:bg-[#E4E5E7]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-[#616A75] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product title, SKU, vendor, or tag..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-[#C9CCCF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#008060] focus:border-transparent"
            />
          </div>

          <select
            value={productType}
            onChange={(e) => {
              setProductType(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium border border-[#C9CCCF] rounded-lg bg-white text-[#1A1C1E]"
          >
            <option value="All">All Product Types</option>
            {(data?.productTypes || []).map((pt) => (
              <option key={pt} value={pt}>
                {pt}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium border border-[#C9CCCF] rounded-lg bg-white text-[#1A1C1E]"
          >
            <option value="All">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="DRAFT">Draft</option>
          </select>
        </div>

        {/* Bulk Action Bar */}
        <div className="pt-3 border-t border-[#E1E3E5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono-nums text-[#616A75]">
              {data ? `${data.total + (page === 1 ? customProducts.length : 0)} products` : 'Loading...'}
            </span>
            {importedProductIds.size > 0 && (
              <>
                <span className="text-[#C9CCCF]" aria-hidden="true">&middot;</span>
                <span className="inline-flex items-center gap-1 text-[#0C5132]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {importedProductIds.size} in your store
                </span>
              </>
            )}
            <span className="text-[#C9CCCF]" aria-hidden="true">&middot;</span>
            <button
              type="button"
              onClick={selectPageItems}
              className="font-medium text-[#005BD3] hover:underline whitespace-nowrap"
            >
              Select page ({visibleItems.filter((i) => !importedProductIds.has(i.id)).length})
            </button>
            <span className="text-[#C9CCCF]" aria-hidden="true">&middot;</span>
            <button
              type="button"
              disabled={selectingCategory}
              onClick={() => void selectAllMatching()}
              className="font-medium text-[#005BD3] hover:underline whitespace-nowrap disabled:opacity-60"
            >
              {selectingCategory
                ? 'Selecting...'
                : `Select all in ${category === 'All' ? 'catalog' : category}`}
            </button>
            {selectedIds.size > 0 && (
              <>
                <span className="text-[#C9CCCF]" aria-hidden="true">&middot;</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="font-medium text-[#616A75] hover:text-[#1A1C1E] whitespace-nowrap"
                >
                  Clear ({selectedIds.size})
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={selectedIds.size === 0 || importingBusy}
            onClick={() => void handleBulkImport()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {importingBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UploadCloud className="w-3.5 h-3.5" />
            )}
            Import Selected ({selectedIds.size})
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg bg-[#FFF4F4] border border-[#FED3D1] text-xs text-[#8E1F0B]">
          {actionError}
        </div>
      )}

      {/* Product Grid or Table */}
      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white border border-[#E1E3E5] rounded-xl h-72 animate-pulse"
            />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="bg-white border border-[#E1E3E5] rounded-xl p-12 text-center">
          <p className="text-sm font-semibold text-[#1A1C1E]">
            No matching demo products
          </p>
          <p className="text-xs text-[#616A75] mt-1">
            Try clearing your search query or switching categories.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {visibleItems.map((item) => {
            const isSelected = selectedIds.has(item.id);
            const inStore = importedProductIds.has(item.id);
            return (
              <div
                key={item.id}
                className={`bg-white border rounded-xl overflow-hidden flex flex-col transition-colors ${
                  isSelected ? 'border-[#008060] ring-1 ring-[#008060]' : 'border-[#E1E3E5]'
                }`}
              >
                <div className="relative aspect-[4/3] bg-[#F7F8F9] overflow-hidden">
                  <img
                    src={item.imagePaths[0]}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {inStore ? (
                    <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#F1F8F5] border border-[#AEE9D1] text-[11px] font-semibold text-[#0C5132] shadow-sm">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      In your store
                    </span>
                  ) : (
                  <button
                    type="button"
                    onClick={() => toggleSelect(item.id)}
                    className="absolute top-2.5 left-2.5 p-1 rounded-md bg-white/95 border border-[#DCDFE3] text-[#1A1C1E] hover:bg-white"
                    aria-label={isSelected ? 'Deselect product' : 'Select product'}
                  >
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-[#008060]" />
                    ) : (
                      <Square className="w-4 h-4 text-[#616A75]" />
                    )}
                  </button>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] text-[#616A75] truncate">
                      {item.category} &middot; {item.vendor}
                    </p>
                    <h3 className="text-sm font-semibold text-[#1A1C1E] line-clamp-2">
                      {item.title}
                    </h3>
                    <p className="text-[11px] font-mono-nums text-[#616A75]">
                      {item.sku} &middot; {item.variants.length} variants
                    </p>
                  </div>

                  <div className="pt-2 border-t border-[#E1E3E5] flex items-center justify-between gap-2">
                    <span className="text-sm font-bold font-mono-nums text-[#1A1C1E]">
                      ${item.price.toFixed(2)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewProduct(item)}
                        className="p-1.5 rounded-lg border border-[#C9CCCF] text-[#4A5056] hover:bg-[#F7F8F9]"
                        title="Preview product details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {inStore ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCDFE3] bg-[#F7F8F9] text-xs font-medium text-[#616A75] whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#008060]" />
                          Imported
                        </span>
                      ) : (
                      <button
                        type="button"
                        disabled={importingBusy}
                        onClick={() => void handleQuickImportSingle(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#008060] text-white text-xs font-medium hover:bg-[#006E52] transition-colors whitespace-nowrap"
                      >
                        Import
                      </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-[#E1E3E5] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F9] border-b border-[#E1E3E5] text-[#616A75]">
              <tr>
                <th className="px-4 py-3 w-10"></th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">SKU</th>
                <th className="px-4 py-3 font-medium text-right">Variants</th>
                <th className="px-4 py-3 font-medium text-right">Price</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E3E5]">
              {visibleItems.map((item) => {
                const isSelected = selectedIds.has(item.id);
                const inStore = importedProductIds.has(item.id);
                return (
                  <tr key={item.id} className="hover:bg-[#F7F8F9]">
                    <td className="px-4 py-2.5">
                      {inStore ? (
                        <CheckCircle2 className="w-4 h-4 text-[#008060]" aria-label="In your store" />
                      ) : (
                      <button
                        type="button"
                        onClick={() => toggleSelect(item.id)}
                        className="text-[#616A75]"
                        aria-label={isSelected ? 'Deselect product' : 'Select product'}
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-[#008060]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <img
                          src={item.imagePaths[0]}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-md object-cover border border-[#E1E3E5] shrink-0"
                        />
                        <div>
                          <p className="font-medium text-[#1A1C1E]">
                            {item.title}
                            {inStore && (
                              <span className="ml-2 align-middle inline-flex px-1.5 py-0.5 rounded bg-[#F1F8F5] border border-[#AEE9D1] text-[10px] font-semibold text-[#0C5132]">
                                In your store
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[#616A75]">{item.vendor}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-[#4A5056]">
                      {item.category} &middot; {item.productType}
                    </td>
                    <td className="px-4 py-2.5 font-mono-nums text-[#616A75]">
                      {item.sku}
                    </td>
                    <td className="px-4 py-2.5 font-mono-nums text-right text-[#4A5056]">
                      {item.variants.length}
                    </td>
                    <td className="px-4 py-2.5 font-mono-nums text-right font-semibold text-[#1A1C1E]">
                      ${item.price.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setPreviewProduct(item)}
                        className="px-2.5 py-1 rounded border border-[#C9CCCF] text-[#1A1C1E] hover:bg-white mr-1.5"
                      >
                        Preview
                      </button>
                      {inStore ? (
                        <span className="inline-flex px-2.5 py-1 rounded border border-[#DCDFE3] bg-[#F7F8F9] font-medium text-[#616A75]">
                          Imported
                        </span>
                      ) : (
                      <button
                        type="button"
                        disabled={importingBusy}
                        onClick={() => void handleQuickImportSingle(item)}
                        className="px-2.5 py-1 rounded bg-[#008060] text-white font-medium hover:bg-[#006E52]"
                      >
                        Import
                      </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs font-mono-nums text-[#616A75]">
            Page {data.page} of {data.totalPages}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#C9CCCF] bg-white text-xs font-medium text-[#1A1C1E] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#C9CCCF] bg-white text-xs font-medium text-[#1A1C1E] disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Product Preview Slide-Over */}
      <ProductPreviewDrawer
        product={previewProduct}
        onClose={() => setPreviewProduct(null)}
      />

      {/* Add Custom Catalog Product Modal */}
      {showAddCustom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white border border-[#E1E3E5] rounded-xl max-w-lg w-full overflow-hidden shadow-lg">
            <div className="px-6 py-4 border-b border-[#E1E3E5] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1A1C1E]">
                Add Custom Demo Product
              </h3>
              <button
                type="button"
                onClick={() => setShowAddCustom(false)}
                className="p-1.5 rounded-lg text-[#616A75] hover:bg-[#F1F2F4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCustom} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#1A1C1E]">Product Title</label>
                <input
                  type="text"
                  required
                  value={customForm.title}
                  onChange={(e) => setCustomForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Merino Travel Overshirt"
                  className="w-full px-3 py-2 text-sm border border-[#C9CCCF] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#1A1C1E]">Category</label>
                  <select
                    value={customForm.category}
                    onChange={(e) =>
                      setCustomForm((f) => ({
                        ...f,
                        category: e.target.value as CategoryName,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-[#C9CCCF] rounded-lg bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#1A1C1E]">Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={customForm.price}
                    onChange={(e) => setCustomForm((f) => ({ ...f, price: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono-nums border border-[#C9CCCF] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#1A1C1E]">Vendor</label>
                  <input
                    type="text"
                    required
                    value={customForm.vendor}
                    onChange={(e) => setCustomForm((f) => ({ ...f, vendor: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#C9CCCF] rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#1A1C1E]">SKU</label>
                  <input
                    type="text"
                    required
                    value={customForm.sku}
                    onChange={(e) => setCustomForm((f) => ({ ...f, sku: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono-nums border border-[#C9CCCF] rounded-lg"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#1A1C1E]">Description</label>
                <textarea
                  rows={3}
                  required
                  value={customForm.description}
                  onChange={(e) => setCustomForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Detailed product description for storefront testing..."
                  className="w-full px-3 py-2 text-sm border border-[#C9CCCF] rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustom(false)}
                  className="px-4 py-2 text-xs font-medium text-[#4A5056] hover:bg-[#F1F2F4] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={customSaving}
                  className="px-4 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] disabled:opacity-60"
                >
                  {customSaving ? 'Saving...' : 'Save to Catalog'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

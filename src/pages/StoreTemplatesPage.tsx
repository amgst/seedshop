import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Layers, UploadCloud, Eye, Check, X, Loader2, FolderPlus } from 'lucide-react';
import type { DemoCollection, DemoProduct, StoreTemplate } from '../shared/types.ts';
import { useApp } from '../context/AppContext.tsx';
import { catalogFetch } from '../lib/catalogApi.ts';

interface TemplateDetail {
  template: StoreTemplate;
  collections: DemoCollection[];
  products: DemoProduct[];
}

export function StoreTemplatesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const previewParam = searchParams.get('preview');

  const { startTemplateImport, startCollectionImport } = useApp();
  const [templates, setTemplates] = useState<StoreTemplate[]>([]);
  const [collections, setCollections] = useState<DemoCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [tplRes, colRes] = await Promise.all([
          catalogFetch('/api/catalog/templates'),
          catalogFetch('/api/catalog/collections'),
        ]);
        if (!active) return;
        if (tplRes.ok) {
          const data = (await tplRes.json()) as { items: StoreTemplate[] };
          setTemplates(data.items || []);
        }
        if (colRes.ok) {
          const data = (await colRes.json()) as { items: DemoCollection[] };
          setCollections(data.items || []);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const openPreview = async (templateId: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      const res = await catalogFetch(`/api/catalog/templates/${encodeURIComponent(templateId)}`);
      if (res.ok) {
        setDetail((await res.json()) as TemplateDetail);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (previewParam) {
      void openPreview(previewParam);
    }
  }, [previewParam]);

  const closePreview = () => {
    setDetail(null);
    if (searchParams.has('preview')) {
      searchParams.delete('preview');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const handleImportTemplate = async (templateId: string) => {
    setError(null);
    setBusyId(templateId);
    try {
      await startTemplateImport(templateId);
      setDetail(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start template import.');
    } finally {
      setBusyId(null);
    }
  };

  const handleImportCollection = async (collectionId: string) => {
    setError(null);
    setBusyId(collectionId);
    try {
      await startCollectionImport(collectionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import collection.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-display font-bold text-[#1A1C1E]">
          Store Templates &amp; Collections
        </h2>
        <p className="text-xs text-[#616A75] mt-0.5">
          Import a complete storefront dataset with products, variants, studio images, and linked collections in one operation.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#FFF4F4] border border-[#FED3D1] text-xs text-[#8E1F0B]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="bg-white border border-[#E1E3E5] rounded-xl h-80 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="bg-white border border-[#E1E3E5] rounded-xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/10] bg-[#F7F8F9] overflow-hidden">
                <img
                  src={tpl.coverImage}
                  alt={tpl.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-display font-bold text-[#1A1C1E]">
                      {tpl.name}
                    </h3>
                    <span className="text-xs font-mono-nums text-[#616A75] whitespace-nowrap">
                      {tpl.productCount} items &middot; {tpl.collectionCount} cols
                    </span>
                  </div>
                  <p className="text-xs text-[#4A5056] leading-relaxed">
                    {tpl.description}
                  </p>
                  <ul className="space-y-1 pt-1">
                    {tpl.highlights.map((h) => (
                      <li
                        key={h}
                        className="flex items-center gap-2 text-xs text-[#616A75]"
                      >
                        <Check className="w-3.5 h-3.5 text-[#008060] shrink-0" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-[#E1E3E5] flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void openPreview(tpl.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#C9CCCF] bg-white text-xs font-semibold text-[#1A1C1E] hover:bg-[#F7F8F9] whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                  </button>
                  <button
                    type="button"
                    disabled={busyId === tpl.id}
                    onClick={() => void handleImportTemplate(tpl.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] disabled:opacity-60 whitespace-nowrap"
                  >
                    {busyId === tpl.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5" />
                    )}
                    Import Store
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Individual Collections Directory */}
      <section className="bg-white border border-[#E1E3E5] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1C1E] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#008060]" />
              Individual Collections ({collections.length})
            </h3>
            <p className="text-xs text-[#616A75] mt-0.5">
              Import a single curated Shopify collection along with its assigned products.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {collections.map((col) => (
            <div
              key={col.id}
              className="p-3.5 rounded-lg border border-[#E1E3E5] flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1A1C1E] truncate">
                  {col.title}
                </p>
                <p className="text-[11px] text-[#616A75] font-mono-nums mt-0.5">
                  {col.category} &middot; {col.productCount} products
                </p>
              </div>
              <button
                type="button"
                disabled={busyId === col.id}
                onClick={() => void handleImportCollection(col.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C9CCCF] bg-white text-xs font-medium text-[#1A1C1E] hover:bg-[#F7F8F9] whitespace-nowrap shrink-0"
              >
                {busyId === col.id ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <FolderPlus className="w-3 h-3" />
                )}
                Import
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Template Preview Modal */}
      {(detail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white border border-[#E1E3E5] rounded-xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-[#E1E3E5] flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#1A1C1E]">
                  {detail ? detail.template.name : 'Loading Template Preview...'}
                </h3>
                {detail && (
                  <p className="text-xs text-[#616A75] font-mono-nums mt-0.5">
                    {detail.products.length} products &middot; {detail.collections.length} collections
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={closePreview}
                className="p-1.5 rounded-lg text-[#616A75] hover:bg-[#F1F2F4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading || !detail ? (
              <div className="p-12 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#008060]" />
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                  <div>
                    <h4 className="text-xs font-semibold text-[#1A1C1E] mb-2.5">
                      Included Collections ({detail.collections.length})
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {detail.collections.map((c) => (
                        <div
                          key={c.id}
                          className="p-3 rounded-lg border border-[#E1E3E5] bg-[#F7F8F9] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1A1C1E] truncate">
                              {c.title}
                            </p>
                            <p className="text-[11px] text-[#616A75] font-mono-nums">
                              {c.productCount} assigned products
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => void handleImportCollection(c.id)}
                            className="px-2.5 py-1 rounded border border-[#C9CCCF] bg-white text-[11px] font-medium hover:bg-[#F1F2F4] whitespace-nowrap"
                          >
                            Import Only
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-[#1A1C1E] mb-2.5">
                      Included Products ({detail.products.length})
                    </h4>
                    <div className="border border-[#E1E3E5] rounded-lg divide-y divide-[#E1E3E5] max-h-72 overflow-y-auto">
                      {detail.products.map((p) => (
                        <div
                          key={p.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={p.imagePaths[0]}
                              alt={p.title}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded object-cover border border-[#E1E3E5] shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-[#1A1C1E] truncate">{p.title}</p>
                              <p className="text-[11px] text-[#616A75] font-mono-nums">
                                {p.sku} &middot; {p.variants.length} variants
                              </p>
                            </div>
                          </div>
                          <span className="font-mono-nums font-semibold text-[#1A1C1E] shrink-0">
                            ${p.price.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-[#E1E3E5] bg-[#F7F8F9] flex items-center justify-between">
                  <button
                    type="button"
                    onClick={closePreview}
                    className="px-4 py-2 rounded-lg border border-[#C9CCCF] bg-white text-xs font-medium text-[#1A1C1E]"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={busyId === detail.template.id}
                    onClick={() => void handleImportTemplate(detail.template.id)}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] disabled:opacity-60 whitespace-nowrap"
                  >
                    {busyId === detail.template.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5" />
                    )}
                    Import Complete {detail.template.name}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

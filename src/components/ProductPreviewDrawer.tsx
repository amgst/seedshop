import React, { useState } from 'react';
import { X, UploadCloud, Loader2, Tag, Layers, Package, CheckCircle2 } from 'lucide-react';
import type { DemoProduct } from '../shared/types.ts';
import { useApp } from '../context/AppContext.tsx';

export function ProductPreviewDrawer({
  product,
  onClose,
}: {
  product: DemoProduct | null;
  onClose: () => void;
}) {
  const { startProductImport, importedProductIds } = useApp();
  const [importing, setImporting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!product) return null;
  const alreadyImported = importedProductIds.has(product.id);

  const handleImportOne = async () => {
    setErr(null);
    setImporting(true);
    try {
      await startProductImport(
        product.isCustom ? [] : [product.id],
        product.isCustom ? [product] : []
      );
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to start import.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
      <div className="bg-white w-full max-w-xl h-full flex flex-col border-l border-[#E1E3E5] shadow-xl">
        <div className="px-6 py-4 border-b border-[#E1E3E5] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-[#616A75]">
              {product.category} &middot; {product.vendor}
            </p>
            <h2 className="text-base font-semibold text-[#1A1C1E] truncate">
              {product.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#616A75] hover:bg-[#F1F2F4]"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Image Showcase */}
          <div className="grid grid-cols-2 gap-3">
            {product.imagePaths.map((img, i) => (
              <div
                key={i}
                className={`rounded-lg overflow-hidden border border-[#E1E3E5] bg-[#F7F8F9] aspect-[4/3] ${
                  // Hero image spans the row when the count is odd (1 or 5), then the rest fill a 2-col grid.
                  i === 0 && product.imagePaths.length % 2 === 1 ? 'col-span-2' : ''
                }`}
              >
                <img
                  src={img}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>

          {/* Core Specs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-[#E1E3E5]">
            <div>
              <p className="text-[11px] text-[#616A75]">Price</p>
              <p className="text-sm font-semibold font-mono-nums text-[#1A1C1E] mt-0.5">
                ${product.price.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#616A75]">SKU</p>
              <p className="text-xs font-mono-nums text-[#1A1C1E] mt-1">{product.sku}</p>
            </div>
            <div>
              <p className="text-[11px] text-[#616A75]">Type</p>
              <p className="text-xs font-medium text-[#1A1C1E] mt-1">{product.productType}</p>
            </div>
            <div>
              <p className="text-[11px] text-[#616A75]">Status</p>
              <p className="text-xs font-medium text-[#008060] mt-1">{product.status}</p>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-[#1A1C1E]">Description</h3>
            <p className="text-sm text-[#4A5056] leading-relaxed">{product.description}</p>
          </div>

          {/* Options */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#1A1C1E] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#616A75]" />
              Product Options
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {product.options.map((opt) => (
                <div
                  key={opt.name}
                  className="p-3 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5]"
                >
                  <p className="text-xs font-medium text-[#1A1C1E]">{opt.name}</p>
                  <p className="text-xs text-[#616A75] mt-1">{opt.values.join(' · ')}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Variants Table */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#1A1C1E] flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-[#616A75]" />
              Variants ({product.variants.length})
            </h3>
            <div className="border border-[#E1E3E5] rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F8F9] border-b border-[#E1E3E5] text-[#616A75]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Variant</th>
                    <th className="px-3 py-2 font-medium">SKU</th>
                    <th className="px-3 py-2 font-medium text-right">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E3E5]">
                  {product.variants.map((v) => (
                    <tr key={v.id}>
                      <td className="px-3 py-2 text-[#1A1C1E] font-medium">{v.title}</td>
                      <td className="px-3 py-2 font-mono-nums text-[#616A75]">{v.sku}</td>
                      <td className="px-3 py-2 font-mono-nums text-right text-[#1A1C1E]">
                        ${v.price}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tags */}
          {product.tags.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-[#1A1C1E] flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#616A75]" />
                Tags
              </h3>
              <p className="text-xs text-[#616A75]">{product.tags.join(' · ')}</p>
            </div>
          )}

          {err && (
            <p className="text-xs text-[#D72C0D] bg-[#FFF4F4] border border-[#FED3D1] rounded-lg p-3">
              {err}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#E1E3E5] bg-[#F7F8F9] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#C9CCCF] bg-white text-xs font-medium text-[#1A1C1E] hover:bg-[#F1F2F4] whitespace-nowrap"
          >
            Close
          </button>
          {alreadyImported ? (
            <span className="inline-flex items-center gap-2 px-5 py-2 rounded-lg border border-[#AEE9D1] bg-[#F1F8F5] text-xs font-semibold text-[#0C5132] whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Already in your store
            </span>
          ) : (
          <button
            type="button"
            disabled={importing}
            onClick={() => void handleImportOne()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#008060] text-white text-xs font-semibold hover:bg-[#006E52] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UploadCloud className="w-3.5 h-3.5" />
            )}
            Import Product to Shopify
          </button>
          )}
        </div>
      </div>
    </div>
  );
}

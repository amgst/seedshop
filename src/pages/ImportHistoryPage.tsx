import React, { useEffect, useMemo, useState } from 'react';
import {
  Trash2,
  CheckCircle2,
  AlertCircle,
  Search,
  CheckSquare,
  Square,
  Loader2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useApp, type StoredImportedResource } from '../context/AppContext.tsx';
import type { CleanupResultItem } from '../shared/types.ts';

export function ImportHistoryPage() {
  const {
    importedResources,
    importJobs,
    cleanupResources,
    shopifyStore,
    setConnectModalOpen,
    refreshImportedResources,
  } = useApp();
  useEffect(() => {
    refreshImportedResources();
  }, [refreshImportedResources]);

  const [tab, setTab] = useState<'resources' | 'jobs'>('resources');
  const [typeFilter, setTypeFilter] = useState<'all' | 'product' | 'collection'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'imported' | 'removed' | 'failed'>('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [confirmMode, setConfirmMode] = useState<'selected' | 'all' | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [cleaning, setCleaning] = useState(false);
  const [cleanupReport, setCleanupReport] = useState<CleanupResultItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeImported = useMemo(
    () => importedResources.filter((r) => r.status === 'imported'),
    [importedResources]
  );

  const filteredResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return importedResources.filter((r) => {
      if (typeFilter !== 'all' && r.resourceType !== typeFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !r.shopifyResourceId.toLowerCase().includes(q) &&
        !(r.templateName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [importedResources, typeFilter, statusFilter, search]);

  const toggleSelect = (item: StoredImportedResource) => {
    if (item.status !== 'imported') return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };

  const openConfirmModal = (mode: 'selected' | 'all') => {
    if (!shopifyStore) {
      setConnectModalOpen(true);
      return;
    }
    setError(null);
    setConfirmText('');
    setConfirmMode(mode);
  };

  const handleConfirmCleanup = async () => {
    if (confirmText.trim() !== 'DELETE DEMO DATA') return;
    const targets =
      confirmMode === 'all'
        ? activeImported
        : activeImported.filter((r) => selectedIds.has(r.id));

    if (targets.length === 0) {
      setConfirmMode(null);
      return;
    }

    setCleaning(true);
    setError(null);
    try {
      const res = await cleanupResources(
        targets.map((t) => ({
          id: t.id,
          resourceType: t.resourceType,
          shopifyResourceId: t.shopifyResourceId,
          title: t.title,
        }))
      );
      setCleanupReport(res);
      setSelectedIds(new Set());
      setConfirmMode(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove SeedShop resources.');
    } finally {
      setCleaning(false);
    }
  };

  const pendingDeleteCount =
    confirmMode === 'all' ? activeImported.length : selectedIds.size;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-[#1A1C1E]">
            Import History &amp; Safe Cleanup
          </h2>
          <p className="text-xs text-[#616A75] mt-0.5">
            Audit every Shopify product and collection created by SeedShop, or safely remove only SeedShop items.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => openConfirmModal('selected')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D72C0D] bg-white text-[#D72C0D] text-xs font-semibold hover:bg-[#FFF4F4] whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove Selected ({selectedIds.size})
            </button>
          )}
          <button
            type="button"
            disabled={activeImported.length === 0}
            onClick={() => openConfirmModal('all')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D72C0D] text-white text-xs font-semibold hover:bg-[#B8220A] disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Reset All Demo Data ({activeImported.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#FFF4F4] border border-[#FED3D1] text-xs text-[#8E1F0B]">
          {error}
        </div>
      )}

      {cleanupReport && (
        <div className="bg-white border border-[#BBE5D6] rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="text-xs text-[#005E46]">
            <span className="font-semibold">Cleanup complete:</span>{' '}
            {cleanupReport.filter((r) => r.status === 'deleted' || r.status === 'not_found').length} removed from Shopify,{' '}
            {cleanupReport.filter((r) => r.status === 'failed').length} failed. Only resources tracked by SeedShop were modified.
          </div>
          <button
            type="button"
            onClick={() => setCleanupReport(null)}
            className="text-xs text-[#616A75] hover:text-[#1A1C1E]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#E4E5E7] rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('resources')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
            tab === 'resources' ? 'bg-white text-[#1A1C1E] shadow-xs' : 'text-[#616A75]'
          }`}
        >
          Imported Resources ({importedResources.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('jobs')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
            tab === 'jobs' ? 'bg-white text-[#1A1C1E] shadow-xs' : 'text-[#616A75]'
          }`}
        >
          Import Jobs ({importJobs.length})
        </button>
      </div>

      {tab === 'resources' ? (
        <div className="bg-white border border-[#E1E3E5] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E1E3E5] flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#616A75] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by product name, Shopify ID, or template..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#C9CCCF] rounded-lg"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
              className="px-3 py-1.5 text-xs border border-[#C9CCCF] rounded-lg bg-white"
            >
              <option value="all">All Types</option>
              <option value="product">Products</option>
              <option value="collection">Collections</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-3 py-1.5 text-xs border border-[#C9CCCF] rounded-lg bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="imported">Imported</option>
              <option value="removed">Removed</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          {filteredResources.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-semibold text-[#1A1C1E]">
                No imported resources found
              </p>
              <p className="text-xs text-[#616A75] mt-1">
                Products and collections imported through SeedShop appear here with their Shopify resource IDs.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F8F9] border-b border-[#E1E3E5] text-[#616A75]">
                  <tr>
                    <th className="px-4 py-3 w-10"></th>
                    <th className="px-4 py-3 font-medium">Resource Name</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Shopify ID</th>
                    <th className="px-4 py-3 font-medium">Template</th>
                    <th className="px-4 py-3 font-medium">Import Date</th>
                    <th className="px-4 py-3 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E3E5]">
                  {filteredResources.map((item) => {
                    const isSelected = selectedIds.has(item.id);
                    const canSelect = item.status === 'imported';
                    return (
                      <tr key={item.id} className="hover:bg-[#F7F8F9]">
                        <td className="px-4 py-3">
                          {canSelect && (
                            <button
                              type="button"
                              onClick={() => toggleSelect(item)}
                              className="text-[#616A75]"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-[#008060]" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#1A1C1E]">{item.title}</p>
                          <p className="text-[11px] text-[#616A75] font-mono-nums">
                            {item.shopDomain}
                          </p>
                        </td>
                        <td className="px-4 py-3 capitalize text-[#4A5056]">
                          {item.resourceType}
                        </td>
                        <td className="px-4 py-3 font-mono-nums text-[#4A5056]">
                          #{item.shopifyResourceId}
                        </td>
                        <td className="px-4 py-3 text-[#4A5056]">
                          {item.templateName || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono-nums text-[#616A75]">
                          {new Date(item.createdAtMs).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {item.status === 'imported' && (
                            <span className="inline-flex items-center gap-1 font-medium text-[#008060]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Imported
                            </span>
                          )}
                          {item.status === 'removed' && (
                            <span className="text-[#616A75] font-medium">Removed</span>
                          )}
                          {item.status === 'failed' && (
                            <span
                              title={item.errorMessage}
                              className="inline-flex items-center gap-1 font-medium text-[#D72C0D]"
                            >
                              <AlertCircle className="w-3.5 h-3.5" />
                              Failed
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#E1E3E5] rounded-xl overflow-x-auto">
          {importJobs.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-semibold text-[#1A1C1E]">No import jobs yet</p>
              <p className="text-xs text-[#616A75] mt-1">
                Start an import from the Product Library or Store Templates.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8F9] border-b border-[#E1E3E5] text-[#616A75]">
                <tr>
                  <th className="px-4 py-3 font-medium">Job</th>
                  <th className="px-4 py-3 font-medium">Store</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium text-right">Succeeded</th>
                  <th className="px-4 py-3 font-medium text-right">Failed</th>
                  <th className="px-4 py-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E3E5]">
                {importJobs.map((job) => (
                  <tr key={job.id}>
                    <td className="px-4 py-3 font-medium text-[#1A1C1E]">
                      {job.templateName || `${job.jobType.toUpperCase()} Import (${job.totalCount})`}
                    </td>
                    <td className="px-4 py-3 font-mono-nums text-[#616A75]">
                      {job.shopDomain}
                    </td>
                    <td className="px-4 py-3 font-mono-nums text-[#616A75]">
                      {new Date(job.createdAtMs).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono-nums text-right text-[#008060] font-semibold">
                      {job.successCount}
                    </td>
                    <td className="px-4 py-3 font-mono-nums text-right text-[#D72C0D]">
                      {job.failedCount}
                    </td>
                    <td className="px-4 py-3 text-right capitalize font-medium text-[#1A1C1E]">
                      {job.status.replace(/_/g, ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Destructive Cleanup Confirmation Modal */}
      {confirmMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white border border-[#E1E3E5] rounded-xl max-w-md w-full overflow-hidden shadow-lg">
            <div className="px-6 py-4 border-b border-[#E1E3E5] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#D72C0D]">
                <ShieldAlert className="w-5 h-5" />
                <h3 className="text-base font-semibold">Confirm Safe SeedShop Cleanup</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmMode(null)}
                className="p-1 rounded-lg text-[#616A75] hover:bg-[#F1F2F4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-[#4A5056] leading-relaxed">
                This will permanently delete{' '}
                <strong className="font-mono-nums text-[#1A1C1E]">
                  {pendingDeleteCount}
                </strong>{' '}
                Shopify products and collections created by SeedShop on{' '}
                <span className="font-mono-nums">{shopifyStore?.shopDomain}</span>.
                Products or collections created outside SeedShop will never be modified or deleted.
              </p>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#1A1C1E]">
                  Type <span className="font-mono-nums font-bold">DELETE DEMO DATA</span> to confirm
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE DEMO DATA"
                  className="w-full px-3 py-2 text-xs font-mono-nums border border-[#C9CCCF] rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmMode(null)}
                  className="px-4 py-2 rounded-lg border border-[#C9CCCF] text-xs font-medium text-[#1A1C1E]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={cleaning || confirmText.trim() !== 'DELETE DEMO DATA'}
                  onClick={() => void handleConfirmCleanup()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D72C0D] text-white text-xs font-semibold hover:bg-[#B8220A] disabled:opacity-40"
                >
                  {cleaning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Delete SeedShop Items
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React from 'react';
import { CheckCircle2, AlertCircle, Loader2, X, SkipForward } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

export function ImportProgressModal() {
  const { activeJob, dismissActiveJob } = useApp();

  if (!activeJob) return null;

  const pct =
    activeJob.totalCount > 0
      ? Math.round((activeJob.processedCount / activeJob.totalCount) * 100)
      : 0;
  const isDone = activeJob.status !== 'running';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white border border-[#E1E3E5] rounded-xl max-w-2xl w-full overflow-hidden shadow-lg flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-[#E1E3E5] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#1A1C1E]">
              {isDone ? 'Shopify Import Summary' : 'Importing to Shopify'}
            </h2>
            <p className="text-xs text-[#616A75] mt-0.5">
              Target store: <span className="font-mono-nums">{activeJob.shopDomain}</span>
              {activeJob.templateName ? ` · ${activeJob.templateName}` : ''}
            </p>
          </div>
          {isDone && (
            <button
              type="button"
              onClick={dismissActiveJob}
              className="p-1.5 rounded-lg text-[#616A75] hover:bg-[#F1F2F4]"
              aria-label="Close summary"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Progress Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#1A1C1E] flex items-center gap-2">
                {!isDone && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#008060]" />}
                {isDone
                  ? `Completed ${activeJob.processedCount} of ${activeJob.totalCount} items`
                  : activeJob.currentItemTitle || 'Preparing Shopify GraphQL mutations...'}
              </span>
              <span className="font-mono-nums font-semibold text-[#1A1C1E]">{pct}%</span>
            </div>
            <div className="w-full h-2.5 bg-[#EBEBEB] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#008060] transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            {typeof activeJob.throttleRemaining === 'number' && (
              <p className="text-[11px] font-mono-nums text-[#616A75]">
                Shopify GraphQL bucket points available: {activeJob.throttleRemaining}
              </p>
            )}
          </div>

          {/* 3-Column Metrics */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-[#F1F8F5] border border-[#BBE5D6]">
              <p className="text-[11px] text-[#005E46] font-medium">Imported</p>
              <p className="text-xl font-display font-bold font-mono-nums text-[#005E46] mt-0.5">
                {activeJob.successCount}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#F7F8F9] border border-[#E1E3E5]">
              <p className="text-[11px] text-[#616A75] font-medium">Duplicates Skipped</p>
              <p className="text-xl font-display font-bold font-mono-nums text-[#1A1C1E] mt-0.5">
                {activeJob.skippedDuplicatesCount}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#FFF4F4] border border-[#FED3D1]">
              <p className="text-[11px] text-[#8E1F0B] font-medium">Failed</p>
              <p className="text-xl font-display font-bold font-mono-nums text-[#8E1F0B] mt-0.5">
                {activeJob.failedCount}
              </p>
            </div>
          </div>

          {/* Live Results Feed */}
          <div className="border border-[#E1E3E5] rounded-lg divide-y divide-[#E1E3E5] max-h-64 overflow-y-auto">
            {activeJob.results.length === 0 ? (
              <div className="p-4 text-xs text-[#616A75] text-center">
                Connecting to Shopify Admin GraphQL API (2025-01)...
              </div>
            ) : (
              activeJob.results
                .slice()
                .reverse()
                .map((item, idx) => (
                  <div
                    key={`${item.demoKey}-${idx}`}
                    className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-medium text-[#1A1C1E] truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#616A75] font-mono-nums">
                        {item.resourceType === 'collection' ? 'Collection' : 'Product'}
                        {item.shopifyResourceId ? ` · ID #${item.shopifyResourceId}` : ''}
                      </p>
                      {item.warningMessage && (
                        <p className="text-[11px] text-[#8A6116]">{item.warningMessage}</p>
                      )}
                      {item.errorMessage && (
                        <p className="text-[11px] text-[#D72C0D]">{item.errorMessage}</p>
                      )}
                    </div>
                    <div className="shrink-0 flex items-center gap-1 font-medium whitespace-nowrap">
                      {item.status === 'imported' && (
                        <span className="inline-flex items-center gap-1 text-[#008060]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Imported
                        </span>
                      )}
                      {item.status === 'skipped_duplicate' && (
                        <span className="inline-flex items-center gap-1 text-[#616A75]">
                          <SkipForward className="w-3.5 h-3.5" />
                          Already exists
                        </span>
                      )}
                      {item.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 text-[#D72C0D]">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Failed
                        </span>
                      )}
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-[#E1E3E5] bg-[#F7F8F9] flex items-center justify-between">
          <span className="text-xs text-[#616A75]">
            {isDone
              ? 'All items processed and logged to Import History.'
              : 'Throttling & duplicate checks active. Keep this window open or check Import History.'}
          </span>
          {isDone && (
            <button
              type="button"
              onClick={dismissActiveJob}
              className="px-4 py-2 rounded-lg bg-[#1A1C1E] text-white text-xs font-semibold hover:bg-[#2E3236] transition-colors whitespace-nowrap"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

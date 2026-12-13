import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  RefreshCw,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi } from '../services/veilopsApi';
import { DEMO_AI_INSIGHTS } from '../data/demoData';
import type {
  AiInsight,
  ApiState,
  InsightCategory,
} from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { SeverityBadge, StatusIndicator, nodeStatusTone } from '../components/ui/StatusBadge';
import { DetailDrawer } from '../components/ui/DetailDrawer';

export function AiInsightsPage() {
  const { mode, token, activeOrgId, timeRange } = useVeilops();
  const [state, setState] = useState<ApiState<AiInsight[]>>({
    status: 'idle',
    data: null,
  });
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InsightCategory>('all');
  const [selected, setSelected] = useState<AiInsight | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadInsights = useCallback(async () => {
    if (mode === 'demo') {
      setState({
        status: 'success',
        data: DEMO_AI_INSIGHTS,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }
    setState((s) => ({ ...s, status: 'loading' }));
    const res = await veilopsApi.getAiInsights(
      { token, organizationId: activeOrgId },
      timeRange
    );
    setState(res);
  }, [mode, token, activeOrgId, timeRange]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const handleStatusUpdate = async (
    insight: AiInsight,
    nextStatus: 'acknowledged' | 'dismissed'
  ) => {
    setActionError(null);
    if (mode === 'demo') {
      setState((prev) => ({
        ...prev,
        data: (prev.data ?? []).map((item) =>
          item.id === insight.id ? { ...item, status: nextStatus } : item
        ),
      }));
      if (selected?.id === insight.id) {
        setSelected({ ...insight, status: nextStatus });
      }
      return;
    }

    const res = await veilopsApi.updateAiInsightStatus(
      { token, organizationId: activeOrgId },
      insight.id,
      nextStatus
    );
    if (res.status !== 'success') {
      setActionError(res.error || 'Failed to update AI insight status.');
      return;
    }
    loadInsights();
  };

  const insights = state.data ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return insights.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.summary.toLowerCase().includes(q) &&
        !item.affectedNode.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [insights, search, categoryFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            AI Insights &amp; Anomaly Detection
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Automated AIOps root-cause analysis, capacity forecasts, and behavioral security signals.
          </p>
        </div>

        <button
          type="button"
          onClick={loadInsights}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Insights
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#0D131F] p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search insights by title, summary, or affected node..."
            className="w-full rounded-lg border border-slate-800 bg-[#070B12] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center rounded-lg border border-slate-800 bg-[#070B12] p-0.5">
          {(['all', 'anomaly', 'security', 'capacity', 'optimization'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            )
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {actionError}
        </div>
      )}

      <DataStateWrapper
        state={state}
        onRetry={loadInsights}
        emptyIcon={<Sparkles className="h-6 w-6 text-cyan-400" />}
        emptyTitle="No AI insights available yet."
        emptyDescription="Insights will appear when sufficient monitoring data is received."
      >
        {() => (
          <div className="space-y-3">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#0D131F] p-10 text-center text-sm text-slate-400">
                No AI insights match the active search or category filter.
              </div>
            ) : (
              filtered.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelected(item)}
                  className="cursor-pointer rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 transition hover:border-slate-700"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="capitalize font-medium text-cyan-300">
                          {item.category}
                        </span>
                        <span>·</span>
                        <span className="font-mono">{item.affectedNode}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {item.confidencePct}% confidence
                        </span>
                        <span>·</span>
                        <span>{new Date(item.detectedAt).toLocaleString()}</span>
                      </div>

                      <h3 className="mt-2 text-base font-semibold text-slate-100">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-sm text-slate-400">
                        {item.summary}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <SeverityBadge severity={item.severity} />
                      <StatusIndicator
                        tone={nodeStatusTone(
                          item.status === 'new' ? 'pending' : item.status
                        )}
                        label={item.status}
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
                    <p className="text-xs text-slate-300">
                      <span className="font-medium text-slate-400">
                        Recommendation:{' '}
                      </span>
                      {item.recommendation}
                    </p>
                    <div
                      className="flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.status !== 'acknowledged' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(item, 'acknowledged')}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          Acknowledge
                        </button>
                      )}
                      {item.status !== 'dismissed' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(item, 'dismissed')}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-400 hover:text-slate-200"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Dismiss
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </DataStateWrapper>

      <DetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        subtitle={
          selected
            ? `${selected.affectedNode} · ${selected.confidencePct}% confidence`
            : ''
        }
      >
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center gap-2">
              <SeverityBadge severity={selected.severity} />
              <StatusIndicator
                tone={nodeStatusTone(
                  selected.status === 'new' ? 'pending' : selected.status
                )}
                label={selected.status}
              />
            </div>

            <div>
              <h4 className="text-xs font-medium text-slate-400">Analysis</h4>
              <p className="mt-1.5 leading-relaxed text-slate-200">
                {selected.summary}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-4">
              <h4 className="text-xs font-medium text-cyan-300">
                Recommended Remediation
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {selected.recommendation}
              </p>
            </div>

            <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0D131F] p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Insight ID</span>
                <span className="font-mono text-slate-200">{selected.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Category</span>
                <span className="capitalize text-slate-200">
                  {selected.category}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Detected At</span>
                <span className="font-mono text-slate-200">
                  {new Date(selected.detectedAt).toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}

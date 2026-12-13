import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowUpRight,
  Cpu,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi } from '../services/veilopsApi';
import {
  DEMO_AI_INSIGHTS,
  DEMO_INCIDENTS,
  DEMO_OVERVIEW,
} from '../data/demoData';
import type {
  AiInsight,
  ApiState,
  Incident,
  OverviewSummary,
} from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { RadialGauge, TelemetryAreaChart } from '../components/ui/Charts';
import { SeverityBadge, StatusIndicator, nodeStatusTone } from '../components/ui/StatusBadge';

export function OverviewPage() {
  const { mode, token, activeOrgId, timeRange, navigate } = useVeilops();

  const [overviewState, setOverviewState] = useState<ApiState<OverviewSummary>>({
    status: 'idle',
    data: null,
  });
  const [insightsState, setInsightsState] = useState<ApiState<AiInsight[]>>({
    status: 'idle',
    data: null,
  });
  const [incidentsState, setIncidentsState] = useState<ApiState<Incident[]>>({
    status: 'idle',
    data: null,
  });

  const loadOverview = useCallback(async () => {
    if (mode === 'demo') {
      setOverviewState({
        status: 'success',
        data: DEMO_OVERVIEW,
        lastUpdated: new Date().toISOString(),
      });
      setInsightsState({
        status: 'success',
        data: DEMO_AI_INSIGHTS,
        lastUpdated: new Date().toISOString(),
      });
      setIncidentsState({
        status: 'success',
        data: DEMO_INCIDENTS,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }

    const ctx = { token, organizationId: activeOrgId };
    setOverviewState((s) => ({ ...s, status: 'loading' }));
    setInsightsState((s) => ({ ...s, status: 'loading' }));
    setIncidentsState((s) => ({ ...s, status: 'loading' }));

    const [ov, ins, inc] = await Promise.all([
      veilopsApi.getOverview(ctx, timeRange),
      veilopsApi.getAiInsights(ctx, timeRange),
      veilopsApi.getIncidents(ctx),
    ]);

    setOverviewState(ov);
    setInsightsState(ins);
    setIncidentsState(inc);
  }, [mode, token, activeOrgId, timeRange]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const ovData =
    overviewState.status === 'success' ? overviewState.data : null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            System Overview
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Infrastructure telemetry, collector connectivity, and security posture across your workspace.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Telemetry
          </button>
          <button
            type="button"
            onClick={() => navigate('collectors')}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap shrink-0"
          >
            <Radio className="h-3.5 w-3.5" />
            Enroll Collector
          </button>
        </div>
      </div>

      {/* KPI Summary Row — Strictly shows real metrics or honest unset state */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Monitored Infrastructure</span>
            <Server className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-3 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {ovData
              ? ovData.monitoredServersCount
              : overviewState.status === 'empty'
                ? '0'
                : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {ovData
              ? `${ovData.monitoredServersCount} registered host(s) reporting`
              : overviewState.status === 'empty'
                ? 'No servers reporting telemetry'
                : overviewState.status === 'loading'
                  ? 'Querying backend...'
                  : 'Telemetry unavailable'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Infrastructure Health</span>
            <ShieldCheck className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-3 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {ovData && ovData.infrastructureHealthPct !== null
              ? `${ovData.infrastructureHealthPct}%`
              : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {ovData && ovData.infrastructureHealthPct !== null
              ? `Avg CPU ${ovData.avgCpuPct ?? '—'}% · Mem ${ovData.avgMemoryPct ?? '—'}%`
              : overviewState.status === 'empty'
                ? 'Awaiting telemetry baseline'
                : 'Health data unavailable'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Incidents</span>
            <AlertOctagon className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-3 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {ovData
              ? ovData.activeIncidentsCount
              : overviewState.status === 'empty'
                ? '0'
                : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {ovData
              ? `${ovData.criticalIncidentsCount} critical severity`
              : overviewState.status === 'empty'
                ? 'Confirmed zero active incidents'
                : 'Incident stream unavailable'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Connected Collectors</span>
            <Radio className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-3 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {ovData
              ? `${ovData.connectedCollectorsCount}/${ovData.totalCollectorsCount}`
              : overviewState.status === 'empty'
                ? '0/0'
                : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {ovData
              ? 'Active local collector heartbeats'
              : overviewState.status === 'empty'
                ? 'No collectors enrolled'
                : 'Collector status unavailable'}
          </p>
        </div>
      </div>

      {/* Main Telemetry Workspace */}
      <DataStateWrapper
        state={overviewState}
        onRetry={loadOverview}
        emptyIcon={<Activity className="h-6 w-6 text-cyan-400" />}
        emptyTitle="No monitoring data received yet."
        emptyDescription="Connect a VEILOPS Local Collector to begin monitoring your infrastructure."
        emptyAction={
          <>
            <button
              type="button"
              onClick={() => navigate('collectors')}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap"
            >
              <Radio className="h-4 w-4" />
              Connect Local Collector
            </button>
            <button
              type="button"
              onClick={loadOverview}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 whitespace-nowrap"
            >
              <RefreshCw className="h-4 w-4" />
              Check Again
            </button>
          </>
        }
      >
        {(data) => (
          <div className="space-y-6">
            {/* Telemetry Trend & Health Score Split */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 lg:col-span-2">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Resource Utilization &amp; Health Trend
                    </h3>
                    <p className="text-xs text-slate-400">
                      Aggregated host telemetry across window ({timeRange})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('infrastructure')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap"
                  >
                    Inspect Nodes
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <TelemetryAreaChart
                  points={data.healthTrend}
                  series={[
                    { key: 'healthScore', label: 'Health', color: '#10B981', unit: '%' },
                    { key: 'cpuAvg', label: 'CPU', color: '#06B6D4', unit: '%' },
                    { key: 'memoryAvg', label: 'Memory', color: '#F59E0B', unit: '%' },
                  ]}
                />
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Fleet Health Index
                  </h3>
                  <p className="text-xs text-slate-400">
                    Computed from active node heartbeats and incident severity
                  </p>
                </div>

                <div className="my-6 flex justify-center">
                  <RadialGauge
                    value={data.infrastructureHealthPct}
                    label="Health Score"
                    size={148}
                  />
                </div>

                <div className="space-y-2.5 border-t border-slate-800/80 pt-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Average CPU Load</span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      {data.avgCpuPct !== null ? `${data.avgCpuPct}%` : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Average Memory Usage</span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      {data.avgMemoryPct !== null ? `${data.avgMemoryPct}%` : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Average Disk Utilization</span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      {data.avgDiskPct !== null ? `${data.avgDiskPct}%` : '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Operational Panels: Active Incidents & AI Insights */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertOctagon className="h-4 w-4 text-rose-400" />
                    <h3 className="text-sm font-semibold text-slate-100">
                      Recent Incidents
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('incidents')}
                    className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                  >
                    View All
                  </button>
                </div>

                <DataStateWrapper
                  state={incidentsState}
                  emptyTitle="No active incidents."
                  emptyDescription="Your infrastructure has no reported open incidents."
                  onRetry={loadOverview}
                >
                  {(incidents) => (
                    <div className="divide-y divide-slate-800/80">
                      {incidents.slice(0, 4).map((inc) => (
                        <div
                          key={inc.id}
                          className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs text-slate-400">
                                {inc.id}
                              </span>
                              <span className="text-xs text-slate-500">·</span>
                              <span className="truncate font-mono text-xs text-slate-400">
                                {inc.affectedAsset}
                              </span>
                            </div>
                            <p className="mt-1 truncate text-sm font-medium text-slate-200">
                              {inc.title}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <SeverityBadge severity={inc.severity} />
                            <StatusIndicator
                              tone={nodeStatusTone(inc.status)}
                              label={inc.status}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </DataStateWrapper>
              </div>

              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-cyan-400" />
                    <h3 className="text-sm font-semibold text-slate-100">
                      Latest AI Insights
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('ai-insights')}
                    className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                  >
                    View All
                  </button>
                </div>

                <DataStateWrapper
                  state={insightsState}
                  emptyTitle="No AI insights available yet."
                  emptyDescription="Insights will appear when sufficient monitoring data is received."
                  onRetry={loadOverview}
                >
                  {(insights) => (
                    <div className="divide-y divide-slate-800/80">
                      {insights.slice(0, 4).map((ins) => (
                        <div
                          key={ins.id}
                          className="py-3 first:pt-0 last:pb-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium text-slate-200">
                              {ins.title}
                            </span>
                            <span className="font-mono text-xs text-cyan-300 tabular-nums shrink-0">
                              {ins.confidencePct}% conf
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-1 text-xs text-slate-400">
                            {ins.affectedNode} · {ins.summary}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </DataStateWrapper>
              </div>
            </div>
          </div>
        )}
      </DataStateWrapper>

      {/* Bottom Quick-Action Guidance when in Production Empty State */}
      {overviewState.status === 'empty' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => navigate('collectors')}
            className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 text-left transition hover:border-cyan-500/40"
          >
            <Radio className="h-5 w-5 text-cyan-400" />
            <h4 className="mt-3 text-sm font-semibold text-slate-100">
              1. Generate Enrollment Token
            </h4>
            <p className="mt-1 text-xs text-slate-400">
              Issue a scoped enrollment token in Collectors to authorize your first local agent.
            </p>
          </button>

          <button
            type="button"
            onClick={() => navigate('privacy')}
            className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 text-left transition hover:border-cyan-500/40"
          >
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h4 className="mt-3 text-sm font-semibold text-slate-100">
              2. Configure Privacy Scrubbing
            </h4>
            <p className="mt-1 text-xs text-slate-400">
              Verify PII redaction and IP anonymization rules before telemetry streams begin.
            </p>
          </button>

          <button
            type="button"
            onClick={() => navigate('infrastructure')}
            className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 text-left transition hover:border-cyan-500/40"
          >
            <Cpu className="h-5 w-5 text-amber-400" />
            <h4 className="mt-3 text-sm font-semibold text-slate-100">
              3. Verify Host Registration
            </h4>
            <p className="mt-1 text-xs text-slate-400">
              Once connected, hosts automatically register in Infrastructure with real CPU, memory, and disk telemetry.
            </p>
          </button>
        </div>
      )}
    </div>
  );
}

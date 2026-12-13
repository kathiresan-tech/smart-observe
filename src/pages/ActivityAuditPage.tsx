import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSearch,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi } from '../services/veilopsApi';
import { DEMO_AUDIT_EVENTS } from '../data/demoData';
import type { ApiState, AuditEvent } from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { StatusIndicator, nodeStatusTone } from '../components/ui/StatusBadge';
import { DetailDrawer } from '../components/ui/DetailDrawer';

const PAGE_SIZE = 10;

export function ActivityAuditPage() {
  const { mode, token, activeOrgId, timeRange } = useVeilops();
  const [state, setState] = useState<ApiState<AuditEvent[]>>({
    status: 'idle',
    data: null,
  });
  const [search, setSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<
    'all' | 'success' | 'denied' | 'failure'
  >('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  const loadAudit = useCallback(async () => {
    if (mode === 'demo') {
      setState({
        status: 'success',
        data: DEMO_AUDIT_EVENTS,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }

    setState((s) => ({ ...s, status: 'loading' }));
    const res = await veilopsApi.getAuditEvents(
      { token, organizationId: activeOrgId },
      timeRange
    );
    setState(res);
  }, [mode, token, activeOrgId, timeRange]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  const events = state.data ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (outcomeFilter !== 'all' && ev.outcome !== outcomeFilter) return false;
      if (
        q &&
        !ev.actorEmail.toLowerCase().includes(q) &&
        !ev.action.toLowerCase().includes(q) &&
        !ev.resourceType.toLowerCase().includes(q) &&
        !ev.details.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [events, search, outcomeFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const headers = [
      'id',
      'timestamp',
      'actorEmail',
      'actorRole',
      'action',
      'resourceType',
      'resourceId',
      'ipAddress',
      'outcome',
      'details',
    ];
    const rows = filtered.map((ev) =>
      headers
        .map((h) => {
          const val = String(ev[h as keyof AuditEvent] ?? '');
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veilops-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Activity Audit Trail
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Immutable security log of operator actions, policy updates, token issuances, and access denials.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadAudit}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#0D131F] p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by actor email, action, resource, or detail..."
            className="w-full rounded-lg border border-slate-800 bg-[#070B12] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center rounded-lg border border-slate-800 bg-[#070B12] p-0.5">
          {(['all', 'success', 'denied', 'failure'] as const).map((oc) => (
            <button
              key={oc}
              type="button"
              onClick={() => {
                setOutcomeFilter(oc);
                setPage(1);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition whitespace-nowrap ${
                outcomeFilter === oc
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {oc}
            </button>
          ))}
        </div>
      </div>

      <DataStateWrapper
        state={state}
        onRetry={loadAudit}
        emptyIcon={<FileSearch className="h-6 w-6 text-slate-400" />}
        emptyTitle="No activity records available."
        emptyDescription="Audit events for user actions, collector enrollments, and configuration updates will appear here."
      >
        {() => (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0D131F]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0A0F18] text-slate-400">
                      <th className="px-4 py-3 font-medium">Timestamp</th>
                      <th className="px-4 py-3 font-medium">Actor</th>
                      <th className="px-4 py-3 font-medium">Action</th>
                      <th className="px-4 py-3 font-medium">Resource</th>
                      <th className="px-4 py-3 font-medium">IP Address</th>
                      <th className="px-4 py-3 font-medium">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {paged.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-10 text-center text-sm text-slate-400"
                        >
                          No audit records match your current filters.
                        </td>
                      </tr>
                    ) : (
                      paged.map((ev) => (
                        <tr
                          key={ev.id}
                          onClick={() => setSelected(ev)}
                          className="cursor-pointer transition hover:bg-slate-800/30"
                        >
                          <td className="px-4 py-3.5 font-mono text-slate-400 whitespace-nowrap">
                            {new Date(ev.timestamp).toLocaleString()}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-medium text-slate-100">
                              {ev.actorEmail}
                            </div>
                            <div className="text-[11px] capitalize text-slate-500">
                              {ev.actorRole}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-cyan-300">
                            {ev.action}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-300">
                            {ev.resourceType} · {ev.resourceId}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-400 tabular-nums">
                            {ev.ipAddress}
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusIndicator
                              tone={nodeStatusTone(ev.outcome)}
                              label={ev.outcome}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {filtered.length > PAGE_SIZE && (
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Showing {(page - 1) * PAGE_SIZE + 1}–
                  {Math.min(page * PAGE_SIZE, filtered.length)} of{' '}
                  {filtered.length} records
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0D131F] px-2.5 py-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <span className="font-mono tabular-nums">
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0D131F] px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </DataStateWrapper>

      <DetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.action || ''}
        subtitle={
          selected
            ? `${selected.id} · ${new Date(selected.timestamp).toLocaleString()}`
            : ''
        }
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <StatusIndicator
              tone={nodeStatusTone(selected.outcome)}
              label={selected.outcome}
            />
            <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-4">
              <div className="text-slate-400">Event Details</div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                {selected.details}
              </p>
            </div>
            <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0D131F] p-4">
              <div className="flex justify-between">
                <span className="text-slate-400">Actor</span>
                <span className="font-mono text-slate-200">
                  {selected.actorEmail} ({selected.actorRole})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Resource</span>
                <span className="font-mono text-slate-200">
                  {selected.resourceType} / {selected.resourceId}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Source IP</span>
                <span className="font-mono text-slate-200">
                  {selected.ipAddress}
                </span>
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}

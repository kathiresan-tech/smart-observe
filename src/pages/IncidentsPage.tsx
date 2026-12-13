import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi } from '../services/veilopsApi';
import { DEMO_INCIDENTS } from '../data/demoData';
import type {
  ApiState,
  Incident,
  IncidentSeverity,
  IncidentStatus,
} from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { SeverityBadge, StatusIndicator, nodeStatusTone } from '../components/ui/StatusBadge';
import { DetailDrawer } from '../components/ui/DetailDrawer';
import { Modal } from '../components/ui/Modal';

export function IncidentsPage() {
  const { mode, token, activeOrgId, refreshNotifications } = useVeilops();
  const [state, setState] = useState<ApiState<Incident[]>>({
    status: 'idle',
    data: null,
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | IncidentStatus>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | IncidentSeverity>('all');
  const [selected, setSelected] = useState<Incident | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newAsset, setNewAsset] = useState('');
  const [newSeverity, setNewSeverity] = useState<IncidentSeverity>('high');
  const [newDesc, setNewDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadIncidents = useCallback(async () => {
    if (mode === 'demo') {
      setState({
        status: 'success',
        data: DEMO_INCIDENTS,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }
    setState((s) => ({ ...s, status: 'loading' }));
    const res = await veilopsApi.getIncidents({
      token,
      organizationId: activeOrgId,
    });
    setState(res);
  }, [mode, token, activeOrgId]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  const handleTransition = async (
    incident: Incident,
    nextStatus: IncidentStatus
  ) => {
    setActionError(null);
    const now = new Date().toISOString();
    if (mode === 'demo') {
      const updated: Incident = {
        ...incident,
        status: nextStatus,
        updatedAt: now,
        acknowledgedAt:
          nextStatus === 'acknowledged' ? now : incident.acknowledgedAt,
        resolvedAt: nextStatus === 'resolved' ? now : incident.resolvedAt,
      };
      setState((prev) => ({
        ...prev,
        data: (prev.data ?? []).map((i) =>
          i.id === incident.id ? updated : i
        ),
      }));
      if (selected?.id === incident.id) setSelected(updated);
      return;
    }

    const res = await veilopsApi.updateIncident(
      { token, organizationId: activeOrgId },
      incident.id,
      { status: nextStatus }
    );
    if (res.status !== 'success') {
      setActionError(res.error || 'Failed to update incident status.');
      return;
    }
    await loadIncidents();
    refreshNotifications();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (mode === 'demo') {
      const created: Incident = {
        id: `INC-${Math.floor(4100 + Math.random() * 800)}`,
        title: newTitle.trim(),
        description: newDesc.trim(),
        severity: newSeverity,
        status: 'open',
        source: 'Manual Operator Report',
        affectedAsset: newAsset.trim(),
        assignedTo: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        acknowledgedAt: null,
        resolvedAt: null,
      };
      setState((prev) => ({
        status: 'success',
        data: [created, ...(prev.data ?? [])],
      }));
      setCreateOpen(false);
      setNewTitle('');
      setNewAsset('');
      setNewDesc('');
      return;
    }

    setSubmitting(true);
    const res = await veilopsApi.createIncident(
      { token, organizationId: activeOrgId },
      {
        title: newTitle.trim(),
        description: newDesc.trim(),
        severity: newSeverity,
        affectedAsset: newAsset.trim(),
      }
    );
    setSubmitting(false);

    if (res.status !== 'success') {
      setActionError(res.error || 'Unable to create incident.');
      return;
    }

    setCreateOpen(false);
    setNewTitle('');
    setNewAsset('');
    setNewDesc('');
    await loadIncidents();
    refreshNotifications();
  };

  const incidents = state.data ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
      if (severityFilter !== 'all' && inc.severity !== severityFilter)
        return false;
      if (
        q &&
        !inc.title.toLowerCase().includes(q) &&
        !inc.id.toLowerCase().includes(q) &&
        !inc.affectedAsset.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [incidents, search, statusFilter, severityFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Security &amp; Operational Incidents
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Track, acknowledge, and resolve real-time incidents triggered by telemetry or security policies.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadIncidents}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Incident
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
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, title, or affected asset..."
            className="w-full rounded-lg border border-slate-800 bg-[#070B12] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) =>
              setSeverityFilter(e.target.value as 'all' | IncidentSeverity)
            }
            className="rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <div className="flex items-center rounded-lg border border-slate-800 bg-[#070B12] p-0.5">
            {(['all', 'open', 'acknowledged', 'resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {actionError}
        </div>
      )}

      <DataStateWrapper
        state={state}
        onRetry={loadIncidents}
        emptyIcon={<ShieldCheck className="h-6 w-6 text-emerald-400" />}
        emptyTitle="No active incidents."
        emptyDescription="The VEILOPS backend confirmed there are currently zero reported incidents in this organization."
      >
        {() => (
          <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0D131F]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0A0F18] text-slate-400">
                    <th className="px-4 py-3 font-medium">Incident</th>
                    <th className="px-4 py-3 font-medium">Affected Asset</th>
                    <th className="px-4 py-3 font-medium">Severity</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Opened</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filtered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-sm text-slate-400"
                      >
                        No incidents match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((inc) => (
                      <tr
                        key={inc.id}
                        onClick={() => setSelected(inc)}
                        className="cursor-pointer transition hover:bg-slate-800/30"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-400">
                              {inc.id}
                            </span>
                            <span className="font-medium text-slate-100">
                              {inc.title}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            Source: {inc.source}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-300">
                          {inc.affectedAsset}
                        </td>
                        <td className="px-4 py-3.5">
                          <SeverityBadge severity={inc.severity} />
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusIndicator
                            tone={nodeStatusTone(inc.status)}
                            label={inc.status}
                          />
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-400">
                          {new Date(inc.createdAt).toLocaleString()}
                        </td>
                        <td
                          className="px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-2">
                            {inc.status === 'open' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleTransition(inc, 'acknowledged')
                                }
                                className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                              >
                                Acknowledge
                              </button>
                            )}
                            {inc.status !== 'resolved' && (
                              <button
                                type="button"
                                onClick={() => handleTransition(inc, 'resolved')}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Resolve
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DataStateWrapper>

      {/* Incident Detail Drawer */}
      <DetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        subtitle={
          selected ? `${selected.id} · ${selected.affectedAsset}` : ''
        }
      >
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SeverityBadge severity={selected.severity} />
                <StatusIndicator
                  tone={nodeStatusTone(selected.status)}
                  label={selected.status}
                />
              </div>
              <div className="flex items-center gap-2">
                {selected.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => handleTransition(selected, 'acknowledged')}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300"
                  >
                    Acknowledge
                  </button>
                )}
                {selected.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => handleTransition(selected, 'resolved')}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-medium text-slate-400">Description</h4>
              <p className="mt-1.5 leading-relaxed text-slate-200">
                {selected.description}
              </p>
            </div>

            <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0D131F] p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Source Policy</span>
                <span className="text-slate-200">{selected.source}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Assignee</span>
                <span className="font-mono text-slate-200">
                  {selected.assignedTo || 'Unassigned'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Created</span>
                <span className="font-mono text-slate-200">
                  {new Date(selected.createdAt).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Acknowledged</span>
                <span className="font-mono text-slate-200">
                  {selected.acknowledgedAt
                    ? new Date(selected.acknowledgedAt).toLocaleString()
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Resolved</span>
                <span className="font-mono text-slate-200">
                  {selected.resolvedAt
                    ? new Date(selected.resolvedAt).toLocaleString()
                    : '—'}
                </span>
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>

      {/* Log Incident Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Log Security or Operational Incident"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Incident Title
            </label>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Elevated auth latency on gateway-01"
              className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Affected Asset
              </label>
              <input
                type="text"
                required
                value={newAsset}
                onChange={(e) => setNewAsset(e.target.value)}
                placeholder="prod-auth-gateway-01"
                className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Severity
              </label>
              <select
                value={newSeverity}
                onChange={(e) =>
                  setNewSeverity(e.target.value as IncidentSeverity)
                }
                className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Description
            </label>
            <textarea
              rows={3}
              required
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Describe impact, observed signals, and initial triage notes..."
              className="w-full rounded-lg border border-slate-800 bg-[#070B12] p-3 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-xs font-medium text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <AlertOctagon className="h-3.5 w-3.5" />
              {submitting ? 'Submitting...' : 'Create Incident'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

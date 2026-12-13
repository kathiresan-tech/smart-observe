import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Cpu,
  HardDrive,
  Network,
  Radio,
  RefreshCw,
  Search,
  Server,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi } from '../services/veilopsApi';
import { DEMO_INFRASTRUCTURE } from '../data/demoData';
import type { ApiState, NodeStatus, ServerNode } from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { StatusIndicator, nodeStatusTone } from '../components/ui/StatusBadge';
import { DetailDrawer } from '../components/ui/DetailDrawer';

type SortField = 'hostname' | 'cpuUsage' | 'memoryUsage' | 'diskUsage' | 'status';

function formatUptime(seconds: number): string {
  if (!seconds) return 'Offline';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  return `${days}d ${hours}h`;
}

export function InfrastructurePage() {
  const { mode, token, activeOrgId, navigate } = useVeilops();
  const [state, setState] = useState<ApiState<ServerNode[]>>({
    status: 'idle',
    data: null,
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | NodeStatus>('all');
  const [envFilter, setEnvFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('hostname');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedNode, setSelectedNode] = useState<ServerNode | null>(null);

  const loadNodes = useCallback(async () => {
    if (mode === 'demo') {
      setState({
        status: 'success',
        data: DEMO_INFRASTRUCTURE,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }
    setState((s) => ({ ...s, status: 'loading' }));
    const res = await veilopsApi.getInfrastructure({
      token,
      organizationId: activeOrgId,
    });
    setState(res);
  }, [mode, token, activeOrgId]);

  useEffect(() => {
    loadNodes();
  }, [loadNodes]);

  const nodes = state.data ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return nodes
      .filter((n) => {
        if (statusFilter !== 'all' && n.status !== statusFilter) return false;
        if (envFilter !== 'all' && n.environment !== envFilter) return false;
        if (
          q &&
          !n.hostname.toLowerCase().includes(q) &&
          !n.ipAddress.toLowerCase().includes(q) &&
          !n.region.toLowerCase().includes(q) &&
          !n.os.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const av = a[sortField];
        const bv = b[sortField];
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av).localeCompare(String(bv));
        return sortAsc ? cmp : -cmp;
      });
  }, [nodes, search, statusFilter, envFilter, sortField, sortAsc]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Infrastructure Inventory
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Registered servers, container hosts, and edge nodes monitored by VEILOPS collectors.
          </p>
        </div>

        <button
          type="button"
          onClick={loadNodes}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Nodes
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#0D131F] p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by hostname, IP address, region, or OS..."
            className="w-full rounded-lg border border-slate-800 bg-[#070B12] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by environment"
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All Environments</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="edge">Edge</option>
            <option value="development">Development</option>
          </select>

          <div className="flex items-center rounded-lg border border-slate-800 bg-[#070B12] p-0.5">
            {(['all', 'healthy', 'degraded', 'critical', 'offline'] as const).map(
              (st) => (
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
              )
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <DataStateWrapper
        state={state}
        onRetry={loadNodes}
        emptyIcon={<Server className="h-6 w-6 text-slate-400" />}
        emptyTitle="No infrastructure registered yet."
        emptyDescription="Hosts will appear here automatically once a VEILOPS Local Collector enrolls and begins streaming system metrics."
        emptyAction={
          <button
            type="button"
            onClick={() => navigate('collectors')}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap"
          >
            <Radio className="h-4 w-4" />
            Configure Collector Enrollment
          </button>
        }
      >
        {() => (
          <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0D131F]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0A0F18] text-slate-400">
                    <th className="px-4 py-3 font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('hostname')}
                        className="inline-flex items-center gap-1 hover:text-slate-200"
                      >
                        Hostname <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 font-medium">IP / Region</th>
                    <th className="px-4 py-3 font-medium">Environment</th>
                    <th className="px-4 py-3 font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="inline-flex items-center gap-1 hover:text-slate-200"
                      >
                        Status <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('cpuUsage')}
                        className="inline-flex items-center gap-1 hover:text-slate-200"
                      >
                        CPU <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('memoryUsage')}
                        className="inline-flex items-center gap-1 hover:text-slate-200"
                      >
                        Memory <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('diskUsage')}
                        className="inline-flex items-center gap-1 hover:text-slate-200"
                      >
                        Disk <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">Uptime</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filtered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-10 text-center text-sm text-slate-400"
                      >
                        No infrastructure nodes match your active filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((node) => (
                      <tr
                        key={node.id}
                        onClick={() => setSelectedNode(node)}
                        className="cursor-pointer transition hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3.5">
                          <div className="font-mono font-medium text-slate-100">
                            {node.hostname}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {node.os} · {node.architecture}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-mono text-slate-300 tabular-nums">
                            {node.ipAddress}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {node.region}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 capitalize text-slate-300">
                          {node.environment}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusIndicator
                            tone={nodeStatusTone(node.status)}
                            label={node.status}
                          />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-200 tabular-nums">
                          {node.cpuUsage.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-200 tabular-nums">
                          {node.memoryUsage.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-200 tabular-nums">
                          {node.diskUsage.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-400 tabular-nums">
                          {formatUptime(node.uptimeSeconds)}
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

      {/* Node Inspection Drawer */}
      <DetailDrawer
        open={Boolean(selectedNode)}
        onClose={() => setSelectedNode(null)}
        title={selectedNode?.hostname || ''}
        subtitle={
          selectedNode
            ? `${selectedNode.ipAddress} · ${selectedNode.region} · ${selectedNode.os}`
            : ''
        }
      >
        {selectedNode && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <StatusIndicator
                tone={nodeStatusTone(selectedNode.status)}
                label={selectedNode.status}
              />
              <span className="font-mono text-xs text-slate-400">
                Last heartbeat:{' '}
                {new Date(selectedNode.lastHeartbeat).toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-4">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                  CPU Utilization
                </div>
                <div className="mt-2 font-mono text-xl font-semibold text-slate-100 tabular-nums">
                  {selectedNode.cpuUsage.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-4">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Server className="h-3.5 w-3.5 text-amber-400" />
                  Memory Utilization
                </div>
                <div className="mt-2 font-mono text-xl font-semibold text-slate-100 tabular-nums">
                  {selectedNode.memoryUsage.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-4">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
                  Disk Utilization
                </div>
                <div className="mt-2 font-mono text-xl font-semibold text-slate-100 tabular-nums">
                  {selectedNode.diskUsage.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-4">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Network className="h-3.5 w-3.5 text-indigo-400" />
                  Network I/O
                </div>
                <div className="mt-2 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                  {selectedNode.networkInMbps.toFixed(1)}↓ /{' '}
                  {selectedNode.networkOutMbps.toFixed(1)}↑ Mbps
                </div>
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0D131F] p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Node ID</span>
                <span className="font-mono text-slate-200">{selectedNode.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Collector ID</span>
                <span className="font-mono text-slate-200">
                  {selectedNode.collectorId}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Architecture</span>
                <span className="font-mono text-slate-200">
                  {selectedNode.architecture}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Environment</span>
                <span className="capitalize text-slate-200">
                  {selectedNode.environment}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Continuous Uptime</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {formatUptime(selectedNode.uptimeSeconds)}
                </span>
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}

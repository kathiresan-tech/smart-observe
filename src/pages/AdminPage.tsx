import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Lock,
  RefreshCw,
  ShieldAlert,
  UserCog,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { DEFAULT_API_BASE_URL, veilopsApi } from '../services/veilopsApi';
import { DEMO_ADMIN } from '../data/demoData';
import type { AdminOverview, ApiState, UserRole } from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { StatusIndicator, nodeStatusTone } from '../components/ui/StatusBadge';

export function AdminPage() {
  const { mode, token, activeOrgId, user } = useVeilops();
  const [state, setState] = useState<ApiState<AdminOverview>>({
    status: 'idle',
    data: null,
  });
  const [healthCheck, setHealthCheck] = useState<{
    checked: boolean;
    loading: boolean;
    reachable?: boolean;
    latencyMs?: number | null;
    message?: string;
  }>({ checked: false, loading: false });
  const [actionError, setActionError] = useState<string | null>(null);

  const isAdmin = !user || user.role === 'admin' || user.role === 'owner';

  const loadAdmin = useCallback(async () => {
    if (!isAdmin) return;
    if (mode === 'demo') {
      setState({
        status: 'success',
        data: DEMO_ADMIN,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }

    setState((s) => ({ ...s, status: 'loading' }));
    const res = await veilopsApi.getAdminOverview({
      token,
      organizationId: activeOrgId,
    });
    setState(res);
  }, [mode, token, activeOrgId, isAdmin]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    setActionError(null);
    if (mode === 'demo') {
      setState((prev) =>
        prev.data
          ? {
              ...prev,
              data: {
                ...prev.data,
                users: prev.data.users.map((u) =>
                  u.id === userId ? { ...u, role: nextRole } : u
                ),
              },
            }
          : prev
      );
      return;
    }

    const res = await veilopsApi.updateAdminUserRole(
      { token, organizationId: activeOrgId },
      userId,
      nextRole
    );
    if (res.status !== 'success' && res.status !== 'empty') {
      setActionError(res.error || 'Failed to update user role.');
      return;
    }
    loadAdmin();
  };

  const runHealthCheck = async () => {
    setHealthCheck({ checked: false, loading: true });
    const res = await veilopsApi.checkHealth();
    setHealthCheck({
      checked: true,
      loading: false,
      reachable: res.reachable,
      latencyMs: res.latencyMs,
      message: res.message,
    });
  };

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-[#0D131F] p-10 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-100">
          Administrator Access Required
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
          Your current account role (<span className="font-mono">{user?.role}</span>) does not permit access to system-wide Admin controls.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Platform Administration
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Global role-based access control, tenant user directory, and live backend diagnostics.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={runHealthCheck}
            disabled={healthCheck.loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Activity className="h-3.5 w-3.5 text-cyan-400" />
            {healthCheck.loading ? 'Checking...' : 'Test Backend Health'}
          </button>
          <button
            type="button"
            onClick={loadAdmin}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Real On-Demand Backend Ping Result (Never Fabricated) */}
      {healthCheck.checked && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            healthCheck.reachable
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          <span className="font-semibold">
            {DEFAULT_API_BASE_URL}/health:
          </span>{' '}
          {healthCheck.message}
          {typeof healthCheck.latencyMs === 'number' &&
            ` · ${healthCheck.latencyMs}ms`}
        </div>
      )}

      {actionError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {actionError}
        </div>
      )}

      <DataStateWrapper
        state={state}
        onRetry={loadAdmin}
        emptyIcon={<UserCog className="h-6 w-6 text-slate-400" />}
        emptyTitle="No administrative directory records available."
        emptyDescription="The backend returned no admin overview records."
      >
        {(data) => (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="text-xs text-slate-400">Total Users</div>
                <div className="mt-2 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
                  {data.totalUsers}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="text-xs text-slate-400">Organizations</div>
                <div className="mt-2 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
                  {data.totalOrganizations}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="text-xs text-slate-400">Enrolled Collectors</div>
                <div className="mt-2 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
                  {data.totalCollectors}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="text-xs text-slate-400">API Service</div>
                <div className="mt-2 text-sm font-semibold text-slate-100">
                  {data.apiStatus}
                </div>
                <div className="mt-1 font-mono text-xs text-slate-500">
                  {data.backendVersion}
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0D131F]">
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    User Directory &amp; Role Assignment
                  </h3>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0A0F18] text-slate-400">
                      <th className="px-4 py-3 font-medium">User</th>
                      <th className="px-4 py-3 font-medium">Organization</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Last Login</th>
                      <th className="px-4 py-3 text-right font-medium">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-slate-100">
                            {u.displayName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {u.email}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {u.organizationName}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusIndicator
                            tone={nodeStatusTone(u.status)}
                            label={u.status}
                          />
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-400">
                          {u.lastLoginAt
                            ? new Date(u.lastLoginAt).toLocaleString()
                            : 'Never'}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            onChange={(e) =>
                              handleRoleChange(u.id, e.target.value as UserRole)
                            }
                            className="rounded-md border border-slate-700 bg-[#070B12] px-2.5 py-1 text-xs capitalize text-slate-200 focus:border-cyan-500 focus:outline-none"
                          >
                            <option value="owner">owner</option>
                            <option value="admin">admin</option>
                            <option value="analyst">analyst</option>
                            <option value="viewer">viewer</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </DataStateWrapper>
    </div>
  );
}

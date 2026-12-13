import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  Radio,
  RefreshCw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi, DEFAULT_API_BASE_URL } from '../services/veilopsApi';
import { DEMO_COLLECTORS, DEMO_TOKENS } from '../data/demoData';
import type {
  ApiState,
  Collector,
  EnrollmentToken,
} from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { StatusIndicator, nodeStatusTone } from '../components/ui/StatusBadge';
import { ConfirmDialog, Modal } from '../components/ui/Modal';

export function CollectorsPage() {
  const { mode, token, activeOrgId } = useVeilops();

  const [collectorsState, setCollectorsState] = useState<ApiState<Collector[]>>({
    status: 'idle',
    data: null,
  });
  const [tokensState, setTokensState] = useState<ApiState<EnrollmentToken[]>>({
    status: 'idle',
    data: null,
  });

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [tokenLabel, setTokenLabel] = useState('');
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [maxUses, setMaxUses] = useState(10);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createdToken, setCreatedToken] = useState<EnrollmentToken | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [confirmRevokeToken, setConfirmRevokeToken] =
    useState<EnrollmentToken | null>(null);
  const [confirmRemoveCollector, setConfirmRemoveCollector] =
    useState<Collector | null>(null);
  const [platformTab, setPlatformTab] = useState<'linux' | 'docker' | 'macos'>('linux');

  const loadData = useCallback(async () => {
    if (mode === 'demo') {
      setCollectorsState({
        status: 'success',
        data: DEMO_COLLECTORS,
        lastUpdated: new Date().toISOString(),
      });
      setTokensState({
        status: 'success',
        data: DEMO_TOKENS,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }

    const ctx = { token, organizationId: activeOrgId };
    setCollectorsState((s) => ({ ...s, status: 'loading' }));
    setTokensState((s) => ({ ...s, status: 'loading' }));

    const [colRes, tokRes] = await Promise.all([
      veilopsApi.getCollectors(ctx),
      veilopsApi.getEnrollmentTokens(ctx),
    ]);
    setCollectorsState(colRes);
    setTokensState(tokRes);
  }, [mode, token, activeOrgId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    if (mode === 'demo') {
      const demoNew: EnrollmentToken = {
        id: `demo-tok-${Date.now()}`,
        label: tokenLabel.trim() || 'Demo Enrollment Token',
        tokenPreview: 'vlp_enr_demo••••99a1',
        tokenValue: 'vlp_enr_demo_simulated_token_not_for_production',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + expiresInHours * 3600 * 1000).toISOString(),
        usedCount: 0,
        maxUses,
        status: 'active',
      };
      setTokensState((prev) => ({
        status: 'success',
        data: [demoNew, ...(prev.data ?? [])],
      }));
      setCreatedToken(demoNew);
      setTokenLabel('');
      return;
    }

    setCreating(true);
    const res = await veilopsApi.createEnrollmentToken(
      { token, organizationId: activeOrgId },
      { label: tokenLabel.trim(), expiresInHours, maxUses }
    );
    setCreating(false);

    if (res.status !== 'success' || !res.data) {
      setActionError(
        res.error || 'Unable to create enrollment token on backend.'
      );
      return;
    }

    setCreatedToken(res.data);
    setTokenLabel('');
    loadData();
  };

  const handleRevokeToken = async () => {
    if (!confirmRevokeToken) return;
    if (mode === 'demo') {
      setTokensState((prev) => ({
        ...prev,
        data: (prev.data ?? []).filter((t) => t.id !== confirmRevokeToken.id),
      }));
      setConfirmRevokeToken(null);
      return;
    }

    const res = await veilopsApi.revokeEnrollmentToken(
      { token, organizationId: activeOrgId },
      confirmRevokeToken.id
    );
    setConfirmRevokeToken(null);
    if (res.status === 'error' || res.status === 'unauthorized' || res.status === 'unavailable') {
      setActionError(res.error || 'Failed to revoke enrollment token.');
    } else {
      loadData();
    }
  };

  const handleRemoveCollector = async () => {
    if (!confirmRemoveCollector) return;
    if (mode === 'demo') {
      setCollectorsState((prev) => ({
        ...prev,
        data: (prev.data ?? []).filter((c) => c.id !== confirmRemoveCollector.id),
      }));
      setConfirmRemoveCollector(null);
      return;
    }

    const res = await veilopsApi.removeCollector(
      { token, organizationId: activeOrgId },
      confirmRemoveCollector.id
    );
    setConfirmRemoveCollector(null);
    if (res.status === 'error' || res.status === 'unauthorized' || res.status === 'unavailable') {
      setActionError(res.error || 'Failed to remove collector.');
    } else {
      loadData();
    }
  };

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const activeTokenStr =
    createdToken?.tokenValue || '<YOUR_ENROLLMENT_TOKEN>';

  const installSnippet =
    platformTab === 'linux'
      ? `curl -sSL ${DEFAULT_API_BASE_URL}/install/collector.sh | sudo sh -s -- --token "${activeTokenStr}"`
      : platformTab === 'docker'
        ? `docker run -d --name veilops-collector --restart unless-stopped -e VEILOPS_ENDPOINT="${DEFAULT_API_BASE_URL}" -e VEILOPS_ENROLL_TOKEN="${activeTokenStr}" ghcr.io/veilops/collector:latest`
        : `brew install veilops/tap/collector && veilops-collector enroll --endpoint "${DEFAULT_API_BASE_URL}" --token "${activeTokenStr}"`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Local Collectors &amp; Enrollment
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Manage telemetry collector agents and scoped enrollment tokens for your infrastructure.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setCreatedToken(null);
              setCreateModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Enrollment Token
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {actionError}
        </div>
      )}

      {/* Enrolled Collectors Section */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-200">
          Enrolled Collectors
        </h3>

        <DataStateWrapper
          state={collectorsState}
          onRetry={loadData}
          emptyIcon={<Radio className="h-6 w-6 text-cyan-400" />}
          emptyTitle="No collectors enrolled yet."
          emptyDescription="Create an enrollment token to connect a Local Collector."
          emptyAction={
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setCreatedToken(null);
                setCreateModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Create Enrollment Token
            </button>
          }
        >
          {(collectors) => (
            <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0D131F]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0A0F18] text-slate-400">
                      <th className="px-4 py-3 font-medium">Collector Name</th>
                      <th className="px-4 py-3 font-medium">Host / IP</th>
                      <th className="px-4 py-3 font-medium">Platform</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Interval</th>
                      <th className="px-4 py-3 font-medium">Last Seen</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {collectors.map((col) => (
                      <tr key={col.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-slate-100">
                            {col.name}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            v{col.version}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-300">
                          <div>{col.hostname}</div>
                          <div className="text-[11px] text-slate-500">
                            {col.ipAddress}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-300">
                          {col.platform}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusIndicator
                            tone={nodeStatusTone(col.status)}
                            label={col.status}
                          />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-300 tabular-nums">
                          {col.metricsIntervalSec}s
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-400">
                          {col.lastSeenAt
                            ? new Date(col.lastSeenAt).toLocaleString()
                            : 'Never'}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveCollector(col)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-800 px-2.5 py-1 text-xs text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </DataStateWrapper>
      </section>

      {/* Enrollment Tokens Section */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-200">
          Enrollment Tokens
        </h3>

        <DataStateWrapper
          state={tokensState}
          onRetry={loadData}
          emptyIcon={<KeyRound className="h-6 w-6 text-slate-400" />}
          emptyTitle="No active enrollment tokens."
          emptyDescription="Generate a token to authorize new VEILOPS Local Collectors."
        >
          {(tokens) => (
            <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0D131F]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0A0F18] text-slate-400">
                      <th className="px-4 py-3 font-medium">Label</th>
                      <th className="px-4 py-3 font-medium">Token</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Usage</th>
                      <th className="px-4 py-3 font-medium">Expires</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {tokens.map((tok) => (
                      <tr key={tok.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3.5 font-medium text-slate-100">
                          {tok.label}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-300">
                          {tok.tokenPreview}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusIndicator
                            tone={nodeStatusTone(tok.status)}
                            label={tok.status}
                          />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-300 tabular-nums">
                          {tok.usedCount} / {tok.maxUses ?? '∞'}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-400">
                          {tok.expiresAt
                            ? new Date(tok.expiresAt).toLocaleDateString()
                            : 'Never'}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeToken(tok)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-800 px-2.5 py-1 text-xs text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
                          >
                            Revoke
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </DataStateWrapper>
      </section>

      {/* Install Command Quick Reference */}
      <section className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Collector Installation Command
            </h3>
          </div>
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#070B12] p-0.5">
            {(['linux', 'docker', 'macos'] as const).map((plat) => (
              <button
                key={plat}
                type="button"
                onClick={() => setPlatformTab(plat)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${
                  platformTab === plat
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {plat}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#070B12] px-4 py-3">
          <code className="overflow-x-auto font-mono text-xs text-slate-200 whitespace-nowrap">
            {installSnippet}
          </code>
          <button
            type="button"
            onClick={() => copyText('snippet', installSnippet)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 shrink-0"
          >
            {copiedId === 'snippet' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </button>
        </div>
      </section>

      {/* Create Enrollment Token Modal */}
      <Modal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Create Enrollment Token"
        description="Issue a scoped token for enrolling VEILOPS Local Collectors into your active organization."
      >
        {createdToken ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
              Token created. Copy this secret now — it will only be displayed once.
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#070B12] p-3">
              <code className="truncate font-mono text-xs text-cyan-300">
                {createdToken.tokenValue || createdToken.tokenPreview}
              </code>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'new-tok',
                    createdToken.tokenValue || createdToken.tokenPreview
                  )
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 shrink-0"
              >
                {copiedId === 'new-tok' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateToken} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Token Label
              </label>
              <input
                type="text"
                required
                value={tokenLabel}
                onChange={(e) => setTokenLabel(e.target.value)}
                placeholder="e.g. Production US-East Kubernetes Cluster"
                className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Expires In (Hours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={8760}
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Max Enrollments
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={maxUses}
                  onChange={(e) => setMaxUses(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-xs font-medium text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                {creating ? 'Generating...' : 'Generate Token'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmRevokeToken)}
        onClose={() => setConfirmRevokeToken(null)}
        onConfirm={handleRevokeToken}
        title="Revoke Enrollment Token?"
        message={`Revoking "${confirmRevokeToken?.label}" immediately prevents any new collectors from enrolling with this token. Existing enrolled collectors remain unaffected.`}
        confirmLabel="Revoke Token"
        destructive
      />

      <ConfirmDialog
        open={Boolean(confirmRemoveCollector)}
        onClose={() => setConfirmRemoveCollector(null)}
        onConfirm={handleRemoveCollector}
        title="Remove Collector?"
        message={`Removing "${confirmRemoveCollector?.name}" disconnects its enrollment record from this organization.`}
        confirmLabel="Remove Collector"
        destructive
      />
    </div>
  );
}

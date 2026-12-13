import React, { useCallback, useEffect, useState } from 'react';
import {
  DatabaseZap,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCw,
  ShieldCheck,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi } from '../services/veilopsApi';
import { DEMO_DATA_PROTECTION } from '../data/demoData';
import type { ApiState, DataProtectionConfig } from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { StatusIndicator } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/Modal';

export function DataProtectionPage() {
  const { mode, token, activeOrgId } = useVeilops();
  const [state, setState] = useState<ApiState<DataProtectionConfig>>({
    status: 'idle',
    data: null,
  });
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setActionError(null);
    if (mode === 'demo') {
      setState({
        status: 'success',
        data: DEMO_DATA_PROTECTION,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }

    setState((s) => ({ ...s, status: 'loading' }));
    const res = await veilopsApi.getDataProtectionConfig({
      token,
      organizationId: activeOrgId,
    });
    setState(res);
  }, [mode, token, activeOrgId]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleToggleDlp = async (policyId: string) => {
    if (!state.data) return;
    const updated: DataProtectionConfig = {
      ...state.data,
      dlpPolicies: state.data.dlpPolicies.map((p) =>
        p.id === policyId ? { ...p, enabled: !p.enabled } : p
      ),
    };

    if (mode === 'demo') {
      setState({ status: 'success', data: updated });
      setActionSuccess('Demo Mode: DLP policy state updated locally.');
      return;
    }

    const res = await veilopsApi.updateDataProtectionConfig(
      { token, organizationId: activeOrgId },
      updated
    );
    if (res.status !== 'success') {
      setActionError(res.error || 'Failed to update DLP policy.');
      return;
    }
    setState(res);
    setActionSuccess('DLP policy updated.');
  };

  const handleRotateKey = async () => {
    setActionError(null);
    setActionSuccess(null);

    if (mode === 'demo') {
      if (state.data) {
        setState({
          status: 'success',
          data: {
            ...state.data,
            lastKeyRotationAt: new Date().toISOString(),
            kmsKeyId: `kms-key-veilops-demo-${Math.floor(1000 + Math.random() * 8999)}`,
          },
        });
      }
      setConfirmRotate(false);
      setActionSuccess('Demo Mode: Simulated KMS key rotation completed locally.');
      return;
    }

    setRotating(true);
    const res = await veilopsApi.rotateEncryptionKey({
      token,
      organizationId: activeOrgId,
    });
    setRotating(false);
    setConfirmRotate(false);

    if (res.status !== 'success') {
      setActionError(res.error || 'Failed to rotate encryption key.');
      return;
    }
    setState(res);
    setActionSuccess('Encryption key rotation completed on backend.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Data Protection &amp; DLP
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Cryptographic posture, key rotation lifecycle, backup governance, and Data Loss Prevention rules.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadConfig}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={state.status !== 'success'}
            onClick={() => setConfirmRotate(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Rotate KMS Key
          </button>
        </div>
      </div>

      {actionSuccess && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {actionSuccess}
        </div>
      )}
      {actionError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {actionError}
        </div>
      )}

      <DataStateWrapper
        state={state}
        onRetry={loadConfig}
        emptyIcon={<DatabaseZap className="h-6 w-6 text-slate-400" />}
        emptyTitle="No data protection policy returned."
        emptyDescription="Connect an authenticated organization to view encryption and DLP posture."
      >
        {(data) => (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Lock className="h-4 w-4 text-emerald-400" />
                  Encryption at Rest
                </div>
                <div className="mt-2.5 text-sm font-semibold text-slate-100">
                  {data.encryptionAtRest}
                </div>
                <div className="mt-2 font-mono text-xs text-slate-400">
                  KMS Key: {data.kmsKeyId || 'Not assigned'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <ShieldCheck className="h-4 w-4 text-cyan-400" />
                  Transport Security
                </div>
                <div className="mt-2.5 text-sm font-semibold text-slate-100">
                  {data.encryptionInTransit}
                </div>
                <div className="mt-2 font-mono text-xs text-slate-400">
                  Last Rotation:{' '}
                  {data.lastKeyRotationAt
                    ? new Date(data.lastKeyRotationAt).toLocaleDateString()
                    : 'Never'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  Encrypted Snapshots
                </div>
                <div className="mt-2.5 text-sm font-semibold text-slate-100">
                  {data.backupEnabled
                    ? `${data.backupSchedule}`
                    : 'Backups Disabled'}
                </div>
                <div className="mt-2 font-mono text-xs text-slate-400">
                  Retention: {data.backupRetentionDays} days
                </div>
              </div>
            </div>

            {/* DLP Policies Table */}
            <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0D131F]">
              <div className="border-b border-slate-800 px-5 py-3.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  Data Loss Prevention (DLP) Policies
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0A0F18] text-slate-400">
                      <th className="px-4 py-3 font-medium">Policy Name</th>
                      <th className="px-4 py-3 font-medium">Detection Method</th>
                      <th className="px-4 py-3 font-medium">Scope</th>
                      <th className="px-4 py-3 font-medium">Action</th>
                      <th className="px-4 py-3 text-right font-medium">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.dlpPolicies.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-8 text-center text-slate-400"
                        >
                          No DLP policies configured for this organization.
                        </td>
                      </tr>
                    ) : (
                      data.dlpPolicies.map((pol) => (
                        <tr key={pol.id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-3.5 font-medium text-slate-100">
                            {pol.name}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-300">
                            {pol.patternType}
                          </td>
                          <td className="px-4 py-3.5 text-slate-300">
                            {pol.scope}
                          </td>
                          <td className="px-4 py-3.5 font-mono uppercase text-cyan-300">
                            {pol.action}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleToggleDlp(pol.id)}
                              className="inline-flex items-center"
                            >
                              <StatusIndicator
                                tone={pol.enabled ? 'success' : 'neutral'}
                                label={pol.enabled ? 'Enabled' : 'Disabled'}
                              />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </DataStateWrapper>

      <ConfirmDialog
        open={confirmRotate}
        onClose={() => setConfirmRotate(false)}
        onConfirm={handleRotateKey}
        title="Rotate Organization KMS Key?"
        message="This initiates envelope key rotation for newly ingested telemetry and snapshots. Existing encrypted blocks remain readable via key versioning."
        confirmLabel="Rotate Key"
        loading={rotating}
      />
    </div>
  );
}

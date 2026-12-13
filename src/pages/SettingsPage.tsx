import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  KeyRound,
  LogOut,
  RefreshCw,
  Save,
  Server,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { DEFAULT_API_BASE_URL, veilopsApi } from '../services/veilopsApi';
import { DEMO_SETTINGS } from '../data/demoData';
import type { ApiState, TimeRange, WorkspaceSettings } from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';

export function SettingsPage() {
  const {
    mode,
    token,
    activeOrgId,
    user,
    isAuthenticated,
    setAuthModalOpen,
    signOut,
  } = useVeilops();

  const [state, setState] = useState<ApiState<WorkspaceSettings>>({
    status: 'idle',
    data: null,
  });
  const [draft, setDraft] = useState<WorkspaceSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setSaveMessage(null);
    setSaveError(null);
    if (mode === 'demo') {
      setState({
        status: 'success',
        data: DEMO_SETTINGS,
        lastUpdated: new Date().toISOString(),
      });
      setDraft(DEMO_SETTINGS);
      return;
    }

    setState((s) => ({ ...s, status: 'loading' }));
    const res = await veilopsApi.getSettings({
      token,
      organizationId: activeOrgId,
    });
    setState(res);
    if (res.status === 'success' && res.data) {
      setDraft(res.data);
    } else {
      setDraft(null);
    }
  }, [mode, token, activeOrgId]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaveMessage(null);
    setSaveError(null);

    if (mode === 'demo') {
      const updated = { ...draft, updatedAt: new Date().toISOString() };
      setState({ status: 'success', data: updated });
      setDraft(updated);
      setSaveMessage('Demo Mode: Workspace settings saved locally.');
      return;
    }

    setSaving(true);
    const res = await veilopsApi.updateSettings(
      { token, organizationId: activeOrgId },
      draft
    );
    setSaving(false);

    if (res.status !== 'success' || !res.data) {
      setSaveError(res.error || 'Failed to save workspace settings.');
      return;
    }
    setState(res);
    setDraft(res.data);
    setSaveMessage('Settings updated on VEILOPS backend.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Workspace Settings
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Manage authentication session, backend endpoint configuration, and alert routing preferences.
          </p>
        </div>

        <button
          type="button"
          onClick={loadSettings}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Reload Settings
        </button>
      </div>

      {/* Session & Backend Connection Card (Always Accessible) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <KeyRound className="h-4 w-4 text-cyan-400" />
            Authentication &amp; Session
          </div>
          {user ? (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Signed in as</span>
                <span className="font-mono text-slate-200">{user.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Role</span>
                <span className="capitalize text-slate-200">{user.role}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Provider</span>
                <span className="capitalize text-slate-200">
                  {user.authProvider}
                </span>
              </div>
              {mode === 'production' && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={signOut}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 text-xs text-slate-400">
              <p>No active authentication session in Production Mode.</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-lg bg-cyan-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Sign In / Configure Token
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Server className="h-4 w-4 text-emerald-400" />
            Backend API Target
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-xs text-slate-200">
            {DEFAULT_API_BASE_URL}
          </div>
          <p className="text-xs text-slate-400">
            Status:{' '}
            <span className="font-medium text-slate-200">
              {mode === 'demo'
                ? 'Isolated Demo Mode (API bypassed)'
                : isAuthenticated
                  ? 'Authenticated Bearer Session'
                  : 'Unauthenticated'}
            </span>
          </p>
        </div>
      </div>

      {saveMessage && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {saveMessage}
        </div>
      )}
      {saveError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {saveError}
        </div>
      )}

      {/* Backend Workspace Settings Form */}
      <DataStateWrapper
        state={state}
        onRetry={loadSettings}
        emptyIcon={<BellRing className="h-6 w-6 text-slate-400" />}
        emptyTitle="No workspace preferences stored yet."
        emptyDescription="Workspace notification and threshold defaults will appear once returned by the backend."
      >
        {() =>
          draft && (
            <form
              onSubmit={handleSave}
              className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 space-y-5"
            >
              <h3 className="text-sm font-semibold text-slate-100">
                Alert Routing &amp; Collector Thresholds
              </h3>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Alert Email Recipients
                  </label>
                  <input
                    type="text"
                    value={draft.alertEmailRecipients}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        alertEmailRecipients: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Slack Webhook URL
                  </label>
                  <input
                    type="url"
                    value={draft.slackWebhookUrl}
                    onChange={(e) =>
                      setDraft({ ...draft, slackWebhookUrl: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Default Telemetry Time Window
                  </label>
                  <select
                    value={draft.defaultTimeRange}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        defaultTimeRange: e.target.value as TimeRange,
                      })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="15m">15m</option>
                    <option value="1h">1h</option>
                    <option value="24h">24h</option>
                    <option value="7d">7d</option>
                    <option value="30d">30d</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Collector Heartbeat Timeout (Seconds)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={3600}
                    value={draft.heartbeatTimeoutSec}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        heartbeatTimeoutSec: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={draft.alertEmailEnabled}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        alertEmailEnabled: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-cyan-500"
                  />
                  Enable Email Incident Alerts
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={draft.pagerDutyEnabled}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pagerDutyEnabled: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-cyan-500"
                  />
                  Enable PagerDuty Escalation
                </label>
              </div>

              <div className="flex justify-end border-t border-slate-800/80 pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </form>
          )
        }
      </DataStateWrapper>
    </div>
  );
}

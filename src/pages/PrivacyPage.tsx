import React, { useCallback, useEffect, useState } from 'react';
import {
  EyeOff,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi } from '../services/veilopsApi';
import { DEMO_PRIVACY } from '../data/demoData';
import type { ApiState, PrivacyConfig } from '../types/veilops';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';

export function PrivacyPage() {
  const { mode, token, activeOrgId } = useVeilops();
  const [state, setState] = useState<ApiState<PrivacyConfig>>({
    status: 'idle',
    data: null,
  });
  const [draft, setDraft] = useState<PrivacyConfig | null>(null);
  const [newField, setNewField] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadPrivacy = useCallback(async () => {
    setSaveMessage(null);
    setSaveError(null);
    if (mode === 'demo') {
      setState({
        status: 'success',
        data: DEMO_PRIVACY,
        lastUpdated: new Date().toISOString(),
      });
      setDraft(DEMO_PRIVACY);
      return;
    }

    setState((s) => ({ ...s, status: 'loading' }));
    const res = await veilopsApi.getPrivacyConfig({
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
    loadPrivacy();
  }, [loadPrivacy]);

  const handleSave = async () => {
    if (!draft) return;
    setSaveMessage(null);
    setSaveError(null);

    if (mode === 'demo') {
      const updated = { ...draft, updatedAt: new Date().toISOString() };
      setState({ status: 'success', data: updated });
      setDraft(updated);
      setSaveMessage('Demo Mode: Privacy policy updated locally (not sent to backend).');
      return;
    }

    setSaving(true);
    const res = await veilopsApi.updatePrivacyConfig(
      { token, organizationId: activeOrgId },
      draft
    );
    setSaving(false);

    if (res.status !== 'success' || !res.data) {
      setSaveError(res.error || 'Failed to save privacy configuration.');
      return;
    }
    setState(res);
    setDraft(res.data);
    setSaveMessage('Privacy configuration saved to VEILOPS backend.');
  };

  const addPattern = () => {
    const trimmed = newField.trim();
    if (!trimmed || !draft) return;
    if (!draft.redactedFieldPatterns.includes(trimmed)) {
      setDraft({
        ...draft,
        redactedFieldPatterns: [...draft.redactedFieldPatterns, trimmed],
      });
    }
    setNewField('');
  };

  const removePattern = (pattern: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      redactedFieldPatterns: draft.redactedFieldPatterns.filter(
        (p) => p !== pattern
      ),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Telemetry Privacy &amp; Redaction
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Configure edge PII scrubbing, IP anonymization, and regulatory compliance controls before ingestion.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadPrivacy}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!draft || saving}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Policy'}
          </button>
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

      <DataStateWrapper
        state={state}
        onRetry={loadPrivacy}
        emptyIcon={<EyeOff className="h-6 w-6 text-slate-400" />}
        emptyTitle="No privacy policy configured yet."
        emptyDescription="The backend returned no privacy configuration record for this organization."
      >
        {() =>
          draft && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Scrubbing Toggles */}
              <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Edge Ingestion Redaction Controls
                </h3>

                {(
                  [
                    {
                      key: 'piiRedactionEnabled',
                      label: 'Automatic PII Redaction',
                      desc: 'Mask emails, phone numbers, SSNs, and auth headers at the collector edge.',
                    },
                    {
                      key: 'anonymizeIpAddresses',
                      label: 'Anonymize Client IP Addresses',
                      desc: 'Hash or zero out final octets of IPv4/IPv6 client addresses prior to storage.',
                    },
                    {
                      key: 'redactHostnames',
                      label: 'Pseudonymize Internal Hostnames',
                      desc: 'Replace internal FQDN identifiers with deterministic opaque host tokens.',
                    },
                    {
                      key: 'logPayloadScrubbing',
                      label: 'Log & Trace Payload Scrubbing',
                      desc: 'Strip request bodies and stack-frame environment variables from telemetry.',
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-slate-800 bg-[#070B12] p-3.5"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-200">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {item.desc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft[item.key]}
                      onChange={(e) =>
                        setDraft({ ...draft, [item.key]: e.target.checked })
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                    />
                  </label>
                ))}
              </div>

              {/* Compliance & Retention */}
              <div className="space-y-6">
                <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-slate-100">
                      Compliance Profiles &amp; Retention
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-[#070B12] p-3">
                      <span className="text-xs font-medium text-slate-200">
                        GDPR Strict Mode
                      </span>
                      <input
                        type="checkbox"
                        checked={draft.gdprComplianceMode}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            gdprComplianceMode: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-cyan-500"
                      />
                    </label>

                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-[#070B12] p-3">
                      <span className="text-xs font-medium text-slate-200">
                        HIPAA Safeguards
                      </span>
                      <input
                        type="checkbox"
                        checked={draft.hipaaComplianceMode}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            hipaaComplianceMode: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-cyan-500"
                      />
                    </label>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      Telemetry Retention Window (Days)
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={3650}
                      value={draft.telemetryRetentionDays}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          telemetryRetentionDays: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-[#0D131F] p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Redacted Field Keys
                  </h3>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newField}
                      onChange={(e) => setNewField(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addPattern();
                        }
                      }}
                      placeholder="Add field key (e.g. authorization, ssn)"
                      className="flex-1 rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={addPattern}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {draft.redactedFieldPatterns.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No custom redacted keys defined.
                      </p>
                    ) : (
                      draft.redactedFieldPatterns.map((pat) => (
                        <span
                          key={pat}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#070B12] px-2.5 py-1 font-mono text-xs text-slate-200"
                        >
                          {pat}
                          <button
                            type="button"
                            onClick={() => removePattern(pat)}
                            aria-label={`Remove ${pat}`}
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        }
      </DataStateWrapper>
    </div>
  );
}

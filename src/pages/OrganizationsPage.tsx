import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import { veilopsApi } from '../services/veilopsApi';
import { DataStateWrapper } from '../components/ui/DataStateWrapper';
import { StatusIndicator, nodeStatusTone } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';

export function OrganizationsPage() {
  const {
    mode,
    token,
    organizationsState,
    activeOrgId,
    setActiveOrgId,
    refreshOrganizations,
  } = useVeilops();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'demo') {
      setError('Organization creation is disabled in Demo Mode.');
      return;
    }

    setCreating(true);
    const res = await veilopsApi.createOrganization(
      { token, organizationId: activeOrgId },
      { name: name.trim(), slug: slug.trim() }
    );
    setCreating(false);

    if (res.status !== 'success' || !res.data) {
      setError(res.error || 'Failed to create organization.');
      return;
    }

    setCreateOpen(false);
    setName('');
    setSlug('');
    await refreshOrganizations();
    setActiveOrgId(res.data.id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Organizations &amp; Tenant Isolation
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Switch active organization scope or provision a new isolated tenant workspace.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={refreshOrganizations}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D131F] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Organization
          </button>
        </div>
      </div>

      <DataStateWrapper
        state={organizationsState}
        onRetry={refreshOrganizations}
        emptyIcon={<Building2 className="h-6 w-6 text-slate-400" />}
        emptyTitle="No organizations returned by backend."
        emptyDescription="Create an organization or ask an administrator to invite your account to an existing tenant."
        emptyAction={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
          >
            <Plus className="h-4 w-4" />
            Create Organization
          </button>
        }
      >
        {(orgs) => (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {orgs.map((org) => {
              const isActive = org.id === activeOrgId;
              return (
                <div
                  key={org.id}
                  className={`flex flex-col justify-between rounded-xl border p-5 transition ${
                    isActive
                      ? 'border-cyan-500/50 bg-[#0D131F]'
                      : 'border-slate-800/80 bg-[#0D131F] hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-slate-100">
                          {org.name}
                        </h3>
                        <p className="mt-0.5 font-mono text-xs text-slate-500">
                          {org.slug} · {org.plan}
                        </p>
                      </div>
                      <StatusIndicator
                        tone={nodeStatusTone(org.status)}
                        label={org.status}
                      />
                    </div>

                    <div className="mt-4 flex items-center gap-4 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Users className="h-3.5 w-3.5 text-slate-500" />
                        {org.memberCount} members
                      </span>
                      {typeof org.collectorCount === 'number' && (
                        <span className="font-mono tabular-nums">
                          {org.collectorCount} collectors
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3.5">
                    <span className="font-mono text-[11px] text-slate-500">
                      Created {new Date(org.createdAt).toLocaleDateString()}
                    </span>
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Active Context
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveOrgId(org.id)}
                        className="rounded-md border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
                      >
                        Switch Workspace
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DataStateWrapper>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Organization"
        description="Provision a new tenant boundary for collectors, telemetry, and role-based access."
      >
        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Organization Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slug) {
                  setSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, '')
                  );
                }
              }}
              placeholder="Acme Security Operations"
              className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Slug Identifier
            </label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="acme-secops"
              className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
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
              disabled={creating}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create Organization'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import React from 'react';
import {
  AlertTriangle,
  Lock,
  RefreshCw,
  ServerOff,
  FlaskConical,
} from 'lucide-react';
import type { ApiState } from '../../types/veilops';
import { useVeilops } from '../../context/VeilopsContext';

interface DataStateWrapperProps<T> {
  state: ApiState<T>;
  emptyTitle: string;
  emptyDescription?: string;
  emptyIcon?: React.ReactNode;
  emptyAction?: React.ReactNode;
  onRetry?: () => void;
  loadingSkeleton?: React.ReactNode;
  children: (data: T) => React.ReactNode;
}

export function DataStateWrapper<T>({
  state,
  emptyTitle,
  emptyDescription,
  emptyIcon,
  emptyAction,
  onRetry,
  loadingSkeleton,
  children,
}: DataStateWrapperProps<T>) {
  const { setAuthModalOpen, setMode, mode } = useVeilops();

  if (state.status === 'idle' || state.status === 'loading') {
    if (loadingSkeleton) return <>{loadingSkeleton}</>;
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-12 rounded-lg bg-slate-900/90 border border-slate-800/80" />
        <div className="h-44 rounded-lg bg-slate-900/90 border border-slate-800/80" />
      </div>
    );
  }

  if (state.status === 'unauthorized') {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-[#0D131F] p-8 text-center">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
          <Lock className="h-5 w-5" />
        </div>
        <h3 className="text-base font-semibold text-slate-100">
          Authentication Required
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
          {state.error ||
            'Sign in with your VEILOPS account or Firebase session to load production workspace data.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap shrink-0"
          >
            Sign In to VEILOPS
          </button>
          {mode === 'production' && (
            <button
              type="button"
              onClick={() => setMode('demo')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FlaskConical className="h-4 w-4 text-amber-400" />
              Preview in Demo Mode
            </button>
          )}
        </div>
      </div>
    );
  }

  if (state.status === 'unavailable') {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#0D131F] p-8 text-center">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-slate-300">
          <ServerOff className="h-5 w-5" />
        </div>
        <h3 className="text-base font-semibold text-slate-100">
          Endpoint Unavailable
        </h3>
        <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-400">
          {state.error ||
            'This capability is not currently exposed by the connected VEILOPS backend.'}
        </p>
        {onRetry && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-4 w-4" />
              Retry Check
            </button>
          </div>
        )}
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-[#0D131F] p-8 text-center">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h3 className="text-base font-semibold text-slate-100">
          Failed to Load Backend Data
        </h3>
        <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-400">
          {state.error ||
            'An unexpected error occurred while querying the VEILOPS API. No synthetic fallback data is shown.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-white whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-4 w-4" />
              Retry Request
            </button>
          )}
          {mode === 'production' && (
            <button
              type="button"
              onClick={() => setMode('demo')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FlaskConical className="h-4 w-4 text-amber-400" />
              Inspect UI in Demo Mode
            </button>
          )}
        </div>
      </div>
    );
  }

  if (state.status === 'empty' || state.data === null) {
    return (
      <div className="rounded-xl border border-slate-800/90 bg-[#0D131F] px-6 py-12 text-center">
        {emptyIcon && (
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 text-slate-400">
            {emptyIcon}
          </div>
        )}
        <h3 className="text-base font-semibold text-slate-100">{emptyTitle}</h3>
        {emptyDescription && (
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
            {emptyDescription}
          </p>
        )}
        {emptyAction && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {emptyAction}
          </div>
        )}
      </div>
    );
  }

  return <>{children(state.data)}</>;
}

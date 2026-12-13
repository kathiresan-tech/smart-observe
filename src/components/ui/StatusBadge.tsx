import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  ShieldAlert,
  Info,
} from 'lucide-react';

type SemanticTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

const TONE_CLASSES: Record<SemanticTone, string> = {
  success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  danger: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  info: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300',
  neutral: 'border-slate-700 bg-slate-800/70 text-slate-300',
};

export function StatusIndicator({
  tone,
  label,
}: {
  tone: SemanticTone;
  label: string;
}) {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
        ? AlertTriangle
        : tone === 'danger'
          ? XCircle
          : tone === 'info'
            ? Info
            : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function severityTone(severity: string): SemanticTone {
  switch (severity.toLowerCase()) {
    case 'critical':
    case 'high':
      return 'danger';
    case 'medium':
      return 'warning';
    case 'low':
      return 'info';
    default:
      return 'neutral';
  }
}

export function nodeStatusTone(status: string): SemanticTone {
  switch (status.toLowerCase()) {
    case 'healthy':
    case 'connected':
    case 'active':
    case 'resolved':
    case 'success':
      return 'success';
    case 'degraded':
    case 'acknowledged':
    case 'pending':
    case 'trial':
      return 'warning';
    case 'critical':
    case 'open':
    case 'denied':
    case 'failure':
    case 'suspended':
    case 'revoked':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function SeverityBadge({ severity }: { severity: string }) {
  const tone = severityTone(severity);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium capitalize whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]}`}
    >
      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
      <span>{severity}</span>
    </span>
  );
}

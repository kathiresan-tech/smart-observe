import React, { useState } from 'react';
import type { TelemetryPoint } from '../../types/veilops';

interface TelemetryChartProps {
  points: TelemetryPoint[];
  series: Array<{
    key: 'cpuAvg' | 'memoryAvg' | 'diskAvg' | 'healthScore' | 'networkInMbps';
    label: string;
    color: string;
    unit?: string;
  }>;
  height?: number;
  emptyMessage?: string;
}

export function TelemetryAreaChart({
  points,
  series,
  height = 220,
  emptyMessage = 'No telemetry data received yet.',
}: TelemetryChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});

  if (!points || points.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-[#090E17] px-4 text-center"
      >
        <p className="text-sm font-medium text-slate-300">{emptyMessage}</p>
        <p className="mt-1 text-xs text-slate-500">
          Time-series telemetry frames will render automatically once collectors report metrics.
        </p>
      </div>
    );
  }

  const width = 680;
  const padLeft = 38;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const visibleSeries = series.filter((s) => !hiddenKeys[s.key]);

  const maxY = series.some((s) => s.key === 'networkInMbps' && !hiddenKeys[s.key])
    ? Math.max(
        100,
        ...points.map((p) =>
          Math.max(
            ...visibleSeries.map((s) => Number(p[s.key] ?? 0))
          )
        )
      )
    : 100;

  const getX = (idx: number) => {
    if (points.length === 1) return padLeft + plotW / 2;
    return padLeft + (idx / (points.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    const clamped = Math.max(0, Math.min(maxY, val));
    return padTop + plotH - (clamped / maxY) * plotH;
  };

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {series.map((s) => {
            const isHidden = Boolean(hiddenKeys[s.key]);
            return (
              <button
                key={s.key}
                type="button"
                onClick={() =>
                  setHiddenKeys((prev) => ({ ...prev, [s.key]: !prev[s.key] }))
                }
                className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  isHidden
                    ? 'border-slate-800 bg-slate-900/40 text-slate-500'
                    : 'border-slate-800 bg-slate-900 text-slate-200 hover:border-slate-700'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-sm"
                  style={{ backgroundColor: isHidden ? '#475569' : s.color }}
                />
                {s.label}
              </button>
            );
          })}
        </div>

        {hoverIdx !== null && points[hoverIdx] && (
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-slate-300 tabular-nums">
            <span className="text-slate-400">{points[hoverIdx].label}</span>
            {visibleSeries.map((s) => (
              <span key={s.key} style={{ color: s.color }}>
                {s.label}: {points[hoverIdx][s.key] ?? '—'}
                {s.unit ?? '%'}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Telemetry time-series chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            {visibleSeries.map((s) => (
              <linearGradient
                key={`grad-${s.key}`}
                id={`grad-${s.key}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={s.color} stopOpacity="0.24" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.01" />
              </linearGradient>
            ))}
          </defs>

          {/* Horizontal Gridlines */}
          {gridTicks.map((t) => {
            const y = padTop + plotH - t * plotH;
            const val = Math.round(t * maxY);
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#1E293B"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 font-mono text-[10px]"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* Series Areas & Lines */}
          {visibleSeries.map((s) => {
            const coords = points
              .map((p, idx) => {
                const raw = p[s.key];
                if (raw === null || raw === undefined) return null;
                return { x: getX(idx), y: getY(Number(raw)) };
              })
              .filter((c): c is { x: number; y: number } => c !== null);

            if (coords.length === 0) return null;
            const linePath = coords
              .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`)
              .join(' ');
            const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${
              padTop + plotH
            } L ${coords[0].x} ${padTop + plotH} Z`;

            return (
              <g key={s.key}>
                <path d={areaPath} fill={`url(#grad-${s.key})`} />
                <path
                  d={linePath}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          {/* Hover vertical guideline */}
          {hoverIdx !== null && points[hoverIdx] && (
            <g>
              <line
                x1={getX(hoverIdx)}
                y1={padTop}
                x2={getX(hoverIdx)}
                y2={padTop + plotH}
                stroke="#475569"
                strokeWidth="1"
              />
              {visibleSeries.map((s) => {
                const raw = points[hoverIdx][s.key];
                if (raw === null || raw === undefined) return null;
                return (
                  <circle
                    key={`pt-${s.key}`}
                    cx={getX(hoverIdx)}
                    cy={getY(Number(raw))}
                    r="4"
                    fill={s.color}
                    stroke="#070B12"
                    strokeWidth="1.5"
                  />
                );
              })}
            </g>
          )}

          {/* X-axis labels */}
          {points.map((p, idx) => {
            if (points.length > 8 && idx % Math.ceil(points.length / 6) !== 0 && idx !== points.length - 1) {
              return null;
            }
            return (
              <text
                key={`lbl-${idx}`}
                x={getX(idx)}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[10px]"
              >
                {p.label}
              </text>
            );
          })}

          {/* Interactive hover columns */}
          {points.map((_, idx) => {
            const colWidth = plotW / Math.max(1, points.length);
            return (
              <rect
                key={`hit-${idx}`}
                x={getX(idx) - colWidth / 2}
                y={padTop}
                width={colWidth}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

interface RadialGaugeProps {
  value: number | null;
  label: string;
  size?: number;
}

export function RadialGauge({ value, label, size = 128 }: RadialGaugeProps) {
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value));
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    value === null
      ? '#334155'
      : value >= 80
        ? '#10B981'
        : value >= 55
          ? '#F59E0B'
          : '#EF4444';

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#1E293B"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {value === null ? '—' : `${Math.round(value)}%`}
          </span>
          <span className="text-[11px] text-slate-400">{label}</span>
        </div>
      </div>
    </div>
  );
}

"use client";

import { ArrowUpRight } from "lucide-react";

interface ReadinessOverviewProps {
  rulesDone: boolean;
  profileDone: boolean;
  micDone: boolean;
  flagsClean: boolean;
  sampleRateLabel: string;
  onAction: () => void;
}

export function ReadinessOverview({
  rulesDone,
  profileDone,
  micDone,
  flagsClean,
  sampleRateLabel,
  onAction,
}: ReadinessOverviewProps) {
  const checks = [rulesDone, profileDone, micDone, flagsClean];
  const readyCount = checks.filter(Boolean).length;
  const inProgressCount = !micDone ? 1 : !flagsClean ? 1 : 0;
  const pendingCount = Math.max(0, 4 - readyCount - inProgressCount);

  const total = 4;
  const r = 46;
  const c = 2 * Math.PI * r;

  const readyLen = (readyCount / total) * c;
  const progressLen = (inProgressCount / total) * c;
  const pendingLen = (pendingCount / total) * c;

  return (
    <section className="bento-card flex flex-col justify-between p-5 sm:p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">
            Session Overview
          </h2>
          <p className="mt-0.5 text-[11.5px] text-ink-muted">
            {sampleRateLabel} · 16-bit PCM
          </p>
        </div>
        <button
          type="button"
          onClick={onAction}
          title="Jump to Audio Check"
          className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-ink-secondary transition-colors hover:border-ink hover:text-ink cursor-pointer"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Crisp Segmented Donut Ring */}
      <div className="my-4 flex items-center justify-center">
        <div className="relative h-32 w-32">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
            {/* Base track */}
            <circle
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke="#eef1f6"
              strokeWidth="16"
            />
            {/* Ready arc (Emerald / Sky) */}
            {readyCount > 0 && (
              <circle
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke="#0ea5e9"
                strokeWidth="16"
                strokeDasharray={`${readyLen} ${c}`}
                strokeDashoffset={0}
                className="transition-all duration-500"
              />
            )}
            {/* In-progress arc (Orange) */}
            {inProgressCount > 0 && (
              <circle
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke="#f97316"
                strokeWidth="16"
                strokeDasharray={`${progressLen} ${c}`}
                strokeDashoffset={-readyLen}
                className="transition-all duration-500"
              />
            )}
            {/* Pending subtle arc */}
            {pendingCount > 0 && (
              <circle
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="16"
                strokeDasharray={`${pendingLen} ${c}`}
                strokeDashoffset={-(readyLen + progressLen)}
                className="transition-all duration-500"
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-2xl font-bold tracking-tight text-ink tabular-nums">
              {readyCount}/4
            </span>
            <span className="text-[10px] font-medium text-ink-muted">
              {readyCount === 4 ? "All Ready" : "Checks"}
            </span>
          </div>
        </div>
      </div>

      {/* Legend matching crisp SaaS style */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-ink-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-orange" />
          In Progress: <strong className="text-ink">{inProgressCount}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky" />
          Ready: <strong className="text-ink">{readyCount}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-slate-300" />
          Pending: <strong className="text-ink">{pendingCount}</strong>
        </span>
      </div>
    </section>
  );
}

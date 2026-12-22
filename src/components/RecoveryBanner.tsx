"use client";

import { Download, HardDrive, Trash2 } from "lucide-react";
import type { RecoverySessionInfo } from "@/lib/types";
import { formatDuration } from "@/lib/projects";

interface RecoveryBannerProps {
  sessions: RecoverySessionInfo[];
  busyKey: string | null;
  onRecover: (session: RecoverySessionInfo) => void;
  onDiscard: (sessionKey: string) => void;
}

export function RecoveryBanner({
  sessions,
  busyKey,
  onRecover,
  onDiscard,
}: RecoveryBannerProps) {
  if (sessions.length === 0) return null;

  return (
    <section className="rounded-[24px] border border-amber-200 bg-[#FFF8E7] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink">
              Unsaved local recording found
            </h3>
            <span className="text-[11px] text-warn">IndexedDB recovery</span>
          </div>

          <div className="mt-2.5 space-y-2">
            {sessions.slice(0, 3).map((s) => (
              <div
                key={s.sessionKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-surface px-3 py-2"
              >
                <div className="min-w-0 text-[11.5px]">
                  <span className="font-mono font-semibold text-ink">
                    {s.taskCode}_{s.sessionId}_{s.role}
                  </span>
                  <span className="ml-2 font-mono text-[10.5px] text-ink-muted">
                    {formatDuration(s.durationSec)} · {s.sampleRate} Hz
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyKey === s.sessionKey}
                    onClick={() => onRecover(s)}
                    className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-[11px] font-medium text-white hover:bg-ink/90 disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    {busyKey === s.sessionKey ? "Exporting…" : "Export WAV"}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === s.sessionKey}
                    onClick={() => onDiscard(s.sessionKey)}
                    className="inline-flex items-center rounded-full border border-line bg-surface p-1.5 text-ink-muted hover:text-rec cursor-pointer"
                    title="Discard saved chunks"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

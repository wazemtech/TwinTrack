"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Download,
  FileAudio,
  FileJson,
  FileSpreadsheet,
  FolderDown,
  RotateCcw,
  Send,
} from "lucide-react";
import type {
  DeliverableFile,
  Role,
  TaskCode,
  TransferState,
} from "@/lib/types";
import { formatBytes, formatDuration } from "@/lib/projects";

interface DownloadsPanelProps {
  role: Role;
  taskCode: TaskCode;
  sessionId: string;
  deliverables: DeliverableFile[];
  transferState: TransferState;
  transferProgress: number;
  transferError: string | null;
  guestBackupFile: DeliverableFile | null;
  syncOffsetMs: number;
  estimatedRttMs: number;
  onRetryGuestTransfer: () => void;
  onStartNewSession: () => void;
}

const FILE_BADGE_STYLES: Record<DeliverableFile["key"], string> = {
  host: "bg-[#EDF6FF] text-[#0284C7]",
  guest: "bg-[#FFF3EC] text-[#EA580C]",
  stereo: "bg-[#ECFDF5] text-[#059669]",
  metadata: "bg-[#F8EEFA] text-[#9333EA]",
};

function triggerDownload(file: DeliverableFile) {
  const a = document.createElement("a");
  a.href = file.url;
  a.download = file.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function DownloadsPanel({
  role,
  taskCode,
  sessionId,
  deliverables,
  transferState,
  transferProgress,
  transferError,
  guestBackupFile,
  syncOffsetMs,
  estimatedRttMs,
  onRetryGuestTransfer,
  onStartNewSession,
}: DownloadsPanelProps) {
  const handleDownloadAll = () => {
    deliverables.forEach((file, idx) => {
      window.setTimeout(() => triggerDownload(file), idx * 350);
    });
  };

  if (role === "guest") {
    return (
      <section className="bento-card mx-auto max-w-xl p-8 text-center">
        {transferState === "completed" ? (
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-ok">
              <Check className="h-7 w-7" strokeWidth={2.5} />
            </div>
            <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink">
              Delivered to Host
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-ink-secondary">
              Your uncompressed mono WAV for{" "}
              <strong className="font-mono text-ink">{sessionId}</strong> was
              transferred directly over peer-to-peer WebRTC. Zero cloud upload.
            </p>
          </>
        ) : transferState === "failed" ? (
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rec">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink">
              Transfer Interrupted
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-ink-secondary">
              {transferError ||
                "Connection closed before transfer finished. Retry below or save your backup WAV."}
            </p>
            <button
              type="button"
              onClick={onRetryGuestTransfer}
              className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-white hover:bg-ink/90 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" /> Retry Transfer
            </button>
          </>
        ) : (
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#EDF6FF] text-sky">
              <ArrowUpRight className="h-6 w-6 animate-pulse" />
            </div>
            <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink">
              Sending track to Host…
            </h2>
            <p className="mt-1.5 text-xs text-ink-secondary">
              Keep this tab open until delivery finishes.
            </p>
            <div className="mx-auto mt-5 max-w-xs">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEFF4]">
                <div
                  className="h-full rounded-full bg-sky transition-all duration-150"
                  style={{ width: `${transferProgress}%` }}
                />
              </div>
              <p className="mt-2 font-mono text-[11px] tabular-nums text-ink-muted">
                {transferProgress.toFixed(0)}%
              </p>
            </div>
          </>
        )}

        {guestBackupFile && (
          <div className="mt-6 border-t border-line pt-5">
            <p className="text-[11px] text-ink-muted">
              {transferState === "failed"
                ? "Save your local emergency backup:"
                : "Backup copy (only needed if Host asks):"}
            </p>
            <button
              type="button"
              onClick={() => triggerDownload(guestBackupFile)}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-line bg-subtle px-4 py-2 text-xs font-medium text-ink hover:border-ink cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {guestBackupFile.filename}
              <span className="font-mono text-[10px] text-ink-muted">
                {formatBytes(guestBackupFile.sizeBytes)}
              </span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onStartNewSession}
          className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Start new session
        </button>
      </section>
    );
  }

  return (
    <section className="bento-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-6 py-5 sm:px-7">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-700">
            <Check className="h-3 w-3" /> {taskCode} · {sessionId}
          </span>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-ink">
            Deliverables Ready
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
            Offset {syncOffsetMs >= 0 ? "+" : ""}
            {syncOffsetMs.toFixed(1)} ms · RTT {estimatedRttMs.toFixed(1)} ms ·
            Linear PCM 16-bit
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadAll}
          className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-semibold text-white shadow-[0_6px_16px_-6px_rgba(17,19,24,0.45)] transition-colors hover:bg-ink/90 cursor-pointer"
        >
          <FolderDown className="h-4 w-4" />
          Download All ({deliverables.length})
        </button>
      </div>

      <ul className="divide-y divide-line">
        {deliverables.map((file) => {
          const isWav = file.key !== "metadata";
          const Icon = isWav
            ? FileAudio
            : taskCode === "TS-102"
              ? FileSpreadsheet
              : FileJson;

          return (
            <li
              key={file.key}
              className="flex flex-col gap-3 px-6 py-4 transition-colors hover:bg-subtle/40 sm:flex-row sm:items-center sm:justify-between sm:px-7"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${FILE_BADGE_STYLES[file.key]}`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{file.label}</p>
                  <p className="truncate font-mono text-[11px] text-ink-muted">
                    {file.filename} · {formatBytes(file.sizeBytes)}
                  </p>

                  {file.qc && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-ink-secondary">
                        {file.qc.sampleRate} Hz
                      </span>
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-ink-secondary">
                        {file.qc.bitsPerSample}-bit
                      </span>
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-ink-secondary">
                        {file.qc.channels === 1 ? "Mono" : "Stereo L/R"}
                      </span>
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-ink-secondary">
                        {formatDuration(file.qc.durationSec)}
                      </span>
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-ink-secondary">
                        {file.qc.peakDbfs.toFixed(1)} dB
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          file.qc.clippedSamples === 0
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {file.qc.clippedSamples === 0
                          ? "0 clips"
                          : `${file.qc.clippedSamples} clips`}
                      </span>
                    </div>
                  )}

                  {file.qc && file.qc.warnings.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 text-[11px] text-amber-700">
                      {file.qc.warnings.map((w, i) => (
                        <li key={i} className="flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => triggerDownload(file)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Download
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-subtle/40 px-6 py-4 sm:px-7">
        <p className="text-[11.5px] text-ink-secondary">
          Keep original filenames and submit files uncompressed.
        </p>
        <button
          type="button"
          onClick={onStartNewSession}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:underline cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" /> New session
        </button>
      </div>
    </section>
  );
}

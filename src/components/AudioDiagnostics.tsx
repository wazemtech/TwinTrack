"use client";

import { AlertTriangle, Mic, RefreshCw } from "lucide-react";
import type { MicDiagnostics, TaskCode } from "@/lib/types";

interface AudioDiagnosticsProps {
  taskCode: TaskCode;
  targetSampleRate: 48000 | 16000;
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  diagnostics: MicDiagnostics | null;
  micReady: boolean;
  micError: string | null;
  onEnableMic: () => void;
  isBusy: boolean;
}

function SignalBarRow({
  label,
  statusText,
  percent,
  colorClass,
}: {
  label: string;
  statusText: string;
  percent: number;
  colorClass: string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="font-medium text-ink">{label}</span>
        <span className="font-mono text-[10.5px] font-medium text-ink-secondary">
          {statusText}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEFF4]">
        <div
          className={`h-full rounded-full transition-all duration-500 ${colorClass}`}
          style={{ width: `${Math.max(4, Math.min(100, percent))}%` }}
        />
      </div>
    </div>
  );
}

export function AudioDiagnostics({
  taskCode,
  targetSampleRate,
  devices,
  selectedDeviceId,
  onSelectDevice,
  diagnostics,
  micReady,
  micError,
  onEnableMic,
  isBusy,
}: AudioDiagnosticsProps) {
  const anyProcessingOn =
    diagnostics &&
    (diagnostics.echoCancellation === true ||
      diagnostics.noiseSuppression === true ||
      diagnostics.autoGainControl === true);

  const ecClean = diagnostics ? diagnostics.echoCancellation === false : false;
  const nsClean = diagnostics ? diagnostics.noiseSuppression === false : false;
  const agcClean = diagnostics ? diagnostics.autoGainControl === false : false;
  const rateMatch = diagnostics
    ? diagnostics.contextSampleRate === targetSampleRate
    : false;
  const headsetOk = diagnostics ? !diagnostics.isLikelyBluetooth : false;

  return (
    <section id="section-audio" className="bento-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold tracking-tight text-ink">
            Audio Signal Overview
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {diagnostics
              ? diagnostics.deviceLabel
              : `Enable mic to verify untouched ${targetSampleRate / 1000} kHz PCM`}
          </p>
        </div>

        <button
          type="button"
          onClick={onEnableMic}
          disabled={isBusy}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-all cursor-pointer disabled:opacity-50 ${
            micReady
              ? "border border-line bg-surface text-ink-secondary hover:border-ink hover:text-ink"
              : "bg-ink text-white shadow-[0_6px_16px_-6px_rgba(17,19,24,0.45)] hover:bg-ink/90"
          }`}
        >
          {micReady ? (
            <>
              <RefreshCw className="h-3.5 w-3.5" /> Re-check
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5" /> Enable Mic
            </>
          )}
        </button>
      </div>

      {/* Input Device Picker */}
      {devices.length > 0 && (
        <div className="mt-3.5">
          <select
            aria-label="Select microphone"
            value={selectedDeviceId}
            onChange={(e) => onSelectDevice(e.target.value)}
            disabled={isBusy}
            className="studio-input w-full rounded-2xl px-3.5 py-2.5 text-xs font-medium disabled:opacity-60"
          >
            {devices.map((d, idx) => (
              <option key={d.deviceId || idx} value={d.deviceId}>
                {d.label || `Microphone ${idx + 1}`}
              </option>
            ))}
          </select>
        </div>
      )}

      {micError && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{micError}</span>
        </div>
      )}

      {/* Colorful Rounded Pill Status Bars (Invoice Overview style!) */}
      <div className="mt-5 space-y-3.5">
        <SignalBarRow
          label="Echo Cancellation"
          statusText={
            !diagnostics
              ? "Pending"
              : diagnostics.echoCancellation === false
                ? "OFF · Raw"
                : diagnostics.echoCancellation === true
                  ? "ON · Warn"
                  : "N/A"
          }
          percent={!diagnostics ? 14 : ecClean ? 100 : 48}
          colorClass={
            !diagnostics
              ? "bg-violet/35"
              : ecClean
                ? "bg-[#9333EA]"
                : "bg-amber-400"
          }
        />
        <SignalBarRow
          label="Noise Suppression"
          statusText={
            !diagnostics
              ? "Pending"
              : diagnostics.noiseSuppression === false
                ? "OFF · Raw"
                : diagnostics.noiseSuppression === true
                  ? "ON · Warn"
                  : "N/A"
          }
          percent={!diagnostics ? 14 : nsClean ? 100 : 48}
          colorClass={
            !diagnostics
              ? "bg-rose-300"
              : nsClean
                ? "bg-[#F43F5E]"
                : "bg-amber-400"
          }
        />
        <SignalBarRow
          label="Auto Gain Control"
          statusText={
            !diagnostics
              ? "Pending"
              : diagnostics.autoGainControl === false
                ? "OFF · Raw"
                : diagnostics.autoGainControl === true
                  ? "ON · Warn"
                  : "N/A"
          }
          percent={!diagnostics ? 14 : agcClean ? 100 : 48}
          colorClass={
            !diagnostics
              ? "bg-sky/35"
              : agcClean
                ? "bg-[#0EA5E9]"
                : "bg-amber-400"
          }
        />
        <SignalBarRow
          label="Sample Rate Match"
          statusText={
            !diagnostics
              ? `Target ${targetSampleRate} Hz`
              : `${diagnostics.contextSampleRate} Hz${
                  diagnostics.hardwareSampleRate
                    ? ` (HW ${diagnostics.hardwareSampleRate})`
                    : ""
                }`
          }
          percent={!diagnostics ? 14 : rateMatch ? 100 : 62}
          colorClass={
            !diagnostics
              ? "bg-emerald-300"
              : rateMatch
                ? "bg-[#10B981]"
                : "bg-[#F59E0B]"
          }
        />
        <SignalBarRow
          label="Headset & Wired Path"
          statusText={
            !diagnostics
              ? "Check pending"
              : headsetOk
                ? "No BT detected"
                : "Bluetooth warning"
          }
          percent={!diagnostics ? 14 : headsetOk ? 100 : 35}
          colorClass={
            !diagnostics
              ? "bg-amber-200"
              : headsetOk
                ? "bg-[#F59E0B]"
                : "bg-rose-500"
          }
        />
      </div>

      {/* Conditional Safety Banners */}
      {diagnostics?.isLikelyBluetooth && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-[11.5px] text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Bluetooth mic detected.</strong> Switch to wired earphones
            to avoid narrowband call compression.
          </span>
        </div>
      )}

      {taskCode === "TS-102" && diagnostics?.isResampledWarning && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11.5px] leading-relaxed text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>16 kHz pilot notice:</strong> Hardware runs at{" "}
            <span className="font-mono font-semibold">
              {diagnostics.hardwareSampleRate ?? "unknown"} Hz
            </span>
            . Browser may internally resample — inspect a 30s pilot WAV before
            full batch recording.
          </span>
        </div>
      )}

      {anyProcessingOn && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11.5px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Browser kept audio processing ON. Disable OS noise suppression for
            untouched capture.
          </span>
        </div>
      )}
    </section>
  );
}

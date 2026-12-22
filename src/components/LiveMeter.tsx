"use client";

import { useEffect, useRef } from "react";
import { Volume2, VolumeX } from "lucide-react";

interface LiveMeterProps {
  label: string;
  rms: number;
  peak: number;
  clipped: boolean;
  totalClippedCount?: number;
  wave: Float32Array;
  isRecording: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
}

export function LiveMeter({
  label,
  rms,
  peak,
  clipped,
  totalClippedCount = 0,
  wave,
  isRecording,
  muted,
  onToggleMute,
}: LiveMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const peakDbfs = peak > 0.00001 ? 20 * Math.log10(peak) : -60;
  const meterPercent = Math.min(100, Math.max(0, ((peakDbfs + 60) / 60) * 100));
  const rmsPercent = Math.min(
    100,
    Math.max(0, (((rms > 0.00001 ? 20 * Math.log10(rms) : -60) + 60) / 60) * 100)
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = wave.length || 32;
    const gap = 5;
    const barW = Math.max(4, (w - gap * (bars - 1)) / bars);

    for (let i = 0; i < bars; i++) {
      const val = Math.min(1, Math.abs(wave[i] || 0) * 3.5);
      const barH = Math.max(5, val * (h - 8));
      const x = i * (barW + gap);
      const y = (h - barH) / 2;

      if (clipped) {
        ctx.fillStyle = "#f43f5e";
      } else if (isRecording) {
        ctx.fillStyle = val > 0.78 ? "#f59e0b" : "#10b981";
      } else {
        ctx.fillStyle = val > 0.5 ? "#0ea5e9" : "#93c5fd";
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 999);
      ctx.fill();
    }
  }, [wave, clipped, isRecording]);

  return (
    <div className="bento-card p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              clipped
                ? "bg-rec"
                : isRecording
                  ? "bg-ok animate-pulse-rec"
                  : "bg-sky"
            }`}
          />
          <span className="truncate text-[13px] font-semibold text-ink">
            {label}
          </span>
          {clipped && (
            <span className="rounded-full bg-rec px-2 py-0.5 font-mono text-[9.5px] font-bold text-white">
              CLIP
            </span>
          )}
          {!clipped && totalClippedCount > 0 && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-amber-700">
              {totalClippedCount} clips
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded-full bg-subtle px-2.5 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-ink-secondary">
            {peakDbfs <= -59 ? "-∞" : peakDbfs.toFixed(1)} dB
          </span>
          {onToggleMute && (
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? "Unmute partner audio" : "Mute partner audio"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-ink-secondary hover:border-ink hover:text-ink cursor-pointer"
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5 text-rec" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-ok" />
              )}
            </button>
          )}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={480}
        height={52}
        className="mt-3 h-[52px] w-full rounded-2xl bg-[#F4F7FB] px-3 py-2"
      />

      <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-[#ECEFF4]">
        <div
          className={`absolute inset-y-0 left-0 rounded-full transition-all duration-75 ${
            clipped
              ? "bg-rec"
              : meterPercent > 86
                ? "bg-amber-500"
                : isRecording
                  ? "bg-ok"
                  : "bg-sky"
          }`}
          style={{ width: `${meterPercent}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-white/35 transition-all duration-75"
          style={{ width: `${rmsPercent}%` }}
        />
      </div>
    </div>
  );
}

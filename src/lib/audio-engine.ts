import { initSessionRecord, savePcmChunk } from "./idb-store";
import type { MicDiagnostics, Role, TaskCode } from "./types";

const BLUETOOTH_LABEL_REGEX =
  /(bluetooth|airpods|earbuds|\bbuds\b|hands-free|ag audio|\bsco\b|\btws\b|wireless|freebuds|oneplus buds|galaxy buds|pixel buds|wh-1000|wf-1000|bose qc)/i;

export function isLikelyBluetoothMic(label: string): boolean {
  if (!label) return false;
  return BLUETOOTH_LABEL_REGEX.test(label);
}

/**
 * Probes the browser's default hardware AudioContext sample rate.
 */
export async function detectHardwareSampleRate(): Promise<number | null> {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    const probe = new AudioCtx();
    const rate = probe.sampleRate;
    await probe.close();
    return rate;
  } catch {
    return null;
  }
}

export async function listAudioInputs(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === "audioinput");
}

/**
 * Opens microphone stream with mandatory raw capture constraints:
 * echoCancellation: false, noiseSuppression: false, autoGainControl: false.
 */
export async function openRawMicStream(
  targetSampleRate: 48000 | 16000,
  deviceId?: string
): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "Microphone capture is unavailable. Open this app over HTTPS (or localhost) in Google Chrome."
    );
  }

  const constraints: MediaStreamConstraints = {
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      channelCount: { ideal: 1 },
      sampleRate: { ideal: targetSampleRate },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    video: false,
  };

  return navigator.mediaDevices.getUserMedia(constraints);
}

export interface MeterSnapshot {
  rms: number;
  peak: number;
  clipped: boolean;
  wave: Float32Array;
}

export interface CaptureResult {
  chunks: Int16Array[];
  totalSamples: number;
  clippedSamples: number;
  sampleRate: number;
  actualStartEpochMs: number;
}

/**
 * Manages AudioContext + AudioWorkletNode raw Int16 PCM capture + IndexedDB persistence.
 */
export class PcmRecorderEngine {
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private worklet: AudioWorkletNode | null = null;
  private muteGain: GainNode | null = null;
  private stream: MediaStream | null = null;

  private chunks: Int16Array[] = [];
  private chunkIndex = 0;
  private totalSamples = 0;
  private clippedSamples = 0;
  private sampleRate: number = 48000;
  private activeSessionKey: string | null = null;
  private isCapturing = false;
  private actualStartEpochMs = 0;
  private pendingWrites: Promise<void>[] = [];
  private flushResolver: ((res: CaptureResult) => void) | null = null;
  private onMeter?: (snapshot: MeterSnapshot) => void;
  private onStats?: (totalSamples: number, clippedSamples: number) => void;

  async init(params: {
    stream: MediaStream;
    targetSampleRate: 48000 | 16000;
    hardwareSampleRate: number | null;
    onMeter?: (snapshot: MeterSnapshot) => void;
    onStats?: (totalSamples: number, clippedSamples: number) => void;
  }): Promise<MicDiagnostics> {
    await this.destroy();

    this.stream = params.stream;
    this.onMeter = params.onMeter;
    this.onStats = params.onStats;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    try {
      this.ctx = new AudioCtx({
        sampleRate: params.targetSampleRate,
        latencyHint: "interactive",
      });
    } catch {
      this.ctx = new AudioCtx({ latencyHint: "interactive" });
    }

    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }

    await this.ctx.audioWorklet.addModule("/pcm-worklet.js");

    this.sampleRate = this.ctx.sampleRate;
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.worklet = new AudioWorkletNode(this.ctx, "pcm-capture-processor", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: { chunkSize: 4096 },
    });

    // Silent sink keeps AudioWorklet actively pulling without local echo feedback
    this.muteGain = this.ctx.createGain();
    this.muteGain.gain.value = 0;

    this.worklet.port.onmessage = (event) => this.handleWorkletMessage(event.data);

    this.source.connect(this.worklet);
    this.worklet.connect(this.muteGain);
    this.muteGain.connect(this.ctx.destination);

    const track = this.stream.getAudioTracks()[0];
    const settings = track?.getSettings ? track.getSettings() : {};
    const label = track?.label || "Default Microphone";

    const isLikelyBluetooth = isLikelyBluetoothMic(label);
    const hwRate = params.hardwareSampleRate;
    const isResampledWarning =
      params.targetSampleRate === 16000 &&
      ((hwRate !== null && hwRate !== 16000) || this.sampleRate !== 16000);

    return {
      deviceLabel: label,
      deviceId: settings.deviceId || "",
      hardwareSampleRate: hwRate,
      contextSampleRate: this.sampleRate,
      trackSampleRate: settings.sampleRate ?? null,
      channelCount: settings.channelCount ?? null,
      echoCancellation: settings.echoCancellation,
      noiseSuppression: settings.noiseSuppression,
      autoGainControl: settings.autoGainControl,
      isLikelyBluetooth,
      isResampledWarning,
    };
  }

  private handleWorkletMessage(msg: {
    type: string;
    rms?: number;
    peak?: number;
    clipped?: boolean;
    wave?: Float32Array;
    samples?: Int16Array;
    totalSamples?: number;
    clippedSamples?: number;
    sampleRate?: number;
  }) {
    if (!msg || !msg.type) return;

    if (msg.type === "meter" && this.onMeter) {
      this.onMeter({
        rms: msg.rms ?? 0,
        peak: msg.peak ?? 0,
        clipped: Boolean(msg.clipped),
        wave: msg.wave ?? new Float32Array(32),
      });
      return;
    }

    if (msg.type === "chunk" && msg.samples) {
      const idx = this.chunkIndex++;
      const total = msg.totalSamples ?? this.totalSamples + msg.samples.length;
      const clipped = msg.clippedSamples ?? this.clippedSamples;
      this.totalSamples = total;
      this.clippedSamples = clipped;
      this.chunks.push(msg.samples);

      if (this.onStats) {
        this.onStats(total, clipped);
      }

      if (this.activeSessionKey) {
        const writePromise = savePcmChunk(
          this.activeSessionKey,
          idx,
          msg.samples,
          total,
          this.sampleRate
        );
        this.pendingWrites.push(writePromise);
        if (this.pendingWrites.length > 20) {
          this.pendingWrites = this.pendingWrites.slice(-10);
        }
      }
      return;
    }

    if (msg.type === "flushed") {
      this.isCapturing = false;
      this.totalSamples = msg.totalSamples ?? this.totalSamples;
      this.clippedSamples = msg.clippedSamples ?? this.clippedSamples;

      const resolver = this.flushResolver;
      this.flushResolver = null;
      if (resolver) {
        Promise.allSettled(this.pendingWrites).then(() => {
          resolver({
            chunks: this.chunks,
            totalSamples: this.totalSamples,
            clippedSamples: this.clippedSamples,
            sampleRate: this.sampleRate,
            actualStartEpochMs: this.actualStartEpochMs,
          });
        });
      }
    }
  }

  async startCapture(params: {
    sessionKey: string;
    taskCode: TaskCode;
    sessionId: string;
    role: Role;
  }): Promise<number> {
    if (!this.worklet || !this.ctx) {
      throw new Error("Audio engine is not initialized.");
    }
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }

    this.chunks = [];
    this.chunkIndex = 0;
    this.totalSamples = 0;
    this.clippedSamples = 0;
    this.pendingWrites = [];
    this.activeSessionKey = params.sessionKey;
    this.isCapturing = true;

    await initSessionRecord({
      sessionKey: params.sessionKey,
      taskCode: params.taskCode,
      sessionId: params.sessionId,
      role: params.role,
      sampleRate: this.sampleRate,
    });

    this.actualStartEpochMs = Date.now();
    this.worklet.port.postMessage({ type: "start" });
    return this.actualStartEpochMs;
  }

  stopCapture(): Promise<CaptureResult> {
    if (!this.worklet || !this.isCapturing) {
      return Promise.resolve({
        chunks: this.chunks,
        totalSamples: this.totalSamples,
        clippedSamples: this.clippedSamples,
        sampleRate: this.sampleRate,
        actualStartEpochMs: this.actualStartEpochMs,
      });
    }

    return new Promise((resolve) => {
      const timeout = window.setTimeout(() => {
        if (this.flushResolver) {
          this.flushResolver = null;
          this.isCapturing = false;
          resolve({
            chunks: this.chunks,
            totalSamples: this.totalSamples,
            clippedSamples: this.clippedSamples,
            sampleRate: this.sampleRate,
            actualStartEpochMs: this.actualStartEpochMs,
          });
        }
      }, 2000);

      this.flushResolver = (res) => {
        window.clearTimeout(timeout);
        resolve(res);
      };
      this.worklet?.port.postMessage({ type: "stop" });
    });
  }

  getSampleRate(): number {
    return this.sampleRate;
  }

  getCurrentSamples(): number {
    return this.totalSamples;
  }

  async destroy(): Promise<void> {
    this.isCapturing = false;
    this.flushResolver = null;
    try {
      this.worklet?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.source?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.muteGain?.disconnect();
    } catch {
      // ignore
    }
    this.worklet = null;
    this.source = null;
    this.muteGain = null;

    if (this.ctx && this.ctx.state !== "closed") {
      try {
        await this.ctx.close();
      } catch {
        // ignore
      }
    }
    this.ctx = null;
    this.stream = null;
  }
}

/**
 * Screen Wake Lock helpers so phones stay awake during recording.
 */
interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

export async function acquireWakeLock(): Promise<WakeLockSentinelLike | null> {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
    return null;
  }
  try {
    const nav = navigator as unknown as {
      wakeLock: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
    };
    return await nav.wakeLock.request("screen");
  } catch {
    return null;
  }
}

export async function releaseWakeLock(
  sentinel: WakeLockSentinelLike | null
): Promise<void> {
  if (!sentinel || sentinel.released) return;
  try {
    await sentinel.release();
  } catch {
    // ignore
  }
}

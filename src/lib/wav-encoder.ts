import type { WavQcReport } from "./types";

/**
 * Concatenates an array of Int16Array PCM chunks into a single contiguous Int16Array.
 */
export function concatInt16Chunks(chunks: Int16Array[]): Int16Array {
  let totalLength = 0;
  for (let i = 0; i < chunks.length; i++) {
    totalLength += chunks[i].length;
  }
  const merged = new Int16Array(totalLength);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return merged;
}

/**
 * Writes a standard 44-byte RIFF/WAVE header for uncompressed 16-bit Linear PCM.
 */
export function writeWavHeader(
  view: DataView,
  sampleRate: number,
  numChannels: 1 | 2,
  totalFrames: number
): void {
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const dataByteLength = totalFrames * blockAlign;

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (uncompressed Linear PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataByteLength, true);
}

/**
 * Encodes mono Int16 PCM samples into an uncompressed RIFF/WAVE Blob.
 */
export function encodeMonoWav(
  pcm: Int16Array,
  sampleRate: number
): Blob {
  const dataByteLength = pcm.byteLength;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);
  writeWavHeader(view, sampleRate, 1, pcm.length);

  const outBytes = new Uint8Array(buffer, 44);
  const srcBytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  outBytes.set(srcBytes);

  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Interleaves Host (Left) and Guest (Right) Int16 PCM tracks into a stereo
 * RIFF/WAVE file, applying silence padding based on clock-sync offset so no
 * captured audio sample is discarded.
 *
 * guestOffsetMs = (guestActualStartMs - hostActualStartMs)
 *   > 0 => Guest started later  => pad start of Guest (Right) channel with zeros
 *   < 0 => Guest started earlier => pad start of Host (Left) channel with zeros
 */
export function encodeStereoAlignedWav(
  hostPcm: Int16Array,
  guestPcm: Int16Array,
  sampleRate: number,
  guestOffsetMs: number
): { blob: Blob; totalFrames: number; clippedSamples: number; peakDbfs: number; rmsDbfs: number } {
  // Clamp extreme clock anomalies (> 10s) to avoid huge accidental silence pads
  const clampedOffsetMs = Math.max(-10000, Math.min(10000, guestOffsetMs));
  const offsetFrames = Math.round((Math.abs(clampedOffsetMs) / 1000) * sampleRate);

  const hostPad = clampedOffsetMs < 0 ? offsetFrames : 0;
  const guestPad = clampedOffsetMs > 0 ? offsetFrames : 0;

  const totalFrames = Math.max(hostPcm.length + hostPad, guestPcm.length + guestPad);
  const buffer = new ArrayBuffer(44 + totalFrames * 4); // 2 channels * 2 bytes
  const view = new DataView(buffer);
  writeWavHeader(view, sampleRate, 2, totalFrames);

  const stereo = new Int16Array(buffer, 44, totalFrames * 2);
  let sumSq = 0;
  let peak = 0;
  let clippedSamples = 0;

  for (let i = 0; i < totalFrames; i++) {
    const hIdx = i - hostPad;
    const gIdx = i - guestPad;
    const left = hIdx >= 0 && hIdx < hostPcm.length ? hostPcm[hIdx] : 0;
    const right = gIdx >= 0 && gIdx < guestPcm.length ? guestPcm[gIdx] : 0;

    stereo[i * 2] = left;
    stereo[i * 2 + 1] = right;

    const absL = left < 0 ? -left : left;
    const absR = right < 0 ? -right : right;
    const maxAbs = absL > absR ? absL : absR;
    if (maxAbs > peak) peak = maxAbs;
    if (absL >= 32735) clippedSamples++;
    if (absR >= 32735) clippedSamples++;

    const normL = left / 32768;
    const normR = right / 32768;
    sumSq += (normL * normL + normR * normR) * 0.5;
  }

  const rms = totalFrames > 0 ? Math.sqrt(sumSq / totalFrames) : 0;
  const peakNorm = peak / 32768;
  const peakDbfs = peakNorm > 0 ? 20 * Math.log10(peakNorm) : -96;
  const rmsDbfs = rms > 0 ? 20 * Math.log10(rms) : -96;

  return {
    blob: new Blob([buffer], { type: "audio/wav" }),
    totalFrames,
    clippedSamples,
    peakDbfs,
    rmsDbfs,
  };
}

/**
 * Inspects mono Int16 PCM data and produces a QC report for operator review.
 */
export function buildMonoQcReport(
  pcm: Int16Array,
  sampleRate: number,
  filename: string,
  label: string,
  targetSampleRate: number,
  minDurationSec: number
): WavQcReport {
  let sumSq = 0;
  let peak = 0;
  let clippedSamples = 0;

  for (let i = 0; i < pcm.length; i++) {
    const val = pcm[i];
    const abs = val < 0 ? -val : val;
    if (abs > peak) peak = abs;
    if (abs >= 32735) clippedSamples++;
    const norm = val / 32768;
    sumSq += norm * norm;
  }

  const rms = pcm.length > 0 ? Math.sqrt(sumSq / pcm.length) : 0;
  const peakNorm = peak / 32768;
  const peakDbfs = peakNorm > 0 ? 20 * Math.log10(peakNorm) : -96;
  const rmsDbfs = rms > 0 ? 20 * Math.log10(rms) : -96;
  const durationSec = sampleRate > 0 ? pcm.length / sampleRate : 0;

  const warnings: string[] = [];
  if (sampleRate !== targetSampleRate) {
    warnings.push(`Sample rate mismatch: captured ${sampleRate} Hz (expected ${targetSampleRate} Hz).`);
  }
  if (clippedSamples > 0) {
    warnings.push(`${clippedSamples} clipped sample(s) detected.`);
  }
  if (durationSec < minDurationSec) {
    warnings.push(`Duration (${durationSec.toFixed(1)}s) is under target minimum (${minDurationSec}s).`);
  }
  if (peakNorm < 0.01) {
    warnings.push("Very low peak level — verify microphone was not muted.");
  }

  return {
    label,
    filename,
    sampleRate,
    bitsPerSample: 16,
    channels: 1,
    audioFormat: "Linear PCM (1)",
    durationSec,
    fileSizeBytes: 44 + pcm.byteLength,
    totalFrames: pcm.length,
    peakDbfs,
    rmsDbfs,
    clippedSamples,
    warnings,
  };
}

/**
 * Parses a received WAV file buffer, verifies RIFF/WAVE PCM header integrity,
 * and returns the Int16 PCM payload alongside sample rate.
 */
export function parseMonoWavBuffer(buffer: ArrayBuffer): {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  pcm: Int16Array;
} {
  if (buffer.byteLength < 44) {
    throw new Error("Received WAV file is smaller than 44-byte header.");
  }
  const view = new DataView(buffer);
  const readAscii = (offset: number, len: number) => {
    let out = "";
    for (let i = 0; i < len; i++) {
      out += String.fromCharCode(view.getUint8(offset + i));
    }
    return out;
  };

  if (readAscii(0, 4) !== "RIFF" || readAscii(8, 4) !== "WAVE") {
    throw new Error("Invalid WAV container (missing RIFF/WAVE signature).");
  }

  const audioFormat = view.getUint16(20, true);
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitsPerSample = view.getUint16(34, true);
  const dataSize = view.getUint32(40, true);

  if (audioFormat !== 1) {
    throw new Error(`Unsupported WAV audioFormat (${audioFormat}); expected uncompressed PCM (1).`);
  }
  if (bitsPerSample !== 16) {
    throw new Error(`Unsupported bit depth (${bitsPerSample}); expected 16-bit PCM.`);
  }
  if (buffer.byteLength < 44 + dataSize) {
    throw new Error("Received WAV payload is truncated.");
  }

  const byteSlice = buffer.slice(44, 44 + dataSize);
  const pcm = new Int16Array(byteSlice);
  return { sampleRate, channels, bitsPerSample, pcm };
}

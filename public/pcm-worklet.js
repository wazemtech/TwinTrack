/**
 * Teanbris Studio — Raw Linear PCM AudioWorklet Processor
 * Captures untouched mono Float32 samples and converts directly to Int16 PCM.
 * Zero lossy codec, zero MediaRecorder, zero processing.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const processorOptions = (options && options.processorOptions) || {};
    this.targetChunkSize = processorOptions.chunkSize || 4096;
    this.isRecording = false;
    this.chunkBuffer = new Int16Array(this.targetChunkSize);
    this.chunkOffset = 0;
    this.totalSamples = 0;
    this.clippedSamples = 0;

    // Metering (~20 Hz updates for smooth UI VU meter)
    this.meterCounter = 0;
    this.meterSumSq = 0;
    this.meterPeak = 0;
    this.meterWindow = Math.max(256, Math.round(sampleRate / 20));
    this.wavePreview = new Float32Array(32);
    this.waveStep = Math.max(1, Math.floor(this.meterWindow / 32));
    this.waveIdx = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || !msg.type) return;

      if (msg.type === "start") {
        this.isRecording = true;
        this.chunkOffset = 0;
        this.totalSamples = 0;
        this.clippedSamples = 0;
        this.port.postMessage({
          type: "started",
          currentTime,
          currentFrame,
          sampleRate,
        });
      } else if (msg.type === "stop") {
        if (this.isRecording) {
          this.isRecording = false;
          this.flushRemaining();
        }
        this.port.postMessage({
          type: "flushed",
          totalSamples: this.totalSamples,
          clippedSamples: this.clippedSamples,
          sampleRate,
        });
      }
    };
  }

  flushRemaining() {
    if (this.chunkOffset > 0) {
      const slice = this.chunkBuffer.slice(0, this.chunkOffset);
      this.port.postMessage(
        {
          type: "chunk",
          samples: slice,
          totalSamples: this.totalSamples,
          clippedSamples: this.clippedSamples,
        },
        [slice.buffer]
      );
      this.chunkOffset = 0;
    }
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channel = input[0];

    for (let i = 0; i < channel.length; i++) {
      const s = channel[i];
      const abs = s < 0 ? -s : s;

      // Live meter update (runs even before recording so mic check works)
      this.meterSumSq += s * s;
      if (abs > this.meterPeak) this.meterPeak = abs;
      if (this.meterCounter % this.waveStep === 0 && this.waveIdx < 32) {
        this.wavePreview[this.waveIdx++] = s;
      }
      this.meterCounter++;

      if (this.meterCounter >= this.meterWindow) {
        const rms = Math.sqrt(this.meterSumSq / this.meterCounter);
        const preview = this.wavePreview.slice(0);
        this.port.postMessage({
          type: "meter",
          rms,
          peak: this.meterPeak,
          clipped: this.meterPeak >= 0.999,
          wave: preview,
        });
        this.meterCounter = 0;
        this.meterSumSq = 0;
        this.meterPeak = 0;
        this.waveIdx = 0;
        this.wavePreview.fill(0);
      }

      // Raw Int16 Linear PCM capture
      if (this.isRecording) {
        if (abs >= 0.999) {
          this.clippedSamples++;
        }
        const clamped = s > 1 ? 1 : s < -1 ? -1 : s;
        this.chunkBuffer[this.chunkOffset++] =
          clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
        this.totalSamples++;

        if (this.chunkOffset >= this.targetChunkSize) {
          const out = this.chunkBuffer;
          this.chunkBuffer = new Int16Array(this.targetChunkSize);
          this.chunkOffset = 0;
          this.port.postMessage(
            {
              type: "chunk",
              samples: out,
              totalSamples: this.totalSamples,
              clippedSamples: this.clippedSamples,
            },
            [out.buffer]
          );
        }
      }
    }

    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);

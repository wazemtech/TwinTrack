# Teanbris Studio — Dual-Track Web Call Recorder

Lightweight browser-based 2-speaker call recorder built with **Next.js (Static Export) + React + TypeScript + Tailwind CSS**.  
Captures untouched uncompressed **16-bit Linear PCM WAV** tracks locally via `AudioWorkletNode` and transfers the Guest track directly to the Host over a **WebRTC DataChannel** — zero cloud audio storage needed.

## Project Modes (Neutral Codes)

- **`TS-101`** (`/?task=TS-101`) — **48 kHz, 16-bit PCM WAV**, quiet room natural Hindi conversation, outputs 3 WAVs + session JSON.
- **`TS-102`** (`/?task=TS-102`) — **16 kHz native, 16-bit PCM WAV**, 11 Indic languages, Track A / B1 / B2 picker, outputs 3 WAVs + strict 9-column `metadata.csv`.

## Key Features

- **100% Client-Side Audio:** Raw `AudioWorkletProcessor` (`public/pcm-worklet.js`) writes Int16 Linear PCM directly with zero `MediaRecorder`/MP3/AAC/Opus compression.
- **Forced Raw Mic Flags:** `echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false` with live diagnostic verification.
- **Safety Warnings:** Bluetooth headset detection and `16 kHz` browser resampling detection.
- **No Clap Needed:** 3× WebRTC `ping/pong` RTT sync aligns Left (`Host`) and Right (`Guest`) channels automatically inside the stereo reference WAV.
- **Crash-Safe Storage:** IndexedDB chunk buffering + recovery banner if a tab refreshes unexpectedly.
- **Wake Lock Support:** Keeps mobile screens awake while recording.
- **Optional TURN Relay:** Configurable directly via the **Network** modal for strict 4G/5G NAT environments.

## Local Development

```bash
npm install
npm run dev
```

Open:
- `http://localhost:3000/?task=TS-101`
- `http://localhost:3000/?task=TS-102`

## Build & Verify

```bash
npm run lint
npm run build
```

`next.config.ts` is configured with `output: "export"`, producing a pure static bundle in `out/`.

## Deploy to Vercel

### Option 1: GitHub + Vercel Dashboard (Recommended)
1. Push this repository to GitHub (or GitLab / Bitbucket).
2. Import the repository in [Vercel](https://vercel.com/new).
3. Keep the default **Next.js** framework preset (no environment variables required).
4. Click **Deploy** — Vercel automatically serves `out/` over HTTPS with headers from `vercel.json` (including `Permissions-Policy: microphone=(self)` and `/pcm-worklet.js` MIME headers).

### Option 2: Vercel CLI
```bash
npm i -g vercel
vercel --prod
```

> **Note:** Real mobile devices require **HTTPS** (provided automatically by Vercel) for `getUserMedia` microphone capture and Screen Wake Lock API.

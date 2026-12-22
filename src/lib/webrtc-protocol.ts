import type { DataConnection } from "peerjs";
import type { NetworkConfig, TaskCode } from "./types";

const NET_CONFIG_KEY = "twintrack_network_cfg_v1";

export const DEFAULT_NETWORK_CONFIG: NetworkConfig = {
  peerHost: "",
  peerPort: "",
  peerPath: "/peerjs",
  peerSecure: true,
  turnUrls: "",
  turnUsername: "",
  turnCredential: "",
};

export function loadNetworkConfig(): NetworkConfig {
  if (typeof window === "undefined") return DEFAULT_NETWORK_CONFIG;
  try {
    const raw = window.localStorage.getItem(NET_CONFIG_KEY);
    if (!raw) return DEFAULT_NETWORK_CONFIG;
    const parsed = JSON.parse(raw) as Partial<NetworkConfig>;
    return { ...DEFAULT_NETWORK_CONFIG, ...parsed };
  } catch {
    return DEFAULT_NETWORK_CONFIG;
  }
}

export function saveNetworkConfig(cfg: NetworkConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NET_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function buildIceServers(cfg: NetworkConfig): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:global.stun.twilio.com:3478" },
  ];

  const rawTurn = cfg.turnUrls.trim();
  if (rawTurn) {
    const urls = rawTurn
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      servers.push({
        urls,
        ...(cfg.turnUsername.trim() ? { username: cfg.turnUsername.trim() } : {}),
        ...(cfg.turnCredential.trim()
          ? { credential: cfg.turnCredential.trim() }
          : {}),
      });
    }
  } else {
    // Keep PeerJS built-in community TURN relays as fallback when no custom TURN is provided
    servers.push({
      urls: [
        "turn:eu-0.turn.peerjs.com:3478",
        "turn:us-0.turn.peerjs.com:3478",
      ],
      username: "peerjs",
      credential: "peerjsp",
    });
  }
  return servers;
}

export function normalizeSessionCode(sessionId: string): string {
  return sessionId
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 10);
}

export function buildHostPeerId(taskCode: TaskCode, sessionId: string): string {
  const code = normalizeSessionCode(sessionId).replace(/[^A-Z0-9]/g, "").toLowerCase();
  return `twintrack-${taskCode.toLowerCase().replace(/[^a-z0-9]/g, "")}-${code}`;
}

export function buildGuestPeerId(taskCode: TaskCode, sessionId: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${buildHostPeerId(taskCode, sessionId)}-g-${rand}`;
}

export const TRANSFER_CHUNK_BYTES = 16 * 1024; // 16 KB safe across Chrome/Edge/Safari/Android
const MAX_BUFFERED_AMOUNT = 1024 * 1024; // 1 MB backpressure high-water mark
const LOW_BUFFERED_AMOUNT = 256 * 1024;

function waitForBufferDrain(dc: RTCDataChannel | undefined): Promise<void> {
  if (!dc || dc.bufferedAmount <= MAX_BUFFERED_AMOUNT) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    try {
      dc.bufferedAmountLowThreshold = LOW_BUFFERED_AMOUNT;
    } catch {
      // ignore if browser disallows setting threshold
    }
    const onLow = () => {
      cleanup();
      resolve();
    };
    const timer = window.setInterval(() => {
      if (dc.readyState !== "open" || dc.bufferedAmount <= LOW_BUFFERED_AMOUNT) {
        cleanup();
        resolve();
      }
    }, 30);
    const cleanup = () => {
      window.clearInterval(timer);
      dc.removeEventListener("bufferedamountlow", onLow);
    };
    dc.addEventListener("bufferedamountlow", onLow);
  });
}

/**
 * Streams a binary Blob (e.g., Speaker B raw mono WAV) over a PeerJS WebRTC DataChannel
 * in safe 16 KB ArrayBuffer chunks with flow-control backpressure.
 */
export async function sendBlobChunksOverPeer(params: {
  conn: DataConnection;
  blob: Blob;
  onProgress: (sentBytes: number, totalBytes: number) => void;
}): Promise<void> {
  const { conn, blob, onProgress } = params;
  const totalBytes = blob.size;
  const rawBuffer = await blob.arrayBuffer();
  const dc = (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel;

  let offset = 0;
  while (offset < totalBytes) {
    if (!conn.open) {
      throw new Error("DataChannel closed before transfer completed.");
    }
    await waitForBufferDrain(dc);

    const end = Math.min(offset + TRANSFER_CHUNK_BYTES, totalBytes);
    const chunk = rawBuffer.slice(offset, end);
    conn.send(chunk);

    offset = end;
    onProgress(offset, totalBytes);

    // Yield every 8 chunks so UI progress bar paints smoothly on mobile Chrome
    if ((offset / TRANSFER_CHUNK_BYTES) % 8 === 0) {
      await new Promise((r) => window.setTimeout(r, 0));
    }
  }
}

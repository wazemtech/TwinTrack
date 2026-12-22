export type TaskCode = "TS-101" | "TS-102";
export type Role = "host" | "guest";

export type TrackType = "Track A" | "Track B1" | "Track B2";

export type Gender = "Male" | "Female" | "Other";

export type AgeGroup = "18-24" | "25-34" | "35-44" | "45-54" | "55+";

export type AppPhase =
  | "setup"
  | "lobby"
  | "recording"
  | "processing"
  | "done";

export type TransferState =
  | "idle"
  | "sending"
  | "receiving"
  | "completed"
  | "failed";

export interface SpeakerProfile {
  speakerId: string; // Persistent UUID
  displayLabel: string; // Optional short nickname (never PII)
  language: string;
  gender: Gender;
  ageGroup: AgeGroup;
  trackType: TrackType;
  environment: string;
  emotionFocus?: string;
}

export interface ProjectFilenames {
  hostMono: (sessionId: string) => string;
  guestMono: (sessionId: string) => string;
  stereoRef: (sessionId: string) => string;
  metadataFile: (sessionId: string) => string;
}

export interface ProjectConfig {
  code: TaskCode;
  label: string;
  shortSubtitle: string;
  targetSampleRate: 48000 | 16000;
  bitDepth: 16;
  minDurationSec: number; // 300s (5 min)
  maxDurationSec: number; // 600s (10 min)
  hasTrackPicker: boolean;
  defaultLanguage: string;
  languages: string[];
  guidelineSummary: string[];
  trackRules?: {
    id: TrackType;
    title: string;
    badge: string;
    description: string;
    environments: string[];
  }[];
  filenames: ProjectFilenames;
  prompts: Record<string, string[]>;
}

export interface MicDiagnostics {
  deviceLabel: string;
  deviceId: string;
  hardwareSampleRate: number | null;
  contextSampleRate: number;
  trackSampleRate: number | null;
  channelCount: number | null;
  echoCancellation: boolean | undefined;
  noiseSuppression: boolean | undefined;
  autoGainControl: boolean | undefined;
  isLikelyBluetooth: boolean;
  isResampledWarning: boolean;
}

export interface WavQcReport {
  label: string;
  filename: string;
  sampleRate: number;
  bitsPerSample: 16;
  channels: 1 | 2;
  audioFormat: string;
  durationSec: number;
  fileSizeBytes: number;
  totalFrames: number;
  peakDbfs: number;
  rmsDbfs: number;
  clippedSamples: number;
  warnings: string[];
}

export interface DeliverableFile {
  key: "host" | "guest" | "stereo" | "metadata";
  label: string;
  filename: string;
  blob: Blob;
  url: string;
  sizeBytes: number;
  qc?: WavQcReport;
}

export interface RecoverySessionInfo {
  sessionKey: string;
  taskCode: TaskCode;
  sessionId: string;
  role: Role;
  sampleRate: number;
  chunkCount: number;
  totalSamples: number;
  durationSec: number;
  updatedAt: number;
}

export interface NetworkConfig {
  peerHost: string;
  peerPort: string;
  peerPath: string;
  peerSecure: boolean;
  turnUrls: string;
  turnUsername: string;
  turnCredential: string;
}

// DataChannel control messages between Host and Guest
export type ControlMessage =
  | {
      type: "profile";
      role: Role;
      profile: SpeakerProfile;
      sampleRate: number;
      diagnostics?: MicDiagnostics;
    }
  | {
      type: "ping";
      pingId: number;
      hostSentAt: number;
    }
  | {
      type: "pong";
      pingId: number;
      hostSentAt: number;
      guestReceivedAt: number;
      guestSentAt: number;
    }
  | {
      type: "start_recording";
      startAtEpochMs: number;
      estimatedRttMs: number;
      estimatedClockOffsetMs: number;
    }
  | {
      type: "recording_started";
      role: Role;
      actualStartEpochMs: number;
      contextSampleRate: number;
    }
  | {
      type: "stop_recording";
      stopAtEpochMs: number;
    }
  | {
      type: "file_meta";
      filename: string;
      totalBytes: number;
      totalChunks: number;
      sampleRate: number;
      totalSamples: number;
      clippedSamples: number;
      durationSec: number;
      actualStartEpochMs: number;
      profile: SpeakerProfile;
    }
  | {
      type: "file_ack";
      receivedBytes: number;
      status: "ok" | "error";
      message?: string;
    }
  | {
      type: "file_done";
    }
  | {
      type: "session_status";
      message: string;
    };

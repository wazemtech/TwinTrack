import type { MicDiagnostics, SpeakerProfile, TaskCode } from "./types";

const SPEAKER_UUID_KEY = "twintrack_speaker_uuid_v1";

/**
 * Generates or retrieves a persistent UUID for this speaker/browser profile.
 */
export function getOrCreateSpeakerId(): string {
  if (typeof window === "undefined") {
    return "pending-uuid";
  }
  try {
    const existing = window.localStorage.getItem(SPEAKER_UUID_KEY);
    if (existing && existing.length >= 16) return existing;
    const uuid =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `spk-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
    window.localStorage.setItem(SPEAKER_UUID_KEY, uuid);
    return uuid;
  } catch {
    return `spk-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  }
}

export function resetSpeakerId(): string {
  if (typeof window === "undefined") return "pending-uuid";
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `spk-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  try {
    window.localStorage.setItem(SPEAKER_UUID_KEY, uuid);
  } catch {
    // ignore storage errors
  }
  return uuid;
}

/**
 * Validates that every required speaker field is non-null / non-empty.
 */
export function validateSpeakerProfile(
  taskCode: TaskCode,
  profile: SpeakerProfile
): string[] {
  const errors: string[] = [];
  if (!profile.speakerId?.trim()) errors.push("Speaker ID (UUID) is missing.");
  if (!profile.language?.trim()) errors.push("Language is required.");
  if (!profile.gender?.trim()) errors.push("Gender is required.");
  if (!profile.ageGroup?.trim()) errors.push("Age group is required.");

  if (taskCode === "TS-102") {
    if (!profile.trackType?.trim()) errors.push("Track selection is required.");
    if (!profile.environment?.trim()) {
      errors.push("Environment is required.");
    }
  }
  return errors;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "").trim();
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Strictly generates the 9-column TS-102 metadata.csv with zero blank cells.
 * Columns:
 *   1. session_id
 *   2. speaker_id (persistent UUID)
 *   3. speaker_role
 *   4. language
 *   5. track_type
 *   6. environment
 *   7. gender
 *   8. age_group
 *   9. duration_sec
 */
export const TS102_CSV_HEADERS = [
  "session_id",
  "speaker_id",
  "speaker_role",
  "language",
  "track_type",
  "environment",
  "gender",
  "age_group",
  "duration_sec",
] as const;

export function buildTs102MetadataCsv(params: {
  sessionId: string;
  hostProfile: SpeakerProfile;
  guestProfile: SpeakerProfile;
  hostDurationSec: number;
  guestDurationSec: number;
}): { csv: string; missingFields: string[] } {
  const { sessionId, hostProfile, guestProfile, hostDurationSec, guestDurationSec } = params;
  const rows = [
    {
      session_id: sessionId,
      speaker_id: hostProfile.speakerId,
      speaker_role: "Speaker1_Host",
      language: hostProfile.language,
      track_type: hostProfile.trackType,
      environment: hostProfile.environment || "Quiet Room — Indoor",
      gender: hostProfile.gender,
      age_group: hostProfile.ageGroup,
      duration_sec: hostDurationSec.toFixed(2),
    },
    {
      session_id: sessionId,
      speaker_id: guestProfile.speakerId,
      speaker_role: "Speaker2_Guest",
      language: guestProfile.language,
      track_type: guestProfile.trackType,
      environment: guestProfile.environment || hostProfile.environment || "Quiet Room — Indoor",
      gender: guestProfile.gender,
      age_group: guestProfile.ageGroup,
      duration_sec: guestDurationSec.toFixed(2),
    },
  ];

  const missingFields: string[] = [];
  for (const row of rows) {
    for (const col of TS102_CSV_HEADERS) {
      if (!String(row[col] ?? "").trim()) {
        missingFields.push(`${row.speaker_role}.${col}`);
      }
    }
  }

  const lines = [
    TS102_CSV_HEADERS.join(","),
    ...rows.map((row) => TS102_CSV_HEADERS.map((col) => escapeCsvCell(row[col])).join(",")),
  ];

  return {
    csv: lines.join("\n") + "\n",
    missingFields,
  };
}

/**
 * Generates simple session JSON for TS-101 sessions (no client names).
 */
export function buildTs101SessionJson(params: {
  sessionId: string;
  sampleRate: number;
  bitDepth: number;
  hostProfile: SpeakerProfile;
  guestProfile: SpeakerProfile;
  hostDurationSec: number;
  guestDurationSec: number;
  stereoDurationSec: number;
  offsetMs: number;
  estimatedRttMs: number;
  hostDiagnostics?: MicDiagnostics | null;
  guestDiagnostics?: MicDiagnostics | null;
}): string {
  const payload = {
    project_code: "TS-101",
    session_id: params.sessionId,
    recorded_at_iso: new Date().toISOString(),
    format: {
      container: "WAV",
      codec: "Linear PCM (uncompressed)",
      sample_rate_hz: params.sampleRate,
      bit_depth: params.bitDepth,
      channels_mono: 1,
      channels_stereo_ref: 2,
    },
    sync: {
      estimated_rtt_ms: Number(params.estimatedRttMs.toFixed(2)),
      guest_start_offset_ms: Number(params.offsetMs.toFixed(2)),
    },
    duration_sec: {
      host_mono: Number(params.hostDurationSec.toFixed(2)),
      guest_mono: Number(params.guestDurationSec.toFixed(2)),
      stereo_ref: Number(params.stereoDurationSec.toFixed(2)),
    },
    speakers: [
      {
        role: "SpeakerA_Host",
        channel_in_stereo: "Left",
        speaker_id: params.hostProfile.speakerId,
        language: params.hostProfile.language,
        gender: params.hostProfile.gender,
        age_group: params.hostProfile.ageGroup,
        capture_diagnostics: params.hostDiagnostics
          ? {
              context_sample_rate: params.hostDiagnostics.contextSampleRate,
              echo_cancellation: params.hostDiagnostics.echoCancellation,
              noise_suppression: params.hostDiagnostics.noiseSuppression,
              auto_gain_control: params.hostDiagnostics.autoGainControl,
            }
          : null,
      },
      {
        role: "SpeakerB_Guest",
        channel_in_stereo: "Right",
        speaker_id: params.guestProfile.speakerId,
        language: params.guestProfile.language,
        gender: params.guestProfile.gender,
        age_group: params.guestProfile.ageGroup,
        capture_diagnostics: params.guestDiagnostics
          ? {
              context_sample_rate: params.guestDiagnostics.contextSampleRate,
              echo_cancellation: params.guestDiagnostics.echoCancellation,
              noise_suppression: params.guestDiagnostics.noiseSuppression,
              auto_gain_control: params.guestDiagnostics.autoGainControl,
            }
          : null,
      },
    ],
  };

  return JSON.stringify(payload, null, 2);
}

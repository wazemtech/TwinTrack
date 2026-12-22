import type { ProjectConfig, TaskCode } from "./types";

export const INDIC_LANGUAGES = [
  "Hindi",
  "Bengali",
  "Telugu",
  "Marathi",
  "Tamil",
  "Urdu",
  "Gujarati",
  "Kannada",
  "Odia",
  "Malayalam",
  "Punjabi",
];

export const TS101_CONFIG: ProjectConfig = {
  code: "TS-101",
  label: "Task 1 — TS-101",
  shortSubtitle: "48 kHz · 16-bit PCM WAV · Quiet Room Hindi",
  targetSampleRate: 48000,
  bitDepth: 16,
  minDurationSec: 300,
  maxDurationSec: 600,
  hasTrackPicker: false,
  defaultLanguage: "Hindi",
  languages: ["Hindi"],
  guidelineSummary: [
    "Natural, unscripted Hindi conversation between 2 native speakers for 5 to 10 minutes continuous. No scripts or reading aloud.",
    "Environment: Quiet, closed room — turn off fans, TV, music, and avoid background voices.",
    "Headsets required: Both speakers must wear wired earphones (do not use Bluetooth earbuds) so only your own voice enters your mic.",
    "Format: Untouched 48 kHz, 16-bit uncompressed PCM WAV, recorded live in Google Chrome (no phone call recording, no MP3/M4A, no editing or noise removal).",
    "Privacy: Do not speak full names, phone numbers, addresses, OTPs, bank details, or offensive language.",
    "Submission: After stopping, wait for all files to generate and download them without compressing or renaming away the session ID.",
  ],
  filenames: {
    hostMono: (id) => `TS-101_${id}_SpeakerA_mono.wav`,
    guestMono: (id) => `TS-101_${id}_SpeakerB_mono.wav`,
    stereoRef: (id) => `TS-101_${id}_stereo_LR.wav`,
    metadataFile: (id) => `TS-101_${id}_session.json`,
  },
  prompts: {
    default: [
      "What is the best street food or homemade meal you had recently, and what makes it special?",
      "Talk about a memorable train, bus, or road journey you took with friends or family.",
      "How has daily life or shopping in your city changed over the last 5 years?",
      "Share a funny misunderstanding or unexpected situation from school, college, or work.",
      "If you had a completely free weekend with no budget limit, how would you spend it?",
      "Compare watching cricket or movies at home versus going out with a group.",
    ],
  },
};

export const TS102_CONFIG: ProjectConfig = {
  code: "TS-102",
  label: "Task 2 — TS-102",
  shortSubtitle: "16 kHz Native · 16-bit PCM WAV · Multi-Track Indic",
  targetSampleRate: 16000,
  bitDepth: 16,
  minDurationSec: 300,
  maxDurationSec: 600,
  hasTrackPicker: true,
  defaultLanguage: "Hindi",
  languages: INDIC_LANGUAGES,
  guidelineSummary: [
    "Spontaneous, unscripted 2-speaker native conversation for 5 to 10 minutes continuous in the assigned Indian language (11 target languages). No read-aloud or scripted lines.",
    "Audio rules: 16,000 Hz, 16-bit Linear PCM WAV, native capture only (no lossy codecs, no resampling/upsampling, no editing). Use Google Chrome and wired earphones (no Bluetooth earbuds). No clap required.",
    "Deliverables: Download all 3 WAV files (Speaker 1 mono, Speaker 2 mono, Stereo reference L=S1, R=S2) plus the auto-generated metadata.csv (complete, zero blank fields).",
    "Privacy: Do not share real phone numbers, OTPs, addresses, or bank/personal identifiers during the call.",
  ],
  trackRules: [
    {
      id: "Track A",
      title: "Track A — Live Ambient Noise",
      badge: "SNR < 20 dB",
      description:
        "Record in a real noisy location (street/traffic, market, home/TV/kitchen, vehicle, office/café, or outdoor wind). Synthetic or added background noise is strictly prohibited.",
      environments: [
        "Street / Traffic",
        "Market",
        "Home / TV / Kitchen",
        "Vehicle",
        "Office / Cafe",
        "Outdoor Wind",
      ],
    },
    {
      id: "Track B1",
      title: "Track B1 — Elicited Emotion",
      badge: "Quiet · SNR ≥ 15 dB",
      description:
        "Indoor quiet/mild ambient space. Improvised role-play only (no scripted line-reading), covering: Happy, Sad, Angry, Frustrated, Anxious/Fearful, Surprised, Confused.",
      environments: [
        "Quiet Room — Indoor",
        "Mild Ambient — Indoor",
      ],
    },
    {
      id: "Track B2",
      title: "Track B2 — Authentic Stuttering",
      badge: "Quiet · SNR ≥ 15 dB",
      description:
        "Indoor quiet/mild ambient space. Pair one genuine person who stutters with one fluent partner. Simulated or imitated stuttering triggers immediate rejection.",
      environments: [
        "Quiet Room — Indoor",
        "Mild Ambient — Indoor",
      ],
    },
  ],
  filenames: {
    hostMono: (id) => `TS-102_${id}_Speaker1_mono.wav`,
    guestMono: (id) => `TS-102_${id}_Speaker2_mono.wav`,
    stereoRef: (id) => `TS-102_${id}_stereo_ref.wav`,
    metadataFile: (id) => `TS-102_${id}_metadata.csv`,
  },
  prompts: {
    "Track A": [
      "Describe what is happening around you right now and where you are heading today.",
      "Plan a quick weekend market run or grocery list together in real time.",
      "Talk about traffic, public transport, or weather conditions in your neighborhood.",
      "Discuss a festival preparation or family gathering happening soon.",
    ],
    "Track B1": [
      "Happy / Surprised: Tell your partner unexpected great news you just received and plan a celebration.",
      "Frustrated / Angry: Role-play calling a friend after a delivery or ticket booking went completely wrong.",
      "Anxious / Confused: You arrived at the wrong station/office right before an important appointment.",
      "Sad / Empathetic: Talk through cancelling a trip you both looked forward to for months.",
    ],
    "Track B2": [
      "Talk naturally about your favorite hobby, sport, or music without rushing each other.",
      "Describe a movie, show, or book you enjoyed recently and explain why.",
      "Share a memory from childhood or a favorite place to visit with family.",
      "Discuss morning routines and small habits that help you feel relaxed.",
    ],
  },
};

export const EMOTION_LABELS = [
  "Happy",
  "Sad",
  "Angry",
  "Frustrated",
  "Anxious/Fearful",
  "Surprised",
  "Confused",
];

export const PROJECTS: Record<TaskCode, ProjectConfig> = {
  "TS-101": TS101_CONFIG,
  "TS-102": TS102_CONFIG,
};

export function parseTaskCode(raw: string | null | undefined): TaskCode {
  if (!raw) return "TS-101";
  const upper = raw.toUpperCase();
  if (upper === "TS-102") return "TS-102";
  return "TS-101";
}

export function generateSessionId(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `S-${num}`;
}

export function formatDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

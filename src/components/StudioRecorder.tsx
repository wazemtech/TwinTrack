"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type Peer from "peerjs";
import type { DataConnection, MediaConnection } from "peerjs";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Circle,
  Copy,
  Link2,
  Loader2,
  LogOut,
  MessageSquareText,
  RefreshCw,
  Square,
  Wifi,
} from "lucide-react";

import type {
  AppPhase,
  ControlMessage,
  DeliverableFile,
  MicDiagnostics,
  NetworkConfig,
  RecoverySessionInfo,
  Role,
  SpeakerProfile,
  TaskCode,
  TransferState,
  WavQcReport,
} from "@/lib/types";
import {
  formatBytes,
  formatDuration,
  generateSessionId,
  parseTaskCode,
  PROJECTS,
} from "@/lib/projects";
import {
  acquireWakeLock,
  detectHardwareSampleRate,
  listAudioInputs,
  openRawMicStream,
  PcmRecorderEngine,
  releaseWakeLock,
} from "@/lib/audio-engine";
import {
  buildMonoQcReport,
  concatInt16Chunks,
  encodeMonoWav,
  encodeStereoAlignedWav,
  parseMonoWavBuffer,
} from "@/lib/wav-encoder";
import {
  buildTs101SessionJson,
  buildTs102MetadataCsv,
  getOrCreateSpeakerId,
  resetSpeakerId,
  validateSpeakerProfile,
} from "@/lib/metadata";
import {
  deleteRecoverySession,
  listRecoverySessions,
  loadSessionChunks,
} from "@/lib/idb-store";
import {
  buildGuestPeerId,
  buildHostPeerId,
  buildIceServers,
  DEFAULT_NETWORK_CONFIG,
  loadNetworkConfig,
  normalizeSessionCode,
  saveNetworkConfig,
  sendBlobChunksOverPeer,
} from "@/lib/webrtc-protocol";

import { HeaderBar } from "./HeaderBar";
import { SideRail } from "./SideRail";
import { ReadinessOverview } from "./ReadinessOverview";
import { GuidelinesPanel } from "./GuidelinesPanel";
import { SpeakerForm } from "./SpeakerForm";
import { AudioDiagnostics } from "./AudioDiagnostics";
import { LiveMeter } from "./LiveMeter";
import { DownloadsPanel } from "./DownloadsPanel";
import { RecoveryBanner } from "./RecoveryBanner";

interface PendingTransferMeta {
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

export function StudioRecorder() {
  const searchParams = useSearchParams();
  const initialTask = parseTaskCode(searchParams.get("task"));
  const initialInviteSession = searchParams.get("session")
    ? normalizeSessionCode(searchParams.get("session") || "")
    : "";

  // Network Settings
  const [networkConfig, setNetworkConfig] = useState<NetworkConfig>(
    DEFAULT_NETWORK_CONFIG
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Project & Phase State
  const [taskCode, setTaskCode] = useState<TaskCode>(initialTask);
  const [phase, setPhase] = useState<AppPhase>("setup");
  const [role, setRole] = useState<Role>(initialInviteSession ? "guest" : "host");
  const [sessionId, setSessionId] = useState<string>(
    initialInviteSession || "S-4829"
  );
  const [joinInput, setJoinInput] = useState<string>(initialInviteSession);
  const [guidelinesAccepted, setGuidelinesAccepted] = useState(false);

  // Speaker profile (local & remote)
  const project = PROJECTS[taskCode];
  const [profile, setProfile] = useState<SpeakerProfile>(() => ({
    speakerId: "initializing...",
    displayLabel: "",
    language: PROJECTS[initialTask].defaultLanguage,
    gender: "Male",
    ageGroup: "25-34",
    trackType: "Track A",
    environment: "Street / Traffic",
    emotionFocus: "Happy",
  }));
  const [remoteProfile, setRemoteProfile] = useState<SpeakerProfile | null>(null);
  const [remoteDiagnostics, setRemoteDiagnostics] =
    useState<MicDiagnostics | null>(null);

  // Microphone & Meter State
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [diagnostics, setDiagnostics] = useState<MicDiagnostics | null>(null);
  const [micReady, setMicReady] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [meterRms, setMeterRms] = useState(0);
  const [meterPeak, setMeterPeak] = useState(0);
  const [meterClipped, setMeterClipped] = useState(false);
  const [meterWave, setMeterWave] = useState<Float32Array>(
    () => new Float32Array(32)
  );
  const [totalClippedSamples, setTotalClippedSamples] = useState(0);
  const [remoteMuted, setRemoteMuted] = useState(false);

  // Connection & Session Status
  const [connStatus, setConnStatus] = useState<string>("");
  const [connError, setConnError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [peerConnected, setPeerConnected] = useState(false);
  const [audioCallConnected, setAudioCallConnected] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Recording Timer & Prompts
  const [elapsedSec, setElapsedSec] = useState(0);
  const [promptIndex, setPromptIndex] = useState(0);
  const [estimatedRttMs, setEstimatedRttMs] = useState(0);
  const [syncOffsetMs, setSyncOffsetMs] = useState(0);

  // Transfer & Deliverables
  const [transferState, setTransferState] = useState<TransferState>("idle");
  const [transferProgress, setTransferProgress] = useState(0);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [deliverables, setDeliverables] = useState<DeliverableFile[]>([]);
  const [guestBackupFile, setGuestBackupFile] = useState<DeliverableFile | null>(
    null
  );

  // Crash Recovery (IndexedDB)
  const [recoverySessions, setRecoverySessions] = useState<RecoverySessionInfo[]>(
    []
  );
  const [recoverBusyKey, setRecoverBusyKey] = useState<string | null>(null);

  // Refs for mutable WebRTC / Audio state
  const engineRef = useRef<PcmRecorderEngine | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const peerRef = useRef<Peer | null>(null);
  const dataConnRef = useRef<DataConnection | null>(null);
  const mediaConnRef = useRef<MediaConnection | null>(null);
  const wakeLockRef = useRef<{
    released: boolean;
    release: () => Promise<void>;
  } | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const recordStartedAtRef = useRef<number>(0);

  // Sync / Ping refs
  const pingWaitersRef = useRef<
    Map<
      number,
      (res: { rttMs: number; clockOffsetMs: number }) => void
    >
  >(new Map());
  const estimatedClockOffsetRef = useRef<number>(0);
  const estimatedRttRef = useRef<number>(0);
  const hostActualStartMsRef = useRef<number>(0);
  const guestActualStartMsRef = useRef<number>(0);

  // Latest values inside callbacks
  const phaseRef = useRef<AppPhase>(phase);
  const roleRef = useRef<Role>(role);
  const taskCodeRef = useRef<TaskCode>(taskCode);
  const sessionIdRef = useRef<string>(sessionId);
  const profileRef = useRef<SpeakerProfile>(profile);
  const remoteProfileRef = useRef<SpeakerProfile | null>(remoteProfile);
  const diagnosticsRef = useRef<MicDiagnostics | null>(diagnostics);
  const remoteDiagnosticsRef = useRef<MicDiagnostics | null>(remoteDiagnostics);

  // Local capture / transfer buffers
  const hostCaptureRef = useRef<{
    pcm: Int16Array;
    sampleRate: number;
    durationSec: number;
    actualStartEpochMs: number;
  } | null>(null);
  const guestBlobRef = useRef<{
    blob: Blob;
    filename: string;
    sampleRate: number;
    totalSamples: number;
    clippedSamples: number;
    durationSec: number;
    actualStartEpochMs: number;
  } | null>(null);
  const incomingMetaRef = useRef<PendingTransferMeta | null>(null);
  const incomingChunksRef = useRef<ArrayBuffer[]>([]);
  const incomingBytesRef = useRef<number>(0);
  const activeSessionKeyRef = useRef<string | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    roleRef.current = role;
  }, [role]);
  useEffect(() => {
    taskCodeRef.current = taskCode;
  }, [taskCode]);
  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);
  useEffect(() => {
    remoteProfileRef.current = remoteProfile;
  }, [remoteProfile]);
  useEffect(() => {
    diagnosticsRef.current = diagnostics;
  }, [diagnostics]);
  useEffect(() => {
    remoteDiagnosticsRef.current = remoteDiagnostics;
  }, [remoteDiagnostics]);

  // Client initialization (UUID, Network Config, fresh Session ID, Recovery list)
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const id = getOrCreateSpeakerId();
      setProfile((prev) => ({ ...prev, speakerId: id }));
      if (!initialInviteSession) {
        setSessionId(generateSessionId());
      }
      setNetworkConfig(loadNetworkConfig());
    });

    listRecoverySessions().then((rows) => {
      if (active) setRecoverySessions(rows);
    });
    listAudioInputs().then((list) => {
      if (active) setDevices(list);
    });

    return () => {
      active = false;
    };
  }, [initialInviteSession]);

  // Re-acquire WakeLock if tab becomes visible again during recording
  useEffect(() => {
    const onVisChange = async () => {
      if (
        document.visibilityState === "visible" &&
        phaseRef.current === "recording"
      ) {
        wakeLockRef.current = await acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => document.removeEventListener("visibilitychange", onVisChange);
  }, []);

  // Mute toggle on remote call audio
  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = remoteMuted;
    }
  }, [remoteMuted]);

  const handleSaveNetworkConfig = (cfg: NetworkConfig) => {
    setNetworkConfig(cfg);
    saveNetworkConfig(cfg);
  };

  const handleTaskChange = (nextCode: TaskCode) => {
    if (phase !== "setup") return;
    setTaskCode(nextCode);
    const nextProject = PROJECTS[nextCode];
    setGuidelinesAccepted(false);
    setPromptIndex(0);
    setProfile((prev) => ({
      ...prev,
      language: nextProject.languages.includes(prev.language)
        ? prev.language
        : nextProject.defaultLanguage,
      trackType: "Track A",
      environment:
        nextProject.trackRules?.[0]?.environments[0] || "Quiet Room — Indoor",
    }));

    // Update URL query cleanly without page reload
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("task", nextCode);
      window.history.replaceState({}, "", url.toString());
    }

    // Re-init mic engine with new target sample rate if already open
    if (micStreamRef.current) {
      enableMicrophone(selectedDeviceId, nextCode);
    }
  };

  const validationErrors = useMemo(
    () => validateSpeakerProfile(taskCode, profile),
    [taskCode, profile]
  );

  const enableMicrophone = useCallback(
    async (overrideDeviceId?: string, overrideTaskCode?: TaskCode) => {
      const targetCode = overrideTaskCode || taskCodeRef.current;
      const targetHz = PROJECTS[targetCode].targetSampleRate;
      setMicError(null);
      try {
        // Stop old stream tracks first
        if (micStreamRef.current) {
          micStreamRef.current.getTracks().forEach((t) => t.stop());
          micStreamRef.current = null;
        }
        const hwRate = await detectHardwareSampleRate();
        const stream = await openRawMicStream(
          targetHz,
          overrideDeviceId || undefined
        );
        micStreamRef.current = stream;

        if (!engineRef.current) {
          engineRef.current = new PcmRecorderEngine();
        }
        const diag = await engineRef.current.init({
          stream,
          targetSampleRate: targetHz,
          hardwareSampleRate: hwRate,
          onMeter: (snap) => {
            setMeterRms(snap.rms);
            setMeterPeak(snap.peak);
            setMeterClipped(snap.clipped);
            setMeterWave(snap.wave);
          },
          onStats: (_samples, clipped) => {
            setTotalClippedSamples(clipped);
          },
        });

        setDiagnostics(diag);
        setMicReady(true);
        const inputs = await listAudioInputs();
        setDevices(inputs);
        if (!overrideDeviceId && diag.deviceId) {
          setSelectedDeviceId(diag.deviceId);
        }
        return true;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Could not access microphone. Allow mic permission in Chrome and retry.";
        setMicError(message);
        setMicReady(false);
        return false;
      }
    },
    []
  );

  const stopTimer = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    stopTimer();
    recordStartedAtRef.current = Date.now();
    setElapsedSec(0);
    timerIntervalRef.current = window.setInterval(() => {
      setElapsedSec((Date.now() - recordStartedAtRef.current) / 1000);
    }, 200);
  }, [stopTimer]);

  // Helper: assemble all 3 WAVs + metadata on Host side once Guest track arrives
  const finalizeHostPackage = useCallback(
    async (guestWavBuffer: ArrayBuffer, meta: PendingTransferMeta) => {
      const hostCapture = hostCaptureRef.current;
      if (!hostCapture) {
        setTransferState("failed");
        setTransferError("Host recording buffer is missing.");
        return;
      }

      setTransferState("receiving");
      setConnStatus("Verifying WAV headers & building stereo reference…");

      try {
        const parsedGuest = parseMonoWavBuffer(guestWavBuffer);
        const currentTask = taskCodeRef.current;
        const proj = PROJECTS[currentTask];
        const sid = sessionIdRef.current;

        const hostMonoFilename = proj.filenames.hostMono(sid);
        const guestMonoFilename = proj.filenames.guestMono(sid);
        const stereoFilename = proj.filenames.stereoRef(sid);
        const metadataFilename = proj.filenames.metadataFile(sid);

        const hostMonoBlob = encodeMonoWav(
          hostCapture.pcm,
          hostCapture.sampleRate
        );
        const guestMonoBlob = encodeMonoWav(
          parsedGuest.pcm,
          parsedGuest.sampleRate
        );

        // Compute alignment offset (Guest actual start adjusted to Host clock)
        const guestStartOnHostClock =
          meta.actualStartEpochMs - estimatedClockOffsetRef.current;
        const computedOffsetMs =
          guestStartOnHostClock - hostCapture.actualStartEpochMs;
        setSyncOffsetMs(computedOffsetMs);

        const stereoResult = encodeStereoAlignedWav(
          hostCapture.pcm,
          parsedGuest.pcm,
          hostCapture.sampleRate,
          computedOffsetMs
        );
        const stereoDurationSec =
          hostCapture.sampleRate > 0
            ? stereoResult.totalFrames / hostCapture.sampleRate
            : 0;

        const hostQc = buildMonoQcReport(
          hostCapture.pcm,
          hostCapture.sampleRate,
          hostMonoFilename,
          currentTask === "TS-102" ? "Speaker 1 (Host)" : "Speaker A (Host)",
          proj.targetSampleRate,
          proj.minDurationSec
        );
        const guestQc = buildMonoQcReport(
          parsedGuest.pcm,
          parsedGuest.sampleRate,
          guestMonoFilename,
          currentTask === "TS-102" ? "Speaker 2 (Guest)" : "Speaker B (Guest)",
          proj.targetSampleRate,
          proj.minDurationSec
        );
        const stereoWarnings: string[] = [];
        if (hostCapture.sampleRate !== parsedGuest.sampleRate) {
          stereoWarnings.push(
            `Host (${hostCapture.sampleRate} Hz) and Guest (${parsedGuest.sampleRate} Hz) sample rates differ.`
          );
        }
        if (stereoResult.clippedSamples > 0) {
          stereoWarnings.push(
            `${stereoResult.clippedSamples} clipped sample(s) detected in stereo mix.`
          );
        }
        if (stereoDurationSec < proj.minDurationSec) {
          stereoWarnings.push(
            `Duration (${stereoDurationSec.toFixed(1)}s) is under target minimum (${proj.minDurationSec}s).`
          );
        }

        const stereoQc: WavQcReport = {
          label: "Stereo Reference (L=Host, R=Guest)",
          filename: stereoFilename,
          sampleRate: hostCapture.sampleRate,
          bitsPerSample: 16,
          channels: 2,
          audioFormat: "Linear PCM (1)",
          durationSec: stereoDurationSec,
          fileSizeBytes: stereoResult.blob.size,
          totalFrames: stereoResult.totalFrames,
          peakDbfs: stereoResult.peakDbfs,
          rmsDbfs: stereoResult.rmsDbfs,
          clippedSamples: stereoResult.clippedSamples,
          warnings: stereoWarnings,
        };

        // Metadata deliverable
        let metaBlob: Blob;
        let metaLabel: string;
        if (currentTask === "TS-102") {
          const { csv, missingFields } = buildTs102MetadataCsv({
            sessionId: sid,
            hostProfile: profileRef.current,
            guestProfile: meta.profile,
            hostDurationSec: hostCapture.durationSec,
            guestDurationSec: meta.durationSec,
          });
          if (missingFields.length > 0) {
            console.warn("TS-102 metadata missing fields:", missingFields);
          }
          metaBlob = new Blob([csv], { type: "text/csv;charset=utf-8" });
          metaLabel = "Metadata CSV (9-column)";
        } else {
          const jsonStr = buildTs101SessionJson({
            sessionId: sid,
            sampleRate: hostCapture.sampleRate,
            bitDepth: 16,
            hostProfile: profileRef.current,
            guestProfile: meta.profile,
            hostDurationSec: hostCapture.durationSec,
            guestDurationSec: meta.durationSec,
            stereoDurationSec,
            offsetMs: computedOffsetMs,
            estimatedRttMs: estimatedRttRef.current,
            hostDiagnostics: diagnosticsRef.current,
            guestDiagnostics: remoteDiagnosticsRef.current,
          });
          metaBlob = new Blob([jsonStr], {
            type: "application/json;charset=utf-8",
          });
          metaLabel = "Session Metadata JSON";
        }

        const files: DeliverableFile[] = [
          {
            key: "host",
            label:
              currentTask === "TS-102"
                ? "Speaker 1 Mono (Host)"
                : "Speaker A Mono (Host)",
            filename: hostMonoFilename,
            blob: hostMonoBlob,
            url: URL.createObjectURL(hostMonoBlob),
            sizeBytes: hostMonoBlob.size,
            qc: hostQc,
          },
          {
            key: "guest",
            label:
              currentTask === "TS-102"
                ? "Speaker 2 Mono (Guest)"
                : "Speaker B Mono (Guest)",
            filename: guestMonoFilename,
            blob: guestMonoBlob,
            url: URL.createObjectURL(guestMonoBlob),
            sizeBytes: guestMonoBlob.size,
            qc: guestQc,
          },
          {
            key: "stereo",
            label: "Stereo Reference (L=Host, R=Guest)",
            filename: stereoFilename,
            blob: stereoResult.blob,
            url: URL.createObjectURL(stereoResult.blob),
            sizeBytes: stereoResult.blob.size,
            qc: stereoQc,
          },
          {
            key: "metadata",
            label: metaLabel,
            filename: metadataFilename,
            blob: metaBlob,
            url: URL.createObjectURL(metaBlob),
            sizeBytes: metaBlob.size,
          },
        ];

        setDeliverables(files);
        setTransferState("completed");
        setTransferProgress(100);
        setPhase("done");
        setConnStatus("All 3 WAV files + metadata ready for download.");

        // Clear crash-recovery session on successful completion
        if (activeSessionKeyRef.current) {
          await deleteRecoverySession(activeSessionKeyRef.current);
          const remaining = await listRecoverySessions();
          setRecoverySessions(remaining);
        }

        // Notify Guest delivery succeeded
        const conn = dataConnRef.current;
        if (conn?.open) {
          conn.send({
            type: "file_ack",
            receivedBytes: guestWavBuffer.byteLength,
            status: "ok",
          } satisfies ControlMessage);
          conn.send({ type: "file_done" } satisfies ControlMessage);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to build final WAV package.";
        setTransferState("failed");
        setTransferError(msg);
        dataConnRef.current?.send({
          type: "file_ack",
          receivedBytes: incomingBytesRef.current,
          status: "error",
          message: msg,
        } satisfies ControlMessage);
      }
    },
    []
  );

  // Guest helper: streams Guest mono WAV automatically to Host over DataChannel
  const streamGuestWavToHost = useCallback(async () => {
    const conn = dataConnRef.current;
    const payload = guestBlobRef.current;
    if (!conn?.open || !payload) {
      setTransferState("failed");
      setTransferError(
        "Peer connection is closed. Use the emergency backup button below to save your WAV."
      );
      return;
    }

    setTransferState("sending");
    setTransferProgress(0);
    setTransferError(null);
    setConnStatus("Sending your track to Host — please keep this tab open…");

    try {
      conn.send({
        type: "file_meta",
        filename: payload.filename,
        totalBytes: payload.blob.size,
        totalChunks: Math.ceil(payload.blob.size / (16 * 1024)),
        sampleRate: payload.sampleRate,
        totalSamples: payload.totalSamples,
        clippedSamples: payload.clippedSamples,
        durationSec: payload.durationSec,
        actualStartEpochMs: payload.actualStartEpochMs,
        profile: profileRef.current,
      } satisfies ControlMessage);

      await sendBlobChunksOverPeer({
        conn,
        blob: payload.blob,
        onProgress: (sent, total) => {
          setTransferProgress((sent / total) * 100);
        },
      });

      setConnStatus("Track sent — waiting for Host confirmation…");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed sending track to Host.";
      setTransferState("failed");
      setTransferError(msg);
    }
  }, []);

  // Local start helper (called on scheduled synchronized timestamp)
  const beginLocalRecording = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;

    setTotalClippedSamples(0);
    const key = `${taskCodeRef.current}_${sessionIdRef.current}_${roleRef.current}_${Date.now()}`;
    activeSessionKeyRef.current = key;

    wakeLockRef.current = await acquireWakeLock();
    const actualStart = await engine.startCapture({
      sessionKey: key,
      taskCode: taskCodeRef.current,
      sessionId: sessionIdRef.current,
      role: roleRef.current,
    });

    if (roleRef.current === "host") {
      hostActualStartMsRef.current = actualStart;
    } else {
      guestActualStartMsRef.current = actualStart;
    }

    setPhase("recording");
    startTimer();

    if (dataConnRef.current?.open) {
      dataConnRef.current.send({
        type: "recording_started",
        role: roleRef.current,
        actualStartEpochMs: actualStart,
        contextSampleRate: engine.getSampleRate(),
      } satisfies ControlMessage);
    }
  }, [startTimer]);

  // Local stop helper
  const finishLocalRecording = useCallback(async () => {
    stopTimer();
    const engine = engineRef.current;
    setPhase("processing");
    setConnStatus("Flushing raw PCM buffer…");

    await releaseWakeLock(wakeLockRef.current);
    wakeLockRef.current = null;

    if (!engine) return;
    const result = await engine.stopCapture();
    const mergedPcm = concatInt16Chunks(result.chunks);
    const durationSec =
      result.sampleRate > 0 ? mergedPcm.length / result.sampleRate : 0;

    if (roleRef.current === "host") {
      hostCaptureRef.current = {
        pcm: mergedPcm,
        sampleRate: result.sampleRate,
        durationSec,
        actualStartEpochMs:
          hostActualStartMsRef.current || result.actualStartEpochMs,
      };
      setTransferState("receiving");
      setTransferProgress(0);
      setConnStatus("Waiting for Guest to automatically transfer their WAV…");
    } else {
      const proj = PROJECTS[taskCodeRef.current];
      const fname = proj.filenames.guestMono(sessionIdRef.current);
      const blob = encodeMonoWav(mergedPcm, result.sampleRate);
      const backup: DeliverableFile = {
        key: "guest",
        label: "Emergency Backup WAV",
        filename: fname,
        blob,
        url: URL.createObjectURL(blob),
        sizeBytes: blob.size,
      };
      setGuestBackupFile(backup);
      guestBlobRef.current = {
        blob,
        filename: fname,
        sampleRate: result.sampleRate,
        totalSamples: mergedPcm.length,
        clippedSamples: result.clippedSamples,
        durationSec,
        actualStartEpochMs:
          guestActualStartMsRef.current || result.actualStartEpochMs,
      };
      setPhase("done");
      await streamGuestWavToHost();
    }
  }, [stopTimer, streamGuestWavToHost]);

  // Handle incoming WebRTC DataChannel payload (both JSON control messages & binary WAV chunks)
  const handleDataMessage = useCallback(
    (raw: unknown) => {
      // Binary PCM WAV chunk from Guest -> Host
      if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
        const buffer =
          raw instanceof ArrayBuffer
            ? raw
            : raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
        const meta = incomingMetaRef.current;
        if (!meta) return;

        incomingChunksRef.current.push(buffer as ArrayBuffer);
        incomingBytesRef.current += buffer.byteLength;
        setTransferProgress(
          Math.min(100, (incomingBytesRef.current / meta.totalBytes) * 100)
        );

        if (incomingBytesRef.current >= meta.totalBytes) {
          const full = new Uint8Array(incomingBytesRef.current);
          let pos = 0;
          for (const chunk of incomingChunksRef.current) {
            full.set(new Uint8Array(chunk), pos);
            pos += chunk.byteLength;
          }
          incomingChunksRef.current = [];
          finalizeHostPackage(full.buffer, meta);
        }
        return;
      }

      const msg = raw as ControlMessage;
      if (!msg || typeof msg !== "object" || !("type" in msg)) return;

      switch (msg.type) {
        case "profile": {
          setRemoteProfile(msg.profile);
          if (msg.diagnostics) setRemoteDiagnostics(msg.diagnostics);
          break;
        }
        case "ping": {
          const now = Date.now();
          dataConnRef.current?.send({
            type: "pong",
            pingId: msg.pingId,
            hostSentAt: msg.hostSentAt,
            guestReceivedAt: now,
            guestSentAt: Date.now(),
          } satisfies ControlMessage);
          break;
        }
        case "pong": {
          const hostReceivedAt = Date.now();
          const rttMs = Math.max(
            0,
            hostReceivedAt - msg.hostSentAt - (msg.guestSentAt - msg.guestReceivedAt)
          );
          const guestMid = (msg.guestReceivedAt + msg.guestSentAt) / 2;
          const hostMid = (msg.hostSentAt + hostReceivedAt) / 2;
          const clockOffsetMs = guestMid - hostMid;
          const resolver = pingWaitersRef.current.get(msg.pingId);
          if (resolver) {
            pingWaitersRef.current.delete(msg.pingId);
            resolver({ rttMs, clockOffsetMs });
          }
          break;
        }
        case "start_recording": {
          if (roleRef.current === "guest") {
            estimatedClockOffsetRef.current = msg.estimatedClockOffsetMs;
            estimatedRttRef.current = msg.estimatedRttMs;
            setEstimatedRttMs(msg.estimatedRttMs);
            const targetHostNow = Date.now() - msg.estimatedClockOffsetMs;
            const delay = Math.max(0, msg.startAtEpochMs - targetHostNow);
            window.setTimeout(() => {
              beginLocalRecording();
            }, delay);
          }
          break;
        }
        case "recording_started": {
          if (msg.role === "guest") {
            guestActualStartMsRef.current = msg.actualStartEpochMs;
          }
          break;
        }
        case "stop_recording": {
          if (roleRef.current === "guest" && phaseRef.current === "recording") {
            finishLocalRecording();
          }
          break;
        }
        case "file_meta": {
          incomingMetaRef.current = msg;
          incomingChunksRef.current = [];
          incomingBytesRef.current = 0;
          setTransferState("receiving");
          setTransferProgress(0);
          setConnStatus(
            `Receiving Guest WAV (${formatBytes(msg.totalBytes)})…`
          );
          break;
        }
        case "file_ack": {
          if (roleRef.current === "guest") {
            if (msg.status === "ok") {
              setTransferState("completed");
              setTransferProgress(100);
              setConnStatus("Delivered to Host ✓");
              if (activeSessionKeyRef.current) {
                deleteRecoverySession(activeSessionKeyRef.current).then(() =>
                  listRecoverySessions().then(setRecoverySessions)
                );
              }
            } else {
              setTransferState("failed");
              setTransferError(
                msg.message || "Host reported an error verifying your file."
              );
            }
          }
          break;
        }
        case "file_done": {
          if (roleRef.current === "guest") {
            setTransferState("completed");
            setTransferProgress(100);
          }
          break;
        }
        default:
          break;
      }
    },
    [beginLocalRecording, finalizeHostPackage, finishLocalRecording]
  );

  // Tear down PeerJS connection cleanly
  const cleanupConnections = useCallback(() => {
    stopTimer();
    try {
      dataConnRef.current?.close();
    } catch {
      // ignore
    }
    try {
      mediaConnRef.current?.close();
    } catch {
      // ignore
    }
    try {
      peerRef.current?.destroy();
    } catch {
      // ignore
    }
    dataConnRef.current = null;
    mediaConnRef.current = null;
    peerRef.current = null;
    setPeerConnected(false);
    setAudioCallConnected(false);
    setRemoteProfile(null);
    setRemoteDiagnostics(null);
  }, [stopTimer]);

  const attachRemoteStream = useCallback((stream: MediaStream) => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.play().catch(() => {
        // Autoplay may wait for gesture; controls already triggered by click
      });
    }
    setAudioCallConnected(true);
  }, []);

  const wireDataConnection = useCallback(
    (conn: DataConnection) => {
      dataConnRef.current = conn;
      conn.on("open", () => {
        setPeerConnected(true);
        setConnStatus("Peer DataChannel connected.");
        conn.send({
          type: "profile",
          role: roleRef.current,
          profile: profileRef.current,
          sampleRate:
            engineRef.current?.getSampleRate() ||
            PROJECTS[taskCodeRef.current].targetSampleRate,
          diagnostics: diagnosticsRef.current || undefined,
        } satisfies ControlMessage);
      });
      conn.on("data", handleDataMessage);
      conn.on("close", () => {
        setPeerConnected(false);
        setConnStatus("Peer disconnected.");
      });
      conn.on("error", (err) => {
        setConnError(`DataChannel error: ${err.message}`);
      });
    },
    [handleDataMessage]
  );

  // Helper to instantiate PeerJS dynamically (client-only)
  const createPeerInstance = useCallback(
    async (peerId: string): Promise<Peer> => {
      const { default: PeerCtor } = await import("peerjs");
      const iceServers = buildIceServers(networkConfig);

      const options: ConstructorParameters<typeof PeerCtor>[1] = {
        config: { iceServers },
        debug: 1,
      };
      if (networkConfig.peerHost.trim()) {
        options.host = networkConfig.peerHost.trim();
        options.port = networkConfig.peerPort.trim()
          ? Number(networkConfig.peerPort.trim())
          : 443;
        options.path = networkConfig.peerPath.trim() || "/peerjs";
        options.secure = networkConfig.peerSecure;
      }

      return new PeerCtor(peerId, options);
    },
    [networkConfig]
  );

  // Host: Create Session
  const handleCreateSession = async () => {
    setConnError(null);
    if (!guidelinesAccepted || validationErrors.length > 0) return;

    setIsConnecting(true);
    try {
      if (!micReady) {
        const ok = await enableMicrophone(selectedDeviceId, taskCode);
        if (!ok) {
          setIsConnecting(false);
          return;
        }
      }

      cleanupConnections();
      const code = generateSessionId();
      setSessionId(code);
      setRole("host");
      const hostPeerId = buildHostPeerId(taskCode, code);
      const peer = await createPeerInstance(hostPeerId);
      peerRef.current = peer;

      peer.on("open", () => {
        setIsConnecting(false);
        setPhase("lobby");
        setConnStatus("Session live — share the Guest invite link to connect.");
      });

      peer.on("connection", (conn) => {
        wireDataConnection(conn);
      });

      peer.on("call", (call) => {
        mediaConnRef.current = call;
        if (micStreamRef.current) {
          call.answer(micStreamRef.current);
        } else {
          call.answer();
        }
        call.on("stream", attachRemoteStream);
        call.on("close", () => setAudioCallConnected(false));
      });

      peer.on("error", (err) => {
        setIsConnecting(false);
        setConnError(`Signaling error: ${err.message}`);
      });
    } catch (err) {
      setIsConnecting(false);
      setConnError(
        err instanceof Error ? err.message : "Failed to create session."
      );
    }
  };

  // Guest: Join Session
  const handleJoinSession = async () => {
    setConnError(null);
    const cleaned = normalizeSessionCode(joinInput);
    if (!cleaned || cleaned.length < 4) {
      setConnError("Enter a valid Session ID (e.g., S-4829).");
      return;
    }
    if (!guidelinesAccepted || validationErrors.length > 0) return;

    setIsConnecting(true);
    try {
      if (!micReady) {
        const ok = await enableMicrophone(selectedDeviceId, taskCode);
        if (!ok) {
          setIsConnecting(false);
          return;
        }
      }

      cleanupConnections();
      setSessionId(cleaned);
      setRole("guest");
      const guestPeerId = buildGuestPeerId(taskCode, cleaned);
      const hostPeerId = buildHostPeerId(taskCode, cleaned);
      const peer = await createPeerInstance(guestPeerId);
      peerRef.current = peer;

      peer.on("open", () => {
        setConnStatus("Connecting to Host…");
        const conn = peer.connect(hostPeerId, { reliable: true });
        wireDataConnection(conn);

        if (micStreamRef.current) {
          const call = peer.call(hostPeerId, micStreamRef.current);
          mediaConnRef.current = call;
          call.on("stream", attachRemoteStream);
          call.on("close", () => setAudioCallConnected(false));
        }

        setIsConnecting(false);
        setPhase("lobby");
      });

      peer.on("error", (err) => {
        setIsConnecting(false);
        setConnError(
          `Could not connect to ${cleaned}. Check Session ID or add a TURN server in Network settings. (${err.type})`
        );
      });
    } catch (err) {
      setIsConnecting(false);
      setConnError(
        err instanceof Error ? err.message : "Failed to join session."
      );
    }
  };

  // Host: Run 3x ping/pong RTT sync then schedule synchronized start (no manual clap!)
  const handleStartRecording = async () => {
    if (role !== "host" || !dataConnRef.current?.open) return;
    setConnError(null);
    setConnStatus("Syncing clock offset (3 pings)…");

    const samples: { rttMs: number; clockOffsetMs: number }[] = [];
    for (let i = 1; i <= 3; i++) {
      try {
        const res = await new Promise<{ rttMs: number; clockOffsetMs: number }>(
          (resolve, reject) => {
            const timeout = window.setTimeout(() => {
              pingWaitersRef.current.delete(i);
              reject(new Error("Sync ping timed out"));
            }, 1500);
            pingWaitersRef.current.set(i, (val) => {
              window.clearTimeout(timeout);
              resolve(val);
            });
            dataConnRef.current?.send({
              type: "ping",
              pingId: i,
              hostSentAt: Date.now(),
            } satisfies ControlMessage);
          }
        );
        samples.push(res);
      } catch {
        // continue with any collected pings
      }
    }

    // Pick sample with lowest RTT (most accurate NTP estimate)
    const best =
      samples.length > 0
        ? samples.reduce((a, b) => (b.rttMs < a.rttMs ? b : a))
        : { rttMs: 0, clockOffsetMs: 0 };

    estimatedRttRef.current = best.rttMs;
    estimatedClockOffsetRef.current = best.clockOffsetMs;
    setEstimatedRttMs(best.rttMs);

    const leadMs = 500;
    const startAtEpochMs = Date.now() + leadMs;

    dataConnRef.current.send({
      type: "start_recording",
      startAtEpochMs,
      estimatedRttMs: best.rttMs,
      estimatedClockOffsetMs: best.clockOffsetMs,
    } satisfies ControlMessage);

    window.setTimeout(() => {
      beginLocalRecording();
    }, leadMs);
  };

  // Host: Stop recording & trigger Guest automatic transfer
  const handleStopRecording = async () => {
    if (role !== "host" || phase !== "recording") return;
    if (dataConnRef.current?.open) {
      dataConnRef.current.send({
        type: "stop_recording",
        stopAtEpochMs: Date.now(),
      } satisfies ControlMessage);
    }
    await finishLocalRecording();
  };

  const handleLeaveOrReset = () => {
    cleanupConnections();
    deliverables.forEach((d) => URL.revokeObjectURL(d.url));
    if (guestBackupFile) URL.revokeObjectURL(guestBackupFile.url);
    setDeliverables([]);
    setGuestBackupFile(null);
    setTransferState("idle");
    setTransferProgress(0);
    setTransferError(null);
    setElapsedSec(0);
    setConnError(null);
    setConnStatus("");
    setTotalClippedSamples(0);
    hostCaptureRef.current = null;
    guestBlobRef.current = null;
    incomingMetaRef.current = null;
    incomingChunksRef.current = [];
    incomingBytesRef.current = 0;
    setPhase("setup");
    if (role === "host") {
      setSessionId(generateSessionId());
    }
  };

  const handleCopyInviteLink = async () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("task", taskCode);
    url.searchParams.set("session", sessionId);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopySessionId = async () => {
    try {
      await navigator.clipboard.writeText(sessionId);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore
    }
  };

  // IndexedDB crash recovery actions
  const handleRecoverSession = async (session: RecoverySessionInfo) => {
    setRecoverBusyKey(session.sessionKey);
    try {
      const chunks = await loadSessionChunks(session.sessionKey);
      const pcm = concatInt16Chunks(chunks);
      const blob = encodeMonoWav(pcm, session.sampleRate);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${session.taskCode}_${session.sessionId}_${session.role}_recovered.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } finally {
      setRecoverBusyKey(null);
    }
  };

  const handleDiscardRecovery = async (sessionKey: string) => {
    await deleteRecoverySession(sessionKey);
    setRecoverySessions(await listRecoverySessions());
  };

  // Conversation prompts (loose, unscripted)
  const promptPool = useMemo(() => {
    if (project.hasTrackPicker) {
      return (
        project.prompts[profile.trackType] ||
        project.prompts["Track A"] ||
        []
      );
    }
    return project.prompts.default || [];
  }, [project, profile.trackType]);

  const currentPrompt = promptPool[promptIndex % Math.max(1, promptPool.length)];
  const canProceed = guidelinesAccepted && validationErrors.length === 0;

  // Timer color coding
  const minReached = elapsedSec >= project.minDurationSec;
  const maxReached = elapsedSec >= project.maxDurationSec;
  const timerColorClass = maxReached
    ? "text-warn"
    : minReached
      ? "text-ok"
      : "text-ink";

  const flagsClean = Boolean(
    diagnostics &&
      diagnostics.echoCancellation !== true &&
      diagnostics.noiseSuppression !== true &&
      diagnostics.autoGainControl !== true &&
      !diagnostics.isLikelyBluetooth
  );

  const handleScrollTo = (id: string) => {
    if (typeof window === "undefined") return;
    if (id === "top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const trackMismatch =
    taskCode === "TS-102" &&
    remoteProfile &&
    remoteProfile.trackType !== profile.trackType;

  // Live Recording Donut Ring math
  const ringRadius = 96;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringPct = Math.min(1, elapsedSec / project.maxDurationSec);
  const ringColor = maxReached
    ? "#f59e0b"
    : minReached
      ? "#10b981"
      : "#0ea5e9";

  return (
    <div id="top" className="flex min-h-screen flex-col bg-canvas">
      {/* Hidden remote audio playback element for live WebRTC call */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <HeaderBar
        taskCode={taskCode}
        onTaskChange={handleTaskChange}
        role={role}
        onRoleChange={setRole}
        disableSwitches={phase !== "setup"}
        networkConfig={networkConfig}
        onSaveNetworkConfig={handleSaveNetworkConfig}
        settingsOpen={settingsOpen}
        onSettingsOpenChange={setSettingsOpen}
      />

      <div className="mx-auto flex w-full max-w-[1280px] flex-1 gap-6 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        {/* Signature Slim Floating Left Icon Rail */}
        <SideRail
          phase={phase}
          onOpenSettings={() => setSettingsOpen(true)}
          onScrollTo={handleScrollTo}
        />

        <main className="min-w-0 flex-1 space-y-5">
          {/* Editorial Heading */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[12.5px] font-medium text-ink-muted">
                {phase === "setup"
                  ? "Record and verify untouched Linear PCM sessions"
                  : phase === "done"
                    ? "Peer-to-peer uncompressed WAV delivery complete"
                    : `${project.code} · ${project.targetSampleRate.toLocaleString()} Hz · Wired earphones active`}
              </p>
              <h1 className="mt-0.5 text-[28px] font-medium tracking-[-0.03em] text-ink sm:text-[34px] sm:leading-tight">
                {phase === "setup"
                  ? "Studio Dashboard"
                  : phase === "done"
                    ? role === "host"
                      ? "Session Package"
                      : "Track Delivered"
                    : `Live Room · ${sessionId}`}
              </h1>
            </div>

            {/* Clean status pill */}
            <div className="flex items-center gap-1.5 rounded-full bg-surface px-3.5 py-1.5 text-[11px] font-medium text-ink-secondary shadow-[0_1px_3px_rgba(17,19,24,0.04)] ring-1 ring-line/80">
              <span
                className={`h-2 w-2 rounded-full ${
                  phase === "recording"
                    ? "bg-rec animate-pulse-rec"
                    : phase === "done" || peerConnected
                      ? "bg-ok"
                      : "bg-sky"
                }`}
              />
              <span>
                {phase === "setup"
                  ? `${project.code} · ${project.targetSampleRate / 1000} kHz`
                  : phase === "recording"
                    ? "Recording live"
                    : phase === "processing"
                      ? "Processing"
                      : phase === "done"
                        ? "Completed"
                        : peerConnected
                          ? "Both connected"
                          : "Waiting for peer"}
              </span>
            </div>
          </div>

          {/* Recovery Banner */}
          {phase === "setup" && recoverySessions.length > 0 && (
            <RecoveryBanner
              sessions={recoverySessions}
              busyKey={recoverBusyKey}
              onRecover={handleRecoverSession}
              onDiscard={handleDiscardRecovery}
            />
          )}

          {/* Global Error */}
          {connError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{connError}</span>
            </div>
          )}

          {/* ==================== SETUP PHASE (Panze-Style Bento Grid) ==================== */}
          {phase === "setup" && (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              {/* Left Tall Pastel Rules Card (like "My Tasks") */}
              <div className="lg:col-span-4">
                <GuidelinesPanel
                  project={project}
                  selectedTrack={profile.trackType}
                  accepted={guidelinesAccepted}
                  onAcceptChange={setGuidelinesAccepted}
                />
              </div>

              {/* Right 2-Row Bento Workspace */}
              <div className="space-y-5 lg:col-span-8">
                {/* Top Bento Row: Readiness Donut + Launch Room Card */}
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <ReadinessOverview
                    rulesDone={guidelinesAccepted}
                    profileDone={validationErrors.length === 0}
                    micDone={micReady}
                    flagsClean={flagsClean}
                    sampleRateLabel={`${project.code} · ${project.targetSampleRate / 1000} kHz`}
                    onAction={() => handleScrollTo("section-audio")}
                  />

                  {/* Session Launch Bento Card */}
                  <section
                    id="section-entry"
                    className="bento-card flex flex-col justify-between p-5 sm:p-6"
                  >
                    <div>
                      <h2 className="text-[15px] font-semibold tracking-tight text-ink">
                        Launch Session
                      </h2>
                      <p className="mt-0.5 text-[11.5px] text-ink-muted">
                        Host receives all 3 WAVs + metadata automatically.
                      </p>

                      {/* Segmented Pill Toggle */}
                      <div className="mt-4 flex items-center gap-1.5 rounded-full bg-subtle p-1">
                        <button
                          type="button"
                          onClick={() => setRole("host")}
                          className={`flex-1 rounded-full py-2 text-xs font-medium transition-all cursor-pointer ${
                            role === "host"
                              ? "bg-ink text-white shadow-sm"
                              : "text-ink-secondary hover:text-ink"
                          }`}
                        >
                          Create (Host)
                        </button>
                        <button
                          type="button"
                          onClick={() => setRole("guest")}
                          className={`flex-1 rounded-full py-2 text-xs font-medium transition-all cursor-pointer ${
                            role === "guest"
                              ? "bg-ink text-white shadow-sm"
                              : "text-ink-secondary hover:text-ink"
                          }`}
                        >
                          Join (Guest)
                        </button>
                      </div>

                      {role === "host" ? (
                        <p className="mt-4 text-xs leading-relaxed text-ink-secondary">
                          Generate a clean session ID &amp; shareable invite
                          link. Press <strong className="text-ink">Start</strong>{" "}
                          once your partner joins — zero clap needed.
                        </p>
                      ) : (
                        <div className="mt-4">
                          <label className="block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                            Session Code
                          </label>
                          <input
                            type="text"
                            value={joinInput}
                            onChange={(e) =>
                              setJoinInput(e.target.value.toUpperCase())
                            }
                            placeholder="S-4829"
                            maxLength={10}
                            className="studio-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-center font-mono text-sm font-semibold uppercase tracking-[0.14em]"
                          />
                        </div>
                      )}
                    </div>

                    <div className="mt-5">
                      {role === "host" ? (
                        <button
                          type="button"
                          disabled={!canProceed || isConnecting}
                          onClick={handleCreateSession}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-xs font-semibold text-white shadow-[0_6px_18px_-6px_rgba(17,19,24,0.45)] transition-all hover:bg-ink/90 disabled:cursor-not-allowed disabled:bg-line-strong disabled:text-ink-muted disabled:shadow-none cursor-pointer"
                        >
                          {isConnecting ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />{" "}
                              Creating…
                            </>
                          ) : (
                            <>
                              Create Session
                              <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            !canProceed || isConnecting || !joinInput.trim()
                          }
                          onClick={handleJoinSession}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-xs font-semibold text-white shadow-[0_6px_18px_-6px_rgba(17,19,24,0.45)] transition-all hover:bg-ink/90 disabled:cursor-not-allowed disabled:bg-line-strong disabled:text-ink-muted disabled:shadow-none cursor-pointer"
                        >
                          {isConnecting ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />{" "}
                              Joining…
                            </>
                          ) : (
                            <>
                              Join Room
                              <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                      )}

                      {!canProceed && (
                        <p className="mt-2.5 text-center text-[11px] text-ink-muted">
                          Confirm Session Rules first to unlock.
                        </p>
                      )}
                    </div>
                  </section>
                </div>

                {/* Middle Row: Audio Signal Bars (Invoice Overview style!) */}
                <AudioDiagnostics
                  taskCode={taskCode}
                  targetSampleRate={project.targetSampleRate}
                  devices={devices}
                  selectedDeviceId={selectedDeviceId}
                  onSelectDevice={(id) => {
                    setSelectedDeviceId(id);
                    if (micReady) enableMicrophone(id, taskCode);
                  }}
                  diagnostics={diagnostics}
                  micReady={micReady}
                  micError={micError}
                  onEnableMic={() => enableMicrophone(selectedDeviceId, taskCode)}
                  isBusy={isConnecting}
                />

                {micReady && (
                  <LiveMeter
                    label="Live Input Waveform"
                    rms={meterRms}
                    peak={meterPeak}
                    clipped={meterClipped}
                    wave={meterWave}
                    isRecording={false}
                  />
                )}

                {/* Bottom Row: Speaker Profile */}
                <SpeakerForm
                  project={project}
                  profile={profile}
                  onChange={setProfile}
                  onResetUuid={() =>
                    setProfile((prev) => ({
                      ...prev,
                      speakerId: resetSpeakerId(),
                    }))
                  }
                  validationErrors={validationErrors}
                />
              </div>
            </div>
          )}

          {/* ==================== LOBBY / RECORDING / PROCESSING ==================== */}
          {(phase === "lobby" ||
            phase === "recording" ||
            phase === "processing") && (
            <div className="space-y-5">
              {/* Top Peer Status Bento Strip */}
              <section className="bento-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-3.5 py-1.5 ring-1 ring-line">
                      <span className="font-mono text-xs font-semibold tracking-wider text-ink">
                        {sessionId}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopySessionId}
                        title="Copy Session ID"
                        className="text-ink-muted hover:text-ink cursor-pointer"
                      >
                        {copiedCode ? (
                          <Check className="h-3.5 w-3.5 text-ok" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    {role === "host" && (
                      <button
                        type="button"
                        onClick={handleCopyInviteLink}
                        className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-ink/90 cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Link copied
                          </>
                        ) : (
                          <>
                            <Link2 className="h-3.5 w-3.5" /> Copy invite link
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={phase === "recording"}
                    onClick={handleLeaveOrReset}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-rec disabled:opacity-40 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Leave
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-3 py-1 text-[11px] font-medium text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                    {taskCode === "TS-102" ? "Speaker 1 (Host)" : "Speaker A (Host)"}
                    {role === "host" ? " · You" : peerConnected ? "" : " · Connecting"}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium ${
                      peerConnected
                        ? "bg-[#EDF6FF] text-sky-700"
                        : "bg-[#FFF3EC] text-orange-700"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        peerConnected ? "bg-sky" : "bg-orange animate-pulse"
                      }`}
                    />
                    {taskCode === "TS-102" ? "Speaker 2 (Guest)" : "Speaker B (Guest)"}
                    {role === "guest"
                      ? " · You"
                      : peerConnected
                        ? " · Connected"
                        : " · Waiting"}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium ${
                      audioCallConnected
                        ? "bg-[#F8EEFA] text-purple-700"
                        : "bg-subtle text-ink-secondary"
                    }`}
                  >
                    <Wifi className="h-3 w-3" />
                    {audioCallConnected ? "Audio live" : "Audio pending"}
                  </span>

                  {estimatedRttMs > 0 && (
                    <span className="ml-auto font-mono text-[10.5px] text-ink-muted">
                      RTT {estimatedRttMs.toFixed(1)} ms
                    </span>
                  )}
                </div>

                {connStatus && (
                  <p className="mt-2.5 text-[11.5px] text-ink-secondary">
                    {connStatus}
                  </p>
                )}

                {trackMismatch && (
                  <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11.5px] text-amber-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Track mismatch: you chose{" "}
                      <strong>{profile.trackType}</strong> while partner chose{" "}
                      <strong>{remoteProfile?.trackType}</strong>. Match both
                      before starting.
                    </span>
                  </div>
                )}
              </section>

              {/* Live Room Bento Grid: Duration Donut Console + Live Waveform/Prompts */}
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                <section className="bento-card flex flex-col items-center px-6 py-8 text-center lg:col-span-6">
                  {phase === "recording" ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3.5 py-1 font-mono text-[11px] font-semibold text-rec">
                      <span className="h-2 w-2 rounded-full bg-rec animate-pulse-rec" />
                      REC · {project.targetSampleRate / 1000} kHz PCM
                    </span>
                  ) : phase === "processing" ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-[#EDF6FF] px-3.5 py-1 font-mono text-[11px] font-semibold text-sky-700">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      BUILDING FILES
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 rounded-full bg-subtle px-3.5 py-1 font-mono text-[11px] font-medium text-ink-secondary">
                      STANDBY · NO CLAP NEEDED
                    </span>
                  )}

                  {/* Circular Duration Ring */}
                  <div className="relative my-6 h-56 w-56">
                    <svg
                      viewBox="0 0 220 220"
                      className="h-full w-full -rotate-90"
                    >
                      <circle
                        cx="110"
                        cy="110"
                        r={ringRadius}
                        fill="none"
                        stroke="#eef1f6"
                        strokeWidth="16"
                      />
                      <circle
                        cx="110"
                        cy="110"
                        r={ringRadius}
                        fill="none"
                        stroke={ringColor}
                        strokeWidth="16"
                        strokeLinecap="round"
                        strokeDasharray={`${ringPct * ringCirc} ${ringCirc}`}
                        className="transition-all duration-300"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span
                        className={`font-mono text-4xl font-semibold tracking-[-0.04em] tabular-nums sm:text-[42px] ${timerColorClass}`}
                      >
                        {formatDuration(elapsedSec)}
                      </span>
                      <span className="mt-1 font-mono text-[10.5px] text-ink-muted">
                        Target 05:00 – 10:00
                      </span>
                    </div>
                  </div>

                  {phase === "recording" && minReached && !maxReached && (
                    <p className="mb-3 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-medium text-emerald-700">
                      5 min minimum reached — wrap up before 10:00
                    </p>
                  )}
                  {phase === "recording" && maxReached && (
                    <p className="mb-3 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-800">
                      10:00 reached — finish your sentence and stop
                    </p>
                  )}

                  {phase === "processing" && (
                    <div className="mb-4 w-full max-w-xs">
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEFF4]">
                        <div
                          className="h-full rounded-full bg-sky transition-all duration-150"
                          style={{ width: `${transferProgress}%` }}
                        />
                      </div>
                      <p className="mt-2 font-mono text-[11px] text-ink-secondary">
                        {transferState === "receiving"
                          ? `Receiving Guest WAV · ${transferProgress.toFixed(0)}%`
                          : "Finalizing local PCM buffers…"}
                      </p>
                    </div>
                  )}

                  <div className="mt-1 flex items-center justify-center">
                    {role === "host" && phase === "lobby" && (
                      <button
                        type="button"
                        disabled={!peerConnected}
                        onClick={handleStartRecording}
                        className="inline-flex items-center gap-2.5 rounded-full bg-rec px-8 py-3.5 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(244,63,94,0.5)] transition-all hover:bg-rose-600 disabled:cursor-not-allowed disabled:bg-line-strong disabled:text-ink-muted disabled:shadow-none cursor-pointer"
                      >
                        <Circle className="h-3.5 w-3.5 fill-white" />
                        Start Recording
                      </button>
                    )}

                    {role === "host" && phase === "recording" && (
                      <button
                        type="button"
                        onClick={handleStopRecording}
                        className="inline-flex items-center gap-2.5 rounded-full bg-ink px-8 py-3.5 text-sm font-semibold text-white shadow-[0_8px_20px_-6px_rgba(17,19,24,0.45)] transition-opacity hover:bg-ink/90 cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-white" />
                        Stop &amp; Build Files
                      </button>
                    )}

                    {role === "guest" && phase !== "processing" && (
                      <div className="rounded-full bg-subtle px-5 py-2.5 text-xs font-medium text-ink-secondary">
                        {phase === "lobby"
                          ? "Waiting for Host to press Start"
                          : "Recording live — Host controls Stop"}
                      </div>
                    )}
                  </div>
                </section>

                <div className="space-y-5 lg:col-span-6">
                  <LiveMeter
                    label={`Your Mic · ${role === "host" ? "Host (Left)" : "Guest (Right)"} · ${diagnostics?.contextSampleRate ?? project.targetSampleRate} Hz`}
                    rms={meterRms}
                    peak={meterPeak}
                    clipped={meterClipped}
                    totalClippedCount={totalClippedSamples}
                    wave={meterWave}
                    isRecording={phase === "recording"}
                    muted={remoteMuted}
                    onToggleMute={() => setRemoteMuted((m) => !m)}
                  />

                  {currentPrompt && (
                    <section className="bento-card p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                          <MessageSquareText className="h-4 w-4 text-orange" />
                          Conversation Starter
                        </span>
                        <button
                          type="button"
                          onClick={() => setPromptIndex((i) => i + 1)}
                          className="inline-flex items-center gap-1 rounded-full bg-subtle px-3 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" /> Next
                        </button>
                      </div>
                      <div className="mt-3 rounded-2xl bg-[#FFF3EC] p-4">
                        <p className="text-[14.5px] leading-relaxed text-ink">
                          &ldquo;{currentPrompt}&rdquo;
                        </p>
                      </div>
                    </section>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== DONE PHASE ==================== */}
          {phase === "done" && (
            <DownloadsPanel
              role={role}
              taskCode={taskCode}
              sessionId={sessionId}
              deliverables={deliverables}
              transferState={transferState}
              transferProgress={transferProgress}
              transferError={transferError}
              guestBackupFile={guestBackupFile}
              syncOffsetMs={syncOffsetMs}
              estimatedRttMs={estimatedRttMs}
              onRetryGuestTransfer={streamGuestWavToHost}
              onStartNewSession={handleLeaveOrReset}
            />
          )}
        </main>
      </div>

      <footer className="py-5 text-center text-[11px] text-ink-muted">
        Teanbris Studio · Client-Side Linear PCM WAV · Zero Cloud Audio Upload
      </footer>
    </div>
  );
}

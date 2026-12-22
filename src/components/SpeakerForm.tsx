"use client";

import { RefreshCw, Copy, Check } from "lucide-react";
import { useState } from "react";
import type {
  AgeGroup,
  Gender,
  ProjectConfig,
  SpeakerProfile,
  TrackType,
} from "@/lib/types";
import { EMOTION_LABELS } from "@/lib/projects";

interface SpeakerFormProps {
  project: ProjectConfig;
  profile: SpeakerProfile;
  onChange: (next: SpeakerProfile) => void;
  onResetUuid: () => void;
  validationErrors: string[];
}

const GENDERS: Gender[] = ["Male", "Female", "Other"];
const AGE_GROUPS: AgeGroup[] = ["18-24", "25-34", "35-44", "45-54", "55+"];

export function SpeakerForm({
  project,
  profile,
  onChange,
  onResetUuid,
  validationErrors,
}: SpeakerFormProps) {
  const [copiedId, setCopiedId] = useState(false);

  const selectedTrackRule = project.trackRules?.find(
    (r) => r.id === profile.trackType
  );

  const handleTrackChange = (trackType: TrackType) => {
    const rule = project.trackRules?.find((r) => r.id === trackType);
    onChange({
      ...profile,
      trackType,
      environment: rule?.environments[0] || "Quiet Room — Indoor",
    });
  };

  const copyUuid = async () => {
    try {
      await navigator.clipboard.writeText(profile.speakerId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1200);
    } catch {
      // ignore
    }
  };

  return (
    <section id="section-profile" className="bento-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold tracking-tight text-ink">
            Speaker Profile
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {project.code === "TS-102"
              ? "Auto-fills 9-column metadata.csv (zero blank cells)"
              : "Saved in session JSON — never speak full names"}
          </p>
        </div>

        {/* UUID Pill */}
        <div className="inline-flex items-center gap-1 rounded-full bg-subtle py-1 pl-3 pr-1 ring-1 ring-line">
          <span className="text-[10px] font-semibold uppercase text-ink-muted">
            UUID
          </span>
          <span className="max-w-[88px] truncate font-mono text-[10.5px] font-medium text-ink">
            {profile.speakerId.slice(0, 8)}…
          </span>
          <button
            type="button"
            onClick={copyUuid}
            title="Copy full persistent UUID"
            className="rounded-full p-1 text-ink-muted hover:bg-surface hover:text-ink cursor-pointer"
          >
            {copiedId ? (
              <Check className="h-3 w-3 text-ok" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
          </button>
          <button
            type="button"
            onClick={onResetUuid}
            title="Generate new UUID for another speaker"
            className="rounded-full p-1 text-ink-muted hover:bg-surface hover:text-ink cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Track Selector Pills (TS-102) */}
      {project.hasTrackPicker && project.trackRules && (
        <div className="mt-4">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Track
          </label>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {project.trackRules.map((rule, idx) => {
              const selected = profile.trackType === rule.id;
              const inactiveBg = [
                "bg-[#FFF3EC]",
                "bg-[#EDF6FF]",
                "bg-[#F8EEFA]",
              ][idx % 3];
              return (
                <button
                  key={rule.id}
                  type="button"
                  onClick={() => handleTrackChange(rule.id)}
                  className={`rounded-2xl px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    selected
                      ? "bg-ink text-white shadow-[0_6px_16px_-6px_rgba(17,19,24,0.45)]"
                      : `${inactiveBg} text-ink hover:opacity-90`
                  }`}
                >
                  <p className="text-xs font-semibold">{rule.id}</p>
                  <p
                    className={`mt-0.5 font-mono text-[10px] ${
                      selected ? "text-white/75" : "text-ink-secondary"
                    }`}
                  >
                    {rule.badge}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Language & Gender */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Language
          </label>
          <select
            value={profile.language}
            onChange={(e) => onChange({ ...profile, language: e.target.value })}
            disabled={project.languages.length === 1}
            className="studio-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-xs font-medium disabled:opacity-75"
          >
            {project.languages.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Gender
          </label>
          <div className="mt-1.5 flex items-center gap-1.5 rounded-full bg-subtle p-1">
            {GENDERS.map((g) => {
              const active = profile.gender === g;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => onChange({ ...profile, gender: g })}
                  className={`flex-1 rounded-full py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-ink text-white shadow-sm"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Age Pills */}
      <div className="mt-4">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
          Age Group
        </label>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {AGE_GROUPS.map((age) => {
            const active = profile.ageGroup === age;
            return (
              <button
                key={age}
                type="button"
                onClick={() => onChange({ ...profile, ageGroup: age })}
                className={`flex-1 min-w-[54px] rounded-full py-2 font-mono text-[11px] font-medium transition-all cursor-pointer ${
                  active
                    ? "bg-ink text-white shadow-sm"
                    : "bg-subtle text-ink-secondary hover:text-ink"
                }`}
              >
                {age}
              </button>
            );
          })}
        </div>
      </div>

      {/* TS-102 Environment & Emotion */}
      {project.hasTrackPicker && (
        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Environment
            </label>
            <select
              value={profile.environment}
              onChange={(e) =>
                onChange({ ...profile, environment: e.target.value })
              }
              className="studio-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-xs font-medium"
            >
              {(selectedTrackRule?.environments || []).map((env) => (
                <option key={env} value={env}>
                  {env}
                </option>
              ))}
            </select>
          </div>

          {profile.trackType === "Track B1" && (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Emotion Focus
              </label>
              <select
                value={profile.emotionFocus || EMOTION_LABELS[0]}
                onChange={(e) =>
                  onChange({ ...profile, emotionFocus: e.target.value })
                }
                className="studio-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-xs font-medium"
              >
                {EMOTION_LABELS.map((em) => (
                  <option key={em} value={em}>
                    {em}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {validationErrors.join(" ")}
        </div>
      )}
    </section>
  );
}

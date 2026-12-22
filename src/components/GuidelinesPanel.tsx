"use client";

import {
  Check,
  Headphones,
  Mic2,
  ShieldCheck,
  Waves,
  FileAudio,
  Sparkles,
} from "lucide-react";
import type { ProjectConfig, TrackType } from "@/lib/types";

interface GuidelinesPanelProps {
  project: ProjectConfig;
  selectedTrack: TrackType;
  accepted: boolean;
  onAcceptChange: (checked: boolean) => void;
}

const PASTEL_STYLES = [
  {
    bg: "bg-[#FFF3EC]",
    iconBg: "bg-[#F97316]/15 text-[#EA580C]",
    Icon: Mic2,
  },
  {
    bg: "bg-[#EDF6FF]",
    iconBg: "bg-[#0EA5E9]/15 text-[#0284C7]",
    Icon: Headphones,
  },
  {
    bg: "bg-[#F8EEFA]",
    iconBg: "bg-[#A855F7]/15 text-[#9333EA]",
    Icon: Waves,
  },
  {
    bg: "bg-[#ECFDF5]",
    iconBg: "bg-[#10B981]/15 text-[#059669]",
    Icon: ShieldCheck,
  },
  {
    bg: "bg-[#FFF8E7]",
    iconBg: "bg-[#F59E0B]/15 text-[#D97706]",
    Icon: FileAudio,
  },
  {
    bg: "bg-[#F1F5F9]",
    iconBg: "bg-ink/10 text-ink",
    Icon: Sparkles,
  },
];

function extractRuleTitle(rule: string, idx: number): { title: string; body: string } {
  const colonIdx = rule.indexOf(":");
  if (colonIdx > 0 && colonIdx <= 28) {
    return {
      title: rule.slice(0, colonIdx).trim(),
      body: rule.slice(colonIdx + 1).trim(),
    };
  }
  const fallbackTitles = [
    "Natural Conversation",
    "Audio Rules",
    "Deliverables",
    "Privacy Rule",
  ];
  return {
    title: fallbackTitles[idx] || `Rule 0${idx + 1}`,
    body: rule,
  };
}

export function GuidelinesPanel({
  project,
  selectedTrack,
  accepted,
  onAcceptChange,
}: GuidelinesPanelProps) {
  const activeTrackRule = project.trackRules?.find((r) => r.id === selectedTrack);

  return (
    <section
      id="section-rules"
      className="bento-card flex flex-col p-5 sm:p-6"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[16px] font-semibold tracking-tight text-ink">
          Session Rules
        </h2>
        <button
          type="button"
          onClick={() => onAcceptChange(!accepted)}
          title={accepted ? "Confirmed" : "Click to confirm all rules"}
          className={`flex h-8 w-8 items-center justify-center rounded-full border transition-all cursor-pointer ${
            accepted
              ? "border-emerald-200 bg-ok text-white"
              : "border-line bg-subtle text-ink-muted hover:border-ink hover:text-ink"
          }`}
        >
          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
        </button>
      </div>

      {/* Filter-style Pill Row */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-ink px-3.5 py-1 text-[11px] font-medium text-white">
          {project.code}
        </span>
        <span className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-[11px] text-ink-secondary">
          {project.targetSampleRate / 1000} kHz PCM
        </span>
        <span
          className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
            accepted
              ? "bg-emerald-50 text-emerald-700"
              : "bg-orange/10 text-orange"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              accepted ? "bg-ok" : "bg-orange"
            }`}
          />
          {accepted ? "Confirmed" : "Read & confirm"}
        </span>
      </div>

      {/* Pastel Rule Mini-Cards (Panze My Tasks style) */}
      <div className="mt-4 space-y-2.5">
        {project.guidelineSummary.map((rule, idx) => {
          const style = PASTEL_STYLES[idx % PASTEL_STYLES.length];
          const { title, body } = extractRuleTitle(rule, idx);
          const Icon = style.Icon;
          return (
            <div
              key={idx}
              className={`rounded-2xl ${style.bg} p-3.5 transition-transform duration-150 hover:scale-[1.006]`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${style.iconBg}`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                </div>
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    accepted
                      ? "border-emerald-300 bg-surface text-ok"
                      : "border-black/10 bg-surface/70 text-ink-muted"
                  }`}
                >
                  <Check className="h-3 w-3" strokeWidth={2.5} />
                </span>
              </div>
              <p className="mt-2 text-[12.5px] font-semibold tracking-tight text-ink">
                {title}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-secondary">
                {body}
              </p>
            </div>
          );
        })}

        {/* Active TS-102 Track highlight card */}
        {project.hasTrackPicker && activeTrackRule && (
          <div className="rounded-2xl border border-ink/10 bg-ink p-3.5 text-white">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">
                {activeTrackRule.title}
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[10px]">
                {activeTrackRule.badge}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-white/80">
              {activeTrackRule.description}
            </p>
          </div>
        )}
      </div>

      {/* Tactile Confirmation Pill */}
      <label
        className={`mt-4 flex cursor-pointer items-center justify-center gap-2.5 rounded-full border px-4 py-2.5 text-xs font-semibold transition-all ${
          accepted
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : "border-ink bg-ink text-white shadow-[0_6px_16px_-6px_rgba(17,19,24,0.45)] hover:bg-ink/90"
        }`}
      >
        <input
          type="checkbox"
          checked={accepted}
          onChange={(e) => onAcceptChange(e.target.checked)}
          className="sr-only"
        />
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
        <span>
          {accepted
            ? "Rules Confirmed"
            : "I have read and understood these rules"}
        </span>
      </label>
    </section>
  );
}

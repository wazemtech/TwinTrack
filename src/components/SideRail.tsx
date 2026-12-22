"use client";

import {
  CheckSquare,
  FolderDown,
  LayoutGrid,
  Mic,
  Radio,
  SlidersHorizontal,
  User,
} from "lucide-react";
import type { AppPhase } from "@/lib/types";

interface SideRailProps {
  phase: AppPhase;
  onOpenSettings: () => void;
  onScrollTo: (id: string) => void;
}

export function SideRail({ phase, onOpenSettings, onScrollTo }: SideRailProps) {
  const isSetup = phase === "setup";
  const isLive =
    phase === "lobby" || phase === "recording" || phase === "processing";
  const isDone = phase === "done";

  const items = [
    {
      id: "top",
      label: "Studio Overview",
      icon: LayoutGrid,
      active: isSetup,
      onClick: () => onScrollTo("top"),
    },
    {
      id: "rules",
      label: "Session Rules",
      icon: CheckSquare,
      active: false,
      onClick: () => onScrollTo("section-rules"),
    },
    {
      id: "profile",
      label: "Speaker Profile",
      icon: User,
      active: false,
      onClick: () => onScrollTo("section-profile"),
    },
    {
      id: "mic",
      label: "Audio Check",
      icon: Mic,
      active: false,
      onClick: () => onScrollTo("section-audio"),
    },
    {
      id: "live",
      label: "Live Room",
      icon: Radio,
      active: isLive,
      onClick: () => onScrollTo("section-entry"),
    },
    {
      id: "files",
      label: "Deliverables",
      icon: FolderDown,
      active: isDone,
      onClick: () => onScrollTo("top"),
    },
  ];

  return (
    <aside
      aria-label="Workspace navigation"
      className="sticky top-6 hidden h-fit w-14 shrink-0 flex-col items-center gap-2.5 lg:flex"
    >
      {/* Top monogram badge */}
      <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-ink text-xs font-bold tracking-tight text-white shadow-[0_6px_18px_-6px_rgba(17,19,24,0.45)]">
        TT
      </div>

      {/* Circular icon pills */}
      <div className="flex flex-col items-center gap-2 rounded-full bg-surface p-1.5 shadow-[0_10px_30px_-18px_rgba(17,19,24,0.12)] ring-1 ring-line/80">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              title={item.label}
              className={`flex h-9 w-9 items-center justify-center rounded-full transition-all cursor-pointer ${
                item.active
                  ? "bg-ink text-white shadow-sm"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              <Icon className="h-[17px] w-[17px]" strokeWidth={1.85} />
            </button>
          );
        })}
      </div>

      {/* Bottom settings circle */}
      <button
        type="button"
        onClick={onOpenSettings}
        title="Network & Relay Settings"
        className="mt-1 flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink-secondary shadow-[0_8px_22px_-12px_rgba(17,19,24,0.12)] ring-1 ring-line/80 transition-colors hover:text-ink cursor-pointer"
      >
        <SlidersHorizontal className="h-4 w-4" strokeWidth={1.85} />
      </button>
    </aside>
  );
}

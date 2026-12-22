"use client";

import { useState } from "react";
import { SlidersHorizontal, X, Check, ShieldCheck } from "lucide-react";
import type { NetworkConfig, Role, TaskCode } from "@/lib/types";
import { PROJECTS } from "@/lib/projects";

interface HeaderBarProps {
  taskCode: TaskCode;
  onTaskChange: (code: TaskCode) => void;
  role: Role;
  onRoleChange: (role: Role) => void;
  disableSwitches: boolean;
  networkConfig: NetworkConfig;
  onSaveNetworkConfig: (cfg: NetworkConfig) => void;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
}

export function HeaderBar({
  taskCode,
  onTaskChange,
  role,
  onRoleChange,
  disableSwitches,
  networkConfig,
  onSaveNetworkConfig,
  settingsOpen,
  onSettingsOpenChange,
}: HeaderBarProps) {
  const [draft, setDraft] = useState<NetworkConfig>(networkConfig);
  const [savedToast, setSavedToast] = useState(false);

  const openModal = () => {
    setDraft(networkConfig);
    onSettingsOpenChange(true);
  };

  const handleSave = () => {
    onSaveNetworkConfig(draft);
    setSavedToast(true);
    window.setTimeout(() => {
      setSavedToast(false);
      onSettingsOpenChange(false);
    }, 500);
  };

  const hasCustomTurn = Boolean(networkConfig.turnUrls.trim());

  return (
    <>
      <header className="w-full pt-4 pb-2 sm:pt-6">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Clean studio brand wordmark */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-xs font-bold text-white lg:hidden">
              TT
            </div>
            <div className="flex flex-col leading-none">
              <span className="text-[19px] font-bold tracking-[-0.04em] text-ink">
                twintrack
              </span>
              <span className="mt-0.5 text-[9.5px] font-medium tracking-[0.14em] uppercase text-ink-muted">
                studio
              </span>
            </div>
          </div>

          {/* Floating pill controls (Panze-style individual white/black pills) */}
          <div className="flex flex-wrap items-center gap-2">
            {(["TS-101", "TS-102"] as TaskCode[]).map((code) => {
              const active = taskCode === code;
              const cfg = PROJECTS[code];
              return (
                <button
                  key={code}
                  type="button"
                  disabled={disableSwitches}
                  onClick={() => onTaskChange(code)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-all ${
                    active
                      ? "bg-ink text-white shadow-[0_6px_16px_-6px_rgba(17,19,24,0.45)]"
                      : "pill-nav-btn bg-surface text-ink-secondary hover:text-ink"
                  } ${disableSwitches ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                >
                  <span>{code}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      active ? "text-white/70" : "text-ink-muted"
                    }`}
                  >
                    {cfg.targetSampleRate / 1000}k
                  </span>
                </button>
              );
            })}

            <div className="hidden h-5 w-px bg-line-strong sm:block" />

            {(["host", "guest"] as Role[]).map((r) => {
              const active = role === r;
              return (
                <button
                  key={r}
                  type="button"
                  disabled={disableSwitches}
                  onClick={() => onRoleChange(r)}
                  className={`hidden rounded-full px-4 py-2 text-xs font-medium capitalize transition-all sm:inline-flex ${
                    active
                      ? "bg-ink text-white shadow-[0_6px_16px_-6px_rgba(17,19,24,0.4)]"
                      : "pill-nav-btn bg-surface text-ink-secondary hover:text-ink"
                  } ${disableSwitches ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                >
                  {r}
                </button>
              );
            })}

            <button
              type="button"
              onClick={openModal}
              className={`pill-nav-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
                hasCustomTurn
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{hasCustomTurn ? "TURN On" : "Relay"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Network & TURN Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-4 backdrop-blur-[3px]">
          <div className="bento-card w-full max-w-lg p-6 sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-ink">
                  Network &amp; TURN Relay
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Default community TURN relays are already active. Add your own
                  TURN credentials for maximum reliability on strict mobile
                  4G/5G networks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSettingsOpenChange(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-subtle text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  Custom TURN URL(s)
                </label>
                <textarea
                  rows={2}
                  value={draft.turnUrls}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, turnUrls: e.target.value }))
                  }
                  placeholder="turn:relay.example.com:80, turns:relay.example.com:443?transport=tcp"
                  className="studio-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 font-mono text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                    Username
                  </label>
                  <input
                    type="text"
                    value={draft.turnUsername}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, turnUsername: e.target.value }))
                    }
                    placeholder="Optional"
                    className="studio-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                    Credential
                  </label>
                  <input
                    type="password"
                    value={draft.turnCredential}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, turnCredential: e.target.value }))
                    }
                    placeholder="Optional"
                    className="studio-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="border-t border-line pt-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  Custom Signaling Server (Optional)
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={draft.peerHost}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, peerHost: e.target.value }))
                    }
                    placeholder="0.peerjs.com"
                    className="studio-input col-span-2 rounded-2xl px-3.5 py-2.5 text-xs"
                  />
                  <input
                    type="text"
                    value={draft.peerPort}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, peerPort: e.target.value }))
                    }
                    placeholder="443"
                    className="studio-input rounded-2xl px-3.5 py-2.5 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-2xl bg-subtle px-3.5 py-2.5 text-[11.5px] text-ink-secondary">
                <ShieldCheck className="h-4 w-4 shrink-0 text-ok" />
                <span>
                  Stored only in this browser. Zero audio uploads to any server.
                </span>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onSettingsOpenChange(false)}
                className="rounded-full border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2 text-xs font-medium text-white hover:bg-ink/90 cursor-pointer"
              >
                {savedToast ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Saved
                  </>
                ) : (
                  "Save Settings"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

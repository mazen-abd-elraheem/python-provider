"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Check,
  Code2,
  Command,
  FolderKanban,
  Loader2,
  LogOut,
  Play,
  Share2,
  Sparkles,
  Square,
  TerminalSquare,
  UserCheck,
} from "lucide-react";
import type { ProjectDetail, User } from "@/lib/types";

interface TopBarProps {
  project: ProjectDetail;
  user: User | null;
  isRunning: boolean;
  saveState: "saved" | "saving" | "unsaved";
  onRenameProject: (name: string) => Promise<void>;
  onChangeEntrypoint: (entrypoint: string) => Promise<void>;
  onRun: () => void;
  onStop: () => void;
  onToggleShare: () => Promise<void>;
  onOpenCommandPalette: () => void;
  onOpenAuth: (mode: "login" | "register") => void;
  onLogout: () => Promise<void>;
}

export function TopBar({
  project,
  user,
  isRunning,
  saveState,
  onRenameProject,
  onChangeEntrypoint,
  onRun,
  onStop,
  onToggleShare,
  onOpenCommandPalette,
  onOpenAuth,
  onLogout,
}: TopBarProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(project.name);
  const [sharing, setSharing] = useState(false);

  const pythonFiles = project.files.filter((f) => f.path.endsWith(".py"));

  const commitTitle = async () => {
    setEditingTitle(false);
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== project.name) {
      await onRenameProject(trimmed);
    } else {
      setDraftTitle(project.name);
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      await onToggleShare();
    } finally {
      setSharing(false);
    }
  };

  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0F172A]/85 px-3 backdrop-blur-[12px] sm:px-4">
      {/* Left: Brand & Project Title */}
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <Link
          href="/"
          className="studio-btn flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#1E293B]/60 px-2.5 py-1.5 hover:border-indigo-400/35"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-violet-500 text-[11px] font-bold text-white shadow-sm shadow-indigo-500/30">
            Py
          </span>
          <span className="hidden text-sm font-semibold tracking-tight text-slate-100 sm:inline">
            PyStudio
          </span>
        </Link>

        <span className="hidden text-slate-600 sm:inline">/</span>

        {editingTitle ? (
          <input
            autoFocus
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitTitle();
              if (e.key === "Escape") {
                setDraftTitle(project.name);
                setEditingTitle(false);
              }
            }}
            className="studio-input h-8 w-44 rounded-lg px-2.5 text-sm font-medium sm:w-56"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftTitle(project.name);
              setEditingTitle(true);
            }}
            title="Click to rename project"
            className="studio-btn truncate rounded-lg px-2 py-1 text-left text-sm font-medium text-slate-100 hover:bg-white/[0.06] max-w-[160px] sm:max-w-[240px]"
          >
            {project.name}
          </button>
        )}

        {/* Runtime Badge */}
        <div
          className="hidden items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300 md:flex"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>
            {project.is_guest
              ? `Public Env · Python ${project.python_version}`
              : `.venv Ready · Python ${project.python_version}`}
          </span>
        </div>

        {/* Save State Indicator */}
        <span className="hidden items-center gap-1 font-mono text-[11px] text-slate-400 xl:inline-flex">
          {saveState === "saving" && (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-indigo-400" />
              Saving
            </>
          )}
          {saveState === "saved" && (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              Saved
            </>
          )}
          {saveState === "unsaved" && (
            <span className="text-amber-300">Unsaved</span>
          )}
        </span>
      </div>

      {/* Center: Entrypoint & Run Controls */}
      <div className="flex items-center gap-2">
        {pythonFiles.length > 0 && (
          <label className="hidden items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#090D16]/70 px-2 py-1 text-xs text-slate-400 lg:flex">
            <TerminalSquare className="h-3.5 w-3.5 text-slate-400" />
            <select
              aria-label="Entrypoint file"
              value={project.entrypoint}
              onChange={(e) => onChangeEntrypoint(e.target.value)}
              className="bg-transparent font-mono text-xs text-slate-200 focus:outline-none"
            >
              {pythonFiles.map((f) => (
                <option key={f.path} value={f.path} className="bg-[#0F172A] text-slate-100">
                  {f.path}
                </option>
              ))}
            </select>
          </label>
        )}

        {isRunning ? (
          <button
            type="button"
            onClick={onStop}
            className="studio-btn flex h-8 items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/20 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onRun}
            className="studio-btn flex h-8 items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500 px-3.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:bg-indigo-400"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Run</span>
            <kbd className="hidden rounded bg-indigo-700/70 px-1.5 py-0.5 font-mono text-[10px] text-indigo-100 sm:inline">
              Ctrl+↵
            </kbd>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Command Palette (Ctrl+K)"
          className="studio-btn hidden h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#1E293B]/60 px-2.5 text-xs text-slate-300 hover:border-white/[0.16] hover:text-white md:flex"
        >
          <Command className="h-3.5 w-3.5 text-slate-400" />
          <span className="font-mono text-[11px] text-slate-400">Ctrl+K</span>
        </button>
      </div>

      {/* Right: Embed API, Share, Dashboard & Auth */}
      <div className="flex items-center gap-2">
        <Link
          href="/docs"
          title="Public API & Student Embed SDK"
          className="studio-btn hidden h-8 items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-200 hover:border-emerald-400/50 hover:bg-emerald-500/20 sm:flex"
        >
          <Code2 className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Embed & API</span>
        </Link>

        <button
          type="button"
          onClick={handleShare}
          disabled={sharing}
          title={project.is_public ? "Public share active — click to copy link" : "Share read-only link"}
          className={`studio-btn hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium sm:flex ${
            project.is_public
              ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-200"
              : "border-white/[0.08] bg-[#1E293B]/50 text-slate-300 hover:border-white/[0.16] hover:text-white"
          }`}
        >
          {sharing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
          <span className="hidden lg:inline">{project.is_public ? "Shared" : "Share"}</span>
        </button>

        {user ? (
          <>
            <Link
              href="/dashboard"
              className="studio-btn flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#1E293B]/50 px-2.5 text-xs font-medium text-slate-200 hover:border-white/[0.16]"
            >
              <FolderKanban className="h-3.5 w-3.5 text-indigo-400" />
              <span className="hidden sm:inline">Projects</span>
            </Link>
            <div className="hidden items-center gap-2 rounded-lg border border-white/[0.08] bg-[#090D16]/70 px-2.5 py-1 text-xs text-slate-300 md:flex">
              <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span className="max-w-[110px] truncate font-medium">{user.name}</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="studio-btn flex h-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1E293B]/40 px-2 text-slate-400 hover:border-rose-400/30 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="studio-btn hidden h-8 items-center rounded-lg border border-white/[0.08] bg-[#1E293B]/50 px-2.5 text-xs font-medium text-slate-200 hover:border-white/[0.16] sm:inline-flex"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="studio-btn flex h-8 items-center gap-1.5 rounded-lg border border-violet-400/35 bg-gradient-to-r from-indigo-500/25 to-violet-500/25 px-3 text-xs font-semibold text-indigo-100 hover:border-indigo-400/60"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
              <span>Save .venv</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}


"use client";

import React, { useEffect, useState } from "react";
import { Command, FileCode2, Layers, Package, Play, Search, Share2 } from "lucide-react";

export interface PaletteAction {
  id: string;
  label: string;
  group: "Actions" | "Files" | "Navigation";
  shortcut?: string;
  icon: "run" | "file" | "pkg" | "tpl" | "share";
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  actions: PaletteAction[];
  onClose: () => void;
}

export function CommandPalette({ open, actions, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  if (!open) return null;

  const filtered = actions.filter((a) =>
    a.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  const renderIcon = (kind: PaletteAction["icon"]) => {
    switch (kind) {
      case "run":
        return <Play className="h-3.5 w-3.5 text-emerald-400" />;
      case "file":
        return <FileCode2 className="h-3.5 w-3.5 text-sky-400" />;
      case "pkg":
        return <Package className="h-3.5 w-3.5 text-indigo-400" />;
      case "tpl":
        return <Layers className="h-3.5 w-3.5 text-violet-400" />;
      case "share":
        return <Share2 className="h-3.5 w-3.5 text-slate-300" />;
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#090D16]/75 px-4 pt-24 backdrop-blur-[12px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0F172A]/95 shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && filtered[0]) {
                filtered[0].onSelect();
                onClose();
              }
            }}
            placeholder="Type a command or file name..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-72 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Command className="h-3.5 w-3.5" />
              No matching commands
            </div>
          ) : (
            filtered.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  action.onSelect();
                  onClose();
                }}
                className="studio-btn flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-slate-200 hover:bg-indigo-500/15 hover:text-white"
              >
                <span className="flex items-center gap-2.5">
                  {renderIcon(action.icon)}
                  <span>{action.label}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-500">{action.group}</span>
                  {action.shortcut && (
                    <kbd className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                      {action.shortcut}
                    </kbd>
                  )}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}


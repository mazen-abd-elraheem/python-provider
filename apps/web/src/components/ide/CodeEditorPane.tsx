"use client";

import React, { useState } from "react";
import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import { FileCode2, Play, X } from "lucide-react";
import type { ProjectFile } from "@/lib/types";
import { SkeletonBlock } from "@/components/ui/Skeleton";

interface CodeEditorPaneProps {
  files: ProjectFile[];
  openTabs: string[];
  activePath: string;
  entrypoint: string;
  dirtyPaths: Set<string>;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangeContent: (path: string, value: string) => void;
  onSetEntrypoint: (path: string) => Promise<void>;
  onSave: () => Promise<void>;
  onRun: () => void;
  onOpenCommandPalette: () => void;
}

const defineObsidianTheme: BeforeMount = (monaco) => {
  monaco.editor.defineTheme("pystudio-obsidian", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "64748B", fontStyle: "italic" },
      { token: "keyword", foreground: "A5B4FC", fontStyle: "bold" },
      { token: "string", foreground: "34D399" },
      { token: "number", foreground: "FBBF24" },
      { token: "type.identifier", foreground: "38BDF8" },
      { token: "identifier", foreground: "E2E8F0" },
    ],
    colors: {
      "editor.background": "#090D16",
      "editor.foreground": "#E2E8F0",
      "editor.lineHighlightBackground": "#0F172A99",
      "editor.selectionBackground": "#6366F138",
      "editorLineNumber.foreground": "#475569",
      "editorLineNumber.activeForeground": "#94A3B8",
      "editorCursor.foreground": "#818CF8",
      "editorGutter.background": "#090D16",
      "editorWidget.background": "#0F172A",
      "editorWidget.border": "#FFFFFF14",
      "editorSuggestWidget.background": "#0F172A",
      "editorSuggestWidget.border": "#FFFFFF14",
      "editorSuggestWidget.selectedBackground": "#6366F133",
    },
  });
};

export function CodeEditorPane({
  files,
  openTabs,
  activePath,
  entrypoint,
  dirtyPaths,
  onSelectTab,
  onCloseTab,
  onChangeContent,
  onSetEntrypoint,
  onSave,
  onRun,
  onOpenCommandPalette,
}: CodeEditorPaneProps) {
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const activeFile = files.find((f) => f.path === activePath) ?? files[0];

  const handleMount: OnMount = (editor, monaco) => {
    editor.onDidChangeCursorPosition((e) => {
      setCursor({ line: e.position.lineNumber, column: e.position.column });
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void onSave();
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRun();
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => {
      onOpenCommandPalette();
    });
  };

  const monacoLang = (file: ProjectFile | undefined) => {
    if (!file) return "python";
    if (file.path.endsWith(".py")) return "python";
    if (file.path.endsWith(".json")) return "json";
    if (file.path.endsWith(".md")) return "markdown";
    if (file.path.endsWith(".sql")) return "sql";
    if (file.path.endsWith(".html")) return "html";
    if (file.path.endsWith(".css")) return "css";
    return "plaintext";
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#090D16]">
      {/* Multi-File Tabs */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0F172A]/55 px-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {openTabs.map((tabPath) => {
            const active = tabPath === activeFile?.path;
            const dirty = dirtyPaths.has(tabPath);
            return (
              <div
                key={tabPath}
                className={`group flex h-8 shrink-0 items-center gap-2 rounded-lg border px-2.5 text-xs transition-colors ${
                  active
                    ? "border-white/[0.12] bg-[#090D16] text-slate-100 shadow-sm"
                    : "border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(tabPath)}
                  className="flex items-center gap-1.5 font-mono"
                >
                  <FileCode2
                    className={`h-3.5 w-3.5 ${
                      tabPath.endsWith(".py") ? "text-sky-400" : "text-slate-400"
                    }`}
                  />
                  <span>{tabPath}</span>
                  {dirty && (
                    <span
                      title="Unsaved changes"
                      className="h-1.5 w-1.5 rounded-full bg-amber-400"
                    />
                  )}
                </button>
                {openTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onCloseTab(tabPath)}
                    aria-label={`Close ${tabPath}`}
                    className="rounded p-0.5 text-slate-500 opacity-70 hover:bg-white/[0.08] hover:text-slate-200 group-hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {activeFile?.path.endsWith(".py") && activeFile.path !== entrypoint && (
          <button
            type="button"
            onClick={() => onSetEntrypoint(activeFile.path)}
            className="studio-btn ml-2 hidden shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#1E293B]/60 px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-indigo-400/40 hover:text-indigo-200 sm:flex"
          >
            <Play className="h-2.5 w-2.5 text-emerald-400" />
            Set Entrypoint
          </button>
        )}
      </div>

      {/* Monaco Editor Canvas */}
      <div className="relative min-h-0 flex-1">
        {activeFile ? (
          <Editor
            height="100%"
            path={activeFile.path}
            language={monacoLang(activeFile)}
            value={activeFile.content}
            theme="pystudio-obsidian"
            beforeMount={defineObsidianTheme}
            onMount={handleMount}
            onChange={(val) => onChangeContent(activeFile.path, val ?? "")}
            loading={
              <div className="flex h-full w-full flex-col gap-3 bg-[#090D16] p-6">
                <SkeletonBlock className="h-4 w-64" />
                <SkeletonBlock className="h-4 w-96" />
                <SkeletonBlock className="h-4 w-80" />
                <SkeletonBlock className="h-4 w-72" />
              </div>
            }
            options={{
              fontFamily: "var(--font-mono), JetBrains Mono, monospace",
              fontSize: 13.5,
              lineHeight: 22,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              smoothScrolling: true,
              cursorBlinking: "smooth",
              cursorSmoothCaretAnimation: "on",
              padding: { top: 16, bottom: 16 },
              tabSize: 4,
              automaticLayout: true,
              bracketPairColorization: { enabled: true },
              renderLineHighlight: "all",
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            Select a file from the Explorer to start editing.
          </div>
        )}
      </div>

      {/* Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#0F172A]/75 px-3 font-mono text-[11px] text-slate-400">
        <div className="flex items-center gap-3">
          <span>
            Ln {cursor.line}, Col {cursor.column}
          </span>
          <span className="hidden sm:inline">UTF-8</span>
          <span className="hidden uppercase sm:inline">{activeFile?.language || "python"}</span>
        </div>
        <div className="flex items-center gap-3">
          <span>Entry: {entrypoint}</span>
          <span className="hidden text-indigo-300 sm:inline">Ctrl+S Save · Ctrl+Enter Run</span>
        </div>
      </div>
    </div>
  );
}


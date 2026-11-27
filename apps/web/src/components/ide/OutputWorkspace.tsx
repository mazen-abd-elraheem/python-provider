"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  CornerDownLeft,
  Download,
  History,
  Maximize2,
  RefreshCw,
  Terminal,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { ExecutionRun, RichOutputItem } from "@/lib/types";

export type OutputTab = "console" | "plots" | "terminal" | "history";

export interface ConsoleLine {
  id: string;
  stream: "stdout" | "stderr" | "system";
  text: string;
}

interface OutputWorkspaceProps {
  activeTab: OutputTab;
  onTabChange: (tab: OutputTab) => void;
  consoleLines: ConsoleLine[];
  richOutputs: RichOutputItem[];
  runs: ExecutionRun[];
  isRunning: boolean;
  lastRunMeta: { status: string; exit_code: number | null; duration_ms: number | null } | null;
  onClearConsole: () => void;
  onSendStdin: (text: string) => void;
  terminalLines: string[];
  terminalConnected: boolean;
  onConnectTerminal: () => void;
  onSendTerminalInput: (cmd: string) => void;
  onClearTerminal: () => void;
}

export function OutputWorkspace({
  activeTab,
  onTabChange,
  consoleLines,
  richOutputs,
  runs,
  isRunning,
  lastRunMeta,
  onClearConsole,
  onSendStdin,
  terminalLines,
  terminalConnected,
  onConnectTerminal,
  onSendTerminalInput,
  onClearTerminal,
}: OutputWorkspaceProps) {
  const [stdinValue, setStdinValue] = useState("");
  const [termValue, setTermValue] = useState("");
  const [termHistory, setTermHistory] = useState<string[]>([]);
  const [termHistIdx, setTermHistIdx] = useState(-1);
  const [lightboxImg, setLightboxImg] = useState<{ src: string; title: string } | null>(null);
  const consoleEndRef = useRef<HTMLDivElement>(null);
  const termEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [consoleLines.length]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [terminalLines.length]);

  const handleStdinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSendStdin(stdinValue + "\n");
    setStdinValue("");
  };

  const handleTermSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = termValue;
    onSendTerminalInput(cmd + "\n");
    if (cmd.trim()) {
      setTermHistory((prev) => [cmd, ...prev.slice(0, 40)]);
    }
    setTermValue("");
    setTermHistIdx(-1);
  };

  const tabs: { key: OutputTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: "console", label: "Console", icon: <Terminal className="h-3.5 w-3.5" /> },
    {
      key: "plots",
      label: "Plots & Data",
      icon: <BarChart3 className="h-3.5 w-3.5" />,
      badge: richOutputs.length,
    },
    { key: "terminal", label: "REPL Shell", icon: <Activity className="h-3.5 w-3.5" /> },
    { key: "history", label: "History", icon: <History className="h-3.5 w-3.5" />, badge: runs.length },
  ];

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#0F172A]/55 backdrop-blur-[12px]">
      {/* Tab Header */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/[0.08] px-2 sm:px-3">
        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  onTabChange(tab.key);
                  if (tab.key === "terminal" && !terminalConnected) {
                    onConnectTerminal();
                  }
                }}
                className={`studio-btn flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium ${
                  active
                    ? "border-indigo-400/35 bg-indigo-500/15 text-indigo-100"
                    : "border-transparent text-slate-400 hover:bg-white/[0.05] hover:text-slate-200"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className="rounded-full bg-indigo-500/25 px-1.5 py-0.2 font-mono text-[10px] text-indigo-200">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {lastRunMeta && activeTab === "console" && (
            <div
              className={`hidden items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] sm:flex ${
                isRunning
                  ? "border-indigo-400/35 bg-indigo-500/15 text-indigo-200"
                  : lastRunMeta.exit_code === 0
                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-400/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              {isRunning ? (
                <span>Running...</span>
              ) : (
                <>
                  {lastRunMeta.exit_code === 0 ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <XCircle className="h-3 w-3" />
                  )}
                  <span>
                    exit {lastRunMeta.exit_code ?? "?"}
                    {lastRunMeta.duration_ms !== null ? ` · ${lastRunMeta.duration_ms}ms` : ""}
                  </span>
                </>
              )}
            </div>
          )}

          {activeTab === "console" && (
            <button
              type="button"
              onClick={onClearConsole}
              title="Clear console"
              className="studio-btn rounded-md p-1 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}

          {activeTab === "terminal" && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onConnectTerminal}
                title="Reconnect Python REPL"
                className="studio-btn rounded-md p-1 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onClearTerminal}
                title="Clear shell output"
                className="studio-btn rounded-md p-1 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* CONSOLE TAB */}
      {activeTab === "console" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto bg-[#090D16]/75 p-4 font-mono text-xs leading-relaxed">
            {consoleLines.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
                <Terminal className="mb-2 h-6 w-6 text-slate-600" />
                <p className="text-xs font-medium text-slate-400">Ready to execute Python 3.12</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Press <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5">Ctrl+Enter</kbd> or
                  click <span className="text-indigo-300">Run</span> to stream stdout, stderr, and
                  charts.
                </p>
              </div>
            ) : (
              <div className="space-y-0.5 whitespace-pre-wrap break-words">
                {consoleLines.map((line) => (
                  <span
                    key={line.id}
                    className={
                      line.stream === "stderr"
                        ? "block rounded bg-rose-500/10 px-1.5 py-0.5 text-rose-300"
                        : line.stream === "system"
                        ? "block py-0.5 text-indigo-300/90"
                        : "text-slate-200"
                    }
                  >
                    {line.text}
                  </span>
                ))}
                <div ref={consoleEndRef} />
              </div>
            )}
          </div>

          {/* Interactive stdin bar */}
          <form
            onSubmit={handleStdinSubmit}
            className="flex shrink-0 items-center gap-2 border-t border-white/[0.08] bg-[#0F172A]/90 px-3 py-2"
          >
            <span className="font-mono text-xs text-indigo-400">stdin ›</span>
            <input
              value={stdinValue}
              onChange={(e) => setStdinValue(e.target.value)}
              disabled={!isRunning}
              placeholder={
                isRunning
                  ? "Type input for input() prompt and press Enter..."
                  : "Interactive stdin unlocks while script is running"
              }
              className="studio-input h-8 min-w-0 flex-1 rounded-lg px-2.5 font-mono text-xs"
            />
            <button
              type="submit"
              disabled={!isRunning}
              className="studio-btn flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1E293B] px-2.5 text-xs font-medium text-slate-200 hover:border-indigo-400/40"
            >
              <span>Send</span>
              <CornerDownLeft className="h-3 w-3" />
            </button>
          </form>
        </div>
      )}

      {/* PLOTS & DATA TAB */}
      {activeTab === "plots" && (
        <div className="flex-1 overflow-y-auto p-4">
          {richOutputs.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
              <BarChart3 className="mb-2 h-6 w-6 text-slate-600" />
              <p className="text-xs font-medium text-slate-400">No charts or DataFrames captured yet</p>
              <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-slate-500">
                Call <code className="text-slate-300">plt.show()</code> in Matplotlib or{" "}
                <code className="text-slate-300">display(df)</code> on a Pandas DataFrame to inspect
                high-DPI visuals here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {richOutputs.map((item) => {
                if (item.type === "image" && item.data_url) {
                  return (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#090D16]/90 shadow-lg"
                    >
                      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
                        <span className="text-xs font-medium text-slate-200">{item.title}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImg({ src: item.data_url!, title: item.title })
                            }
                            title="Expand chart"
                            className="studio-btn rounded-md p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-white"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={item.data_url}
                            download={item.filename || "plot.png"}
                            title="Download PNG"
                            className="studio-btn rounded-md p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-white"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                      <div className="p-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.data_url}
                          alt={item.title}
                          className="mx-auto max-h-[380px] w-auto rounded-lg object-contain"
                        />
                      </div>
                    </div>
                  );
                }

                if (item.type === "table") {
                  return (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#090D16]/90"
                    >
                      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
                        <span className="text-xs font-medium text-slate-200">{item.title}</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {item.total_rows} rows
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left font-mono text-xs">
                          <thead>
                            <tr className="border-b border-white/[0.08] bg-[#0F172A] text-slate-300">
                              {item.columns.map((col) => (
                                <th key={col} className="px-3 py-2 font-semibold">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {item.rows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className="border-b border-white/[0.04] text-slate-300 hover:bg-white/[0.03]"
                              >
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-1.5 whitespace-nowrap">
                                    {String(cell ?? "")}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                }

                return null;
              })}
            </div>
          )}
        </div>
      )}

      {/* TERMINAL / REPL TAB */}
      {activeTab === "terminal" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#090D16]/50 px-3 py-1.5 text-[11px]">
            <span className="flex items-center gap-1.5 font-mono text-slate-400">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  terminalConnected ? "bg-emerald-400" : "bg-slate-500"
                }`}
              />
              {terminalConnected ? "Interactive Python REPL connected" : "Disconnected"}
            </span>
            {!terminalConnected && (
              <button
                type="button"
                onClick={onConnectTerminal}
                className="studio-btn rounded bg-indigo-500/20 px-2 py-0.5 text-indigo-200 hover:bg-indigo-500/30"
              >
                Connect REPL
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto bg-[#090D16]/85 p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
            {terminalLines.length === 0 ? (
              <span className="text-slate-500">Connecting to Python REPL...</span>
            ) : (
              terminalLines.map((chunk, i) => <span key={i}>{chunk}</span>)
            )}
            <div ref={termEndRef} />
          </div>

          <form
            onSubmit={handleTermSubmit}
            className="flex shrink-0 items-center gap-2 border-t border-white/[0.08] bg-[#0F172A]/90 px-3 py-2"
          >
            <span className="font-mono text-xs text-emerald-400">&gt;&gt;&gt;</span>
            <input
              value={termValue}
              onChange={(e) => setTermValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && termHistory.length > 0) {
                  e.preventDefault();
                  const next = Math.min(termHistIdx + 1, termHistory.length - 1);
                  setTermHistIdx(next);
                  setTermValue(termHistory[next]);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  const next = termHistIdx - 1;
                  if (next < 0) {
                    setTermHistIdx(-1);
                    setTermValue("");
                  } else {
                    setTermHistIdx(next);
                    setTermValue(termHistory[next]);
                  }
                }
              }}
              disabled={!terminalConnected}
              placeholder="Run Python expression e.g. import numpy as np; np.__version__"
              className="studio-input h-8 min-w-0 flex-1 rounded-lg px-2.5 font-mono text-xs"
            />
            <button
              type="submit"
              disabled={!terminalConnected}
              className="studio-btn flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1E293B] px-2.5 text-xs font-medium text-slate-200"
            >
              Execute
            </button>
          </form>
        </div>
      )}

      {/* HISTORY TAB */}
      {activeTab === "history" && (
        <div className="flex-1 overflow-y-auto p-4">
          {runs.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
              <Clock className="mb-2 h-6 w-6 text-slate-600" />
              <p className="text-xs font-medium text-slate-400">No execution history recorded yet</p>
              <p className="mt-1 text-[11px] text-slate-500">
                Every run is logged in MySQL with duration, exit code, and output excerpt.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {runs.map((run) => (
                <div
                  key={run.run_uid}
                  className="rounded-xl border border-white/[0.08] bg-[#090D16]/80 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          run.status === "completed"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : run.status === "running"
                            ? "bg-indigo-500/20 text-indigo-200"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {run.status}
                      </span>
                      <span className="font-mono text-xs text-slate-200">{run.entrypoint}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {run.duration_ms !== null ? `${run.duration_ms} ms` : "—"} · exit{" "}
                      {run.exit_code ?? "—"}
                    </span>
                  </div>
                  {(run.stdout_excerpt || run.stderr_excerpt) && (
                    <pre className="mt-2 max-h-24 overflow-y-auto rounded-lg bg-[#0F172A]/80 p-2 font-mono text-[11px] text-slate-300 whitespace-pre-wrap">
                      {(run.stdout_excerpt || run.stderr_excerpt || "").trim()}
                    </pre>
                  )}
                  <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-500">
                    <span>run:{run.run_uid.slice(0, 10)}</span>
                    <span>{run.created_at}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Lightbox Modal for Matplotlib Plots */}
      {lightboxImg && (
        <div
          onClick={() => setLightboxImg(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[12px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0F172A] p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">{lightboxImg.title}</h3>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                className="studio-btn rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImg.src}
              alt={lightboxImg.title}
              className="max-h-[76vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </section>
  );
}


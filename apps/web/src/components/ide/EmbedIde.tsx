"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import {
  BarChart3,
  Box,
  CheckCircle2,
  CornerDownLeft,
  Download,
  Loader2,
  Package,
  Play,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { api, RUNNER_WS_URL } from "@/lib/api";
import type { PackageEntry, RichOutputItem } from "@/lib/types";
import { SkeletonBlock } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import type { ConsoleLine } from "./OutputWorkspace";

const DEFAULT_STUDENT_CODE = `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 2 * np.pi, 200)
y = np.sin(x) * np.exp(-0.15 * x)

print("Sample values:", np.round(y[:5], 4))

plt.style.use("dark_background")
fig, ax = plt.subplots(figsize=(7.5, 3.8), dpi=130)
fig.patch.set_facecolor("#090D16")
ax.set_facecolor("#0F172A")
ax.plot(x, y, color="#34D399", linewidth=2.2)
ax.set_title("Damped Sine Wave (Public Python 3.12)", color="#F8FAFC")
ax.grid(color="#1E293B", linestyle="--", linewidth=0.7)
plt.tight_layout()
plt.show()
`;

function decodeB64Utf8(b64: string): string {
  const padded = b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

const defineEmbedTheme: BeforeMount = (monaco) => {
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
      "editor.selectionBackground": "#10B98138",
      "editorLineNumber.foreground": "#475569",
      "editorLineNumber.activeForeground": "#94A3B8",
      "editorCursor.foreground": "#34D399",
      "editorGutter.background": "#090D16",
    },
  });
};

export function EmbedIde() {
  const params = useSearchParams();
  const { pushToast } = useToast();

  const initialTitle = params.get("title") || "Try it Yourself — Python 3.12";
  const initialPackagesParam = params.get("packages") || "";
  const hidePackages = params.get("hidePackages") === "1";
  const initialAutorun = params.get("autorun") === "1";

  const initialCode = React.useMemo(() => {
    const b64 = params.get("b64");
    if (b64) {
      try {
        return decodeB64Utf8(b64);
      } catch {
        // fallback below
      }
    }
    return params.get("code") || DEFAULT_STUDENT_CODE;
  }, [params]);

  const [title, setTitle] = useState(initialTitle);
  const [starterCode, setStarterCode] = useState(initialCode);
  const [code, setCode] = useState(initialCode);
  const [requiredPackages, setRequiredPackages] = useState<string[]>(
    initialPackagesParam
      ? initialPackagesParam.split(",").map((s) => s.trim()).filter(Boolean)
      : []
  );

  // Output state
  const [activeTab, setActiveTab] = useState<"console" | "plots" | "packages">("console");
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([]);
  const [richOutputs, setRichOutputs] = useState<RichOutputItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [runMeta, setRunMeta] = useState<{ status: string; exit_code: number | null; duration_ms: number | null } | null>(null);
  const [stdinText, setStdinText] = useState("");

  // Public Shared Environment Packages
  const [publicPackages, setPublicPackages] = useState<PackageEntry[]>([]);
  const [pkgInput, setPkgInput] = useState("");
  const [installingPkg, setInstallingPkg] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const codeRef = useRef(code);
  const packagesRef = useRef(requiredPackages);
  const autoRanRef = useRef(false);
  const consoleEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    codeRef.current = code;
  }, [code]);

  useEffect(() => {
    packagesRef.current = requiredPackages;
  }, [requiredPackages]);

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [consoleLines.length]);

  const refreshPublicPackages = useCallback(async () => {
    try {
      const res = await api.publicPackages();
      setPublicPackages(res.packages);
    } catch {
      // ignore if runner offline
    }
  }, []);

  useEffect(() => {
    void refreshPublicPackages();
  }, [refreshPublicPackages]);

  const appendConsole = useCallback((stream: ConsoleLine["stream"], text: string) => {
    setConsoleLines((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.stream === stream && stream !== "system") {
        const updated = [...prev];
        updated[updated.length - 1] = { ...last, text: last.text + text };
        return updated;
      }
      return [
        ...prev,
        { id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, stream, text },
      ];
    });
  }, []);

  const handleRun = useCallback(
    (codeOverride?: string, packagesOverride?: string[]) => {
      if (isRunning) return;
      wsRef.current?.close();

      const targetCode = codeOverride ?? codeRef.current;
      const targetPackages = packagesOverride ?? packagesRef.current;

      setConsoleLines([]);
      setRichOutputs([]);
      setIsRunning(true);
      setRunMeta({ status: "running", exit_code: null, duration_ms: null });
      setActiveTab("console");

      const ws = new WebSocket(`${RUNNER_WS_URL}/ws/public/run`);
      wsRef.current = ws;

      let outAccum = "";
      let errAccum = "";
      const richAccum: RichOutputItem[] = [];

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            code: targetCode,
            entrypoint: "main.py",
            packages: targetPackages.length > 0 ? targetPackages : undefined,
          })
        );
      };

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === "stdout") {
          const chunk = String(msg.data ?? "");
          outAccum += chunk;
          appendConsole("stdout", chunk);
        } else if (msg.type === "stderr") {
          const chunk = String(msg.data ?? "");
          errAccum += chunk;
          appendConsole("stderr", chunk);
        } else if (msg.type === "rich_output" && msg.item) {
          const item = msg.item as RichOutputItem;
          richAccum.push(item);
          setRichOutputs((prev) => [...prev, item]);
          setActiveTab("plots");
        } else if (msg.type === "exit") {
          setIsRunning(false);
          setRunMeta({
            status: msg.status,
            exit_code: msg.exit_code,
            duration_ms: msg.duration_ms,
          });
          if (window.parent !== window) {
            window.parent.postMessage(
              {
                source: "pystudio-embed",
                type: "pystudio:result",
                status: msg.status,
                exit_code: msg.exit_code,
                duration_ms: msg.duration_ms,
                stdout: outAccum,
                stderr: errAccum,
                rich_outputs: richAccum,
              },
              "*"
            );
          }
          if (targetPackages.length > 0) {
            void refreshPublicPackages();
          }
        }
      };

      ws.onerror = () => {
        setIsRunning(false);
        appendConsole("stderr", "[Connection error] Unable to reach Public Python Runner.\n");
      };

      ws.onclose = () => {
        setIsRunning(false);
      };
    },
    [appendConsole, isRunning, refreshPublicPackages]
  );

  // Listen for postMessage from host page & notify ready
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "pystudio:setCode" && typeof data.code === "string") {
        setStarterCode(data.code);
        setCode(data.code);
        if (typeof data.title === "string") setTitle(data.title);
        const pkgs = Array.isArray(data.packages) ? data.packages : [];
        setRequiredPackages(pkgs);
        if (data.autorun) {
          setTimeout(() => handleRun(data.code, pkgs), 50);
        }
      }
    };
    window.addEventListener("message", onMessage);
    if (window.parent !== window) {
      window.parent.postMessage({ source: "pystudio-embed", type: "pystudio:ready" }, "*");
    }
    return () => {
      window.removeEventListener("message", onMessage);
      wsRef.current?.close();
    };
  }, [handleRun]);

  useEffect(() => {
    if (initialAutorun && !autoRanRef.current) {
      autoRanRef.current = true;
      handleRun(initialCode, requiredPackages);
    }
  }, [handleRun, initialAutorun, initialCode, requiredPackages]);

  const handleStop = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "stop" }));
    }
  };

  const handleSendStdin = (e: React.FormEvent) => {
    e.preventDefault();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      appendConsole("system", stdinText + "\n");
      wsRef.current.send(JSON.stringify({ type: "stdin", data: stdinText + "\n" }));
      setStdinText("");
    }
  };

  const handleInstallPublicPkg = async (e: React.FormEvent) => {
    e.preventDefault();
    const specs = pkgInput.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
    if (!specs.length) return;
    setInstallingPkg(true);
    try {
      const res = await api.publicInstallPackages(specs);
      setPublicPackages(res.packages);
      setPkgInput("");
      pushToast(`Installed ${specs.join(", ")} in Public Env`, {
        description: "Now cached for all students across runs.",
        variant: "success",
      });
    } catch (err) {
      pushToast("Install failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    } finally {
      setInstallingPkg(false);
    }
  };

  const handleMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      handleRun();
    });
  };

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#090D16] text-slate-100">
      {/* Compact Student Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0F172A]/90 px-3 backdrop-blur-[12px]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-emerald-500 to-teal-500 text-[11px] font-bold text-white">
            Py
          </span>
          <span className="truncate text-xs font-semibold text-slate-100 sm:text-sm">
            {title}
          </span>
          <span className="hidden rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300 sm:inline-flex">
            Public Env · {publicPackages.length} libs
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setCode(starterCode);
              pushToast("Reset to starter code", { variant: "info" });
            }}
            title="Reset code"
            className="studio-btn flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1E293B]/60 px-2.5 text-xs text-slate-300 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          {!hidePackages && (
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === "packages" ? "console" : "packages")}
              className={`studio-btn flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs ${
                activeTab === "packages"
                  ? "border-indigo-400/40 bg-indigo-500/20 text-indigo-100"
                  : "border-white/[0.08] bg-[#1E293B]/60 text-slate-300 hover:text-white"
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Libraries</span>
            </button>
          )}

          {isRunning ? (
            <button
              type="button"
              onClick={handleStop}
              className="studio-btn flex h-8 items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/20 px-3.5 text-xs font-semibold text-rose-200"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleRun()}
              className="studio-btn flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-500"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Run »
            </button>
          )}
        </div>
      </header>

      {/* Split Editor + Output */}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <div className="min-h-[240px] min-w-0 flex-1 border-b border-white/[0.08] md:border-b-0 md:border-r">
          <Editor
            height="100%"
            language="python"
            value={code}
            onChange={(val) => setCode(val ?? "")}
            theme="pystudio-obsidian"
            beforeMount={defineEmbedTheme}
            onMount={handleMount}
            loading={
              <div className="space-y-2 p-4">
                <SkeletonBlock className="h-4 w-48" />
                <SkeletonBlock className="h-4 w-72" />
              </div>
            }
            options={{
              fontFamily: "var(--font-mono), JetBrains Mono, monospace",
              fontSize: 13.5,
              lineHeight: 22,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              padding: { top: 14, bottom: 14 },
              automaticLayout: true,
            }}
          />
        </div>

        {/* Output Pane */}
        <section className="flex h-[45%] min-h-0 w-full shrink-0 flex-col bg-[#0F172A]/60 md:h-full md:w-[46%]">
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/[0.08] px-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("console")}
                className={`studio-btn flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ${
                  activeTab === "console"
                    ? "bg-emerald-500/15 text-emerald-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Terminal className="h-3.5 w-3.5" />
                Result
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("plots")}
                className={`studio-btn flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ${
                  activeTab === "plots"
                    ? "bg-emerald-500/15 text-emerald-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Plots
                {richOutputs.length > 0 && (
                  <span className="rounded-full bg-emerald-500/25 px-1.5 font-mono text-[10px]">
                    {richOutputs.length}
                  </span>
                )}
              </button>
              {!hidePackages && (
                <button
                  type="button"
                  onClick={() => setActiveTab("packages")}
                  className={`studio-btn flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ${
                    activeTab === "packages"
                      ? "bg-indigo-500/15 text-indigo-200"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Package className="h-3.5 w-3.5" />
                  Packages
                </button>
              )}
            </div>

            {runMeta && activeTab === "console" && (
              <span
                className={`flex items-center gap-1 font-mono text-[10px] ${
                  isRunning
                    ? "text-indigo-300"
                    : runMeta.exit_code === 0
                    ? "text-emerald-300"
                    : "text-rose-300"
                }`}
              >
                {isRunning ? (
                  "Running..."
                ) : runMeta.exit_code === 0 ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" /> {runMeta.duration_ms}ms
                  </>
                ) : (
                  <>
                    <XCircle className="h-3 w-3" /> exit {runMeta.exit_code}
                  </>
                )}
              </span>
            )}
          </div>

          {activeTab === "console" && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 overflow-y-auto bg-[#090D16]/80 p-3.5 font-mono text-xs leading-relaxed">
                {consoleLines.length === 0 ? (
                  <p className="text-slate-500">
                    Click <strong className="text-emerald-300">Run »</strong> or press{" "}
                    <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5">Ctrl+Enter</kbd> to
                    execute Python in the shared public environment.
                  </p>
                ) : (
                  <div className="space-y-0.5 whitespace-pre-wrap break-words">
                    {consoleLines.map((line) => (
                      <span
                        key={line.id}
                        className={
                          line.stream === "stderr"
                            ? "block rounded bg-rose-500/10 px-1.5 py-0.5 text-rose-300"
                            : line.stream === "system"
                            ? "block text-emerald-300"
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

              <form
                onSubmit={handleSendStdin}
                className="flex shrink-0 items-center gap-2 border-t border-white/[0.08] bg-[#0F172A] px-3 py-2"
              >
                <span className="font-mono text-xs text-emerald-400">stdin ›</span>
                <input
                  value={stdinText}
                  onChange={(e) => setStdinText(e.target.value)}
                  disabled={!isRunning}
                  placeholder={isRunning ? "Send input()..." : "Unlocks while running"}
                  className="studio-input h-7 min-w-0 flex-1 rounded-lg px-2 font-mono text-xs"
                />
                <button
                  type="submit"
                  disabled={!isRunning}
                  className="studio-btn flex h-7 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1E293B] px-2 text-xs text-slate-200"
                >
                  <CornerDownLeft className="h-3 w-3" />
                </button>
              </form>
            </div>
          )}

          {activeTab === "plots" && (
            <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
              {richOutputs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Charts (`plt.show()`) and DataFrames (`display(df)`) appear here.
                </p>
              ) : (
                richOutputs.map((item) =>
                  item.type === "image" && item.data_url ? (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#090D16] p-2.5"
                    >
                      <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
                        <span>{item.title}</span>
                        <a
                          href={item.data_url}
                          download={item.filename || "plot.png"}
                          className="text-slate-400 hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.data_url} alt={item.title} className="w-full rounded-lg" />
                    </div>
                  ) : item.type === "table" ? (
                    <div
                      key={item.id}
                      className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#090D16] p-2.5"
                    >
                      <p className="mb-1.5 text-xs font-medium text-slate-200">{item.title}</p>
                      <table className="w-full font-mono text-xs text-slate-300">
                        <thead>
                          <tr className="border-b border-white/[0.08]">
                            {item.columns.map((c) => (
                              <th key={c} className="px-2 py-1 text-left">
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {item.rows.map((r, i) => (
                            <tr key={i} className="border-b border-white/[0.04]">
                              {r.map((cell, j) => (
                                <td key={j} className="px-2 py-1">
                                  {String(cell ?? "")}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null
                )
              )}
            </div>
          )}

          {activeTab === "packages" && !hidePackages && (
            <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
              <p className="text-xs leading-relaxed text-slate-400">
                Packages installed here live in the <strong className="text-slate-200">Public Shared Environment</strong> and persist across all students and embedded pages without login.
              </p>
              <form onSubmit={handleInstallPublicPkg} className="flex gap-1.5">
                <input
                  value={pkgInput}
                  onChange={(e) => setPkgInput(e.target.value)}
                  disabled={installingPkg}
                  placeholder="Install once (e.g. rich, sympy)"
                  className="studio-input h-8 min-w-0 flex-1 rounded-lg px-2.5 font-mono text-xs"
                />
                <button
                  type="submit"
                  disabled={installingPkg || !pkgInput.trim()}
                  className="studio-btn flex h-8 items-center gap-1 rounded-lg bg-indigo-500 px-3 text-xs font-semibold text-white"
                >
                  {installingPkg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Install"}
                </button>
              </form>

              <div className="space-y-1">
                {publicPackages.map((pkg) => (
                  <div
                    key={pkg.name}
                    className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#090D16]/70 px-2.5 py-1.5 text-xs"
                  >
                    <span className="flex items-center gap-2 font-mono text-slate-200">
                      <Box className="h-3.5 w-3.5 text-emerald-400" />
                      {pkg.name}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-500">{pkg.version}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await api.publicUninstallPackage(pkg.name);
                            setPublicPackages(res.packages);
                            pushToast(`Removed ${pkg.name}`, { variant: "info" });
                          } catch (err) {
                            pushToast("Uninstall failed", {
                              description: err instanceof Error ? err.message : undefined,
                              variant: "error",
                            });
                          }
                        }}
                        className="text-slate-500 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}


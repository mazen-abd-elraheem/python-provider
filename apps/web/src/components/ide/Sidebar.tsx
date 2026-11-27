"use client";

import React, { useRef, useState } from "react";
import {
  Box,
  CheckCircle2,
  Database,
  FileCode2,
  FilePlus2,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  Package,
  Pencil,
  PlayCircle,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import type { PackagesResponse, ProjectDetail, TemplateSummary } from "@/lib/types";
import { SkeletonBlock } from "@/components/ui/Skeleton";

export type SidebarTab = "files" | "packages" | "templates";

interface SidebarProps {
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  project: ProjectDetail;
  activeFilePath: string;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string) => Promise<void>;
  onRenameFile: (oldPath: string, newPath: string) => Promise<void>;
  onDeleteFile: (path: string) => Promise<void>;
  onUploadFile: (path: string, content: string) => Promise<void>;
  packagesData: PackagesResponse | null;
  packagesLoading: boolean;
  installingPkg: boolean;
  pipLog: string;
  onInstallPackages: (pkgs: string[]) => Promise<void>;
  onUninstallPackage: (pkg: string) => Promise<void>;
  onSyncRequirements: () => Promise<void>;
  templates: TemplateSummary[];
  onApplyTemplate: (templateKey: string) => Promise<void>;
}

const QUICK_PACKAGES = ["rich", "httpx", "pydantic", "sympy", "faker", "beautifulsoup4"];

export function Sidebar({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapse,
  project,
  activeFilePath,
  onSelectFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onUploadFile,
  packagesData,
  packagesLoading,
  installingPkg,
  pipLog,
  onInstallPackages,
  onUninstallPackage,
  onSyncRequirements,
  templates,
  onApplyTemplate,
}: SidebarProps) {
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [pkgInput, setPkgInput] = useState("");
  const [showBasePkgs, setShowBasePkgs] = useState(false);
  const [applyingTpl, setApplyingTpl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFileName.trim();
    if (!cleaned) return;
    await onCreateFile(cleaned);
    setNewFileName("");
    setCreatingFile(false);
  };

  const handleRenameSubmit = async (oldPath: string) => {
    const cleaned = renameDraft.trim();
    setRenamingPath(null);
    if (cleaned && cleaned !== oldPath) {
      await onRenameFile(oldPath, cleaned);
    }
  };

  const handleUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    await onUploadFile(file.name, text);
    e.target.value = "";
  };

  const handlePkgInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    const specs = pkgInput
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!specs.length) return;
    await onInstallPackages(specs);
    setPkgInput("");
  };

  const railButtons: { key: SidebarTab; icon: React.ReactNode; label: string }[] = [
    { key: "files", icon: <FolderOpen className="h-4 w-4" />, label: "Explorer" },
    { key: "packages", icon: <Package className="h-4 w-4" />, label: "Packages (.venv)" },
    { key: "templates", icon: <Layers className="h-4 w-4" />, label: "Templates" },
  ];

  return (
    <aside className="flex h-full shrink-0 border-r border-white/[0.08] bg-[#0F172A]/75 backdrop-blur-[12px]">
      {/* Activity Rail */}
      <div className="flex w-12 shrink-0 flex-col items-center gap-2 border-r border-white/[0.08] py-3">
        {railButtons.map((btn) => {
          const isActive = !collapsed && activeTab === btn.key;
          return (
            <button
              key={btn.key}
              type="button"
              title={btn.label}
              onClick={() => {
                if (activeTab === btn.key) {
                  onToggleCollapse();
                } else {
                  onTabChange(btn.key);
                  if (collapsed) onToggleCollapse();
                }
              }}
              className={`studio-btn relative flex h-9 w-9 items-center justify-center rounded-xl border ${
                isActive
                  ? "border-indigo-400/40 bg-indigo-500/20 text-indigo-200"
                  : "border-transparent text-slate-400 hover:border-white/[0.08] hover:bg-white/[0.05] hover:text-slate-100"
              }`}
            >
              {btn.icon}
              {btn.key === "packages" && (packagesData?.project_packages?.length ?? 0) > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-500 px-1 font-mono text-[9px] font-bold text-white">
                  {packagesData?.project_packages.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Collapsible Panel */}
      {!collapsed && (
        <div className="flex h-full w-64 flex-col overflow-hidden sm:w-72">
          {/* FILES PANEL */}
          {activeTab === "files" && (
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Workspace Files
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCreatingFile((v) => !v)}
                    title="New file"
                    className="studio-btn rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Upload file (.py, .csv, .txt, .json)"
                    className="studio-btn rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
                  >
                    <Upload className="h-3.5 w-3.5" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".py,.txt,.csv,.json,.md,.yaml,.yml"
                    onChange={handleUploadChange}
                    className="hidden"
                  />
                </div>
              </div>

              {creatingFile && (
                <form onSubmit={handleCreateSubmit} className="border-b border-white/[0.08] p-2.5">
                  <input
                    autoFocus
                    placeholder="e.g. helpers.py or data.csv"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setCreatingFile(false);
                    }}
                    className="studio-input h-8 w-full rounded-lg px-2.5 font-mono text-xs"
                  />
                </form>
              )}

              <div className="flex-1 overflow-y-auto p-2">
                <div className="space-y-0.5">
                  {project.files.map((file) => {
                    const selected = file.path === activeFilePath;
                    const isEntry = file.path === project.entrypoint;
                    const isPy = file.path.endsWith(".py");

                    if (renamingPath === file.path) {
                      return (
                        <input
                          key={file.path}
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => handleRenameSubmit(file.path)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenameSubmit(file.path);
                            if (e.key === "Escape") setRenamingPath(null);
                          }}
                          className="studio-input h-8 w-full rounded-lg px-2 font-mono text-xs"
                        />
                      );
                    }

                    return (
                      <div
                        key={file.path}
                        className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                          selected
                            ? "border border-indigo-400/25 bg-indigo-500/15 text-indigo-100"
                            : "border border-transparent text-slate-300 hover:bg-white/[0.05] hover:text-white"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectFile(file.path)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          {isPy ? (
                            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <span className="truncate font-mono">{file.path}</span>
                          {isEntry && (
                            <span
                              title="Active entrypoint"
                              className="shrink-0 rounded bg-emerald-500/20 px-1 py-0.5 font-mono text-[9px] font-semibold text-emerald-300"
                            >
                              RUN
                            </span>
                          )}
                        </button>
                        <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingPath(file.path);
                              setRenameDraft(file.path);
                            }}
                            title="Rename"
                            className="rounded p-1 text-slate-400 hover:bg-white/[0.08] hover:text-white"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          {project.files.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onDeleteFile(file.path)}
                              title="Delete"
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-white/[0.08] px-4 py-2.5 text-[11px] text-slate-400">
                <div className="flex items-center justify-between font-mono">
                  <span>{project.files.length} files</span>
                  <span>
                    {Math.max(
                      1,
                      Math.round(
                        project.files.reduce((acc, f) => acc + (f.size_bytes || f.content.length), 0) /
                          1024
                      )
                    )}{" "}
                    KB
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* PACKAGES PANEL */}
          {activeTab === "packages" && (
            <div className="flex h-full flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Python .venv Packages
                </span>
                {!project.is_guest && (
                  <button
                    type="button"
                    onClick={onSyncRequirements}
                    disabled={installingPkg}
                    title="Sync requirements.txt"
                    className="studio-btn flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#1E293B]/60 px-2 py-1 font-mono text-[10px] text-slate-300 hover:text-white"
                  >
                    <RefreshCw className={`h-3 w-3 ${installingPkg ? "animate-spin" : ""}`} />
                    Sync
                  </button>
                )}
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
                {/* Shared Wheel Cache Telemetry */}
                {packagesData?.cache_stats && (
                  <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#090D16]/75 px-3 py-2 text-[11px]">
                    <div className="flex items-center gap-2 text-slate-300">
                      <Database className="h-3.5 w-3.5 text-indigo-400" />
                      <span>Shared pip cache</span>
                    </div>
                    <span className="font-mono text-indigo-300">
                      {packagesData.cache_stats.files} wheels · {packagesData.cache_stats.size_mb} MB
                    </span>
                  </div>
                )}

                {project.is_guest && (
                  <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                      Public Shared Environment
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                      No login needed. Packages installed here persist once and are shared across
                      all students and embedded pages.
                    </p>
                  </div>
                )}

                <form onSubmit={handlePkgInstall} className="space-y-2">
                  <div className="flex gap-1.5">
                    <input
                      value={pkgInput}
                      onChange={(e) => setPkgInput(e.target.value)}
                      placeholder="pip install e.g. rich or sympy"
                      disabled={installingPkg}
                      className="studio-input h-8 min-w-0 flex-1 rounded-lg px-2.5 font-mono text-xs"
                    />
                    <button
                      type="submit"
                      disabled={installingPkg || !pkgInput.trim()}
                      className="studio-btn flex h-8 shrink-0 items-center gap-1 rounded-lg bg-indigo-500 px-2.5 text-xs font-semibold text-white hover:bg-indigo-400"
                    >
                      {installingPkg ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        "Install"
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PACKAGES.map((pkg) => (
                      <button
                        key={pkg}
                        type="button"
                        disabled={installingPkg}
                        onClick={() => onInstallPackages([pkg])}
                        className="studio-btn rounded-md border border-white/[0.08] bg-[#1E293B]/60 px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:border-indigo-400/40 hover:text-indigo-200"
                      >
                        + {pkg}
                      </button>
                    ))}
                  </div>
                </form>

                {pipLog && (
                  <div className="rounded-lg border border-white/[0.08] bg-[#090D16] p-2.5 font-mono text-[10px] leading-relaxed text-slate-300 max-h-28 overflow-y-auto whitespace-pre-wrap">
                    {pipLog}
                  </div>
                )}

                {!project.is_guest && (
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Installed in .venv
                      </span>
                      <span className="font-mono text-[10px] text-emerald-300">
                        Persisted
                      </span>
                    </div>
                    {packagesLoading ? (
                      <div className="space-y-1.5">
                        <SkeletonBlock className="h-7 w-full" />
                        <SkeletonBlock className="h-7 w-full" />
                      </div>
                    ) : (packagesData?.project_packages.length ?? 0) === 0 ? (
                      <p className="rounded-lg border border-dashed border-white/[0.08] px-3 py-2.5 text-xs text-slate-400">
                        No custom packages yet. Install one above—it stays in{" "}
                        <code className="text-slate-300">.venv</code> across runs.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {packagesData?.project_packages.map((pkg) => (
                          <div
                            key={pkg.name}
                            className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#090D16]/60 px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <Box className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              <span className="truncate font-mono text-slate-200">
                                {pkg.name}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="font-mono text-[10px] text-slate-400">
                                {pkg.version}
                              </span>
                              <button
                                type="button"
                                disabled={installingPkg}
                                onClick={() => onUninstallPackage(pkg.name)}
                                title={`Uninstall ${pkg.name}`}
                                className="rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Public / Base Stack */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowBasePkgs((v) => !v)}
                    className="flex w-full items-center justify-between text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
                  >
                    <span>{project.is_guest ? "Installed Public Packages" : "Prewarmed Base Stack"}</span>
                    <span className="font-mono text-[10px] text-indigo-300">
                      {packagesData?.base_packages.length ?? 0} ready {showBasePkgs || project.is_guest ? "▾" : "▸"}
                    </span>
                  </button>
                  {(showBasePkgs || project.is_guest) && (
                    <div className="mt-2 space-y-1">
                      {packagesLoading ? (
                        <div className="space-y-1.5">
                          <SkeletonBlock className="h-6 w-full" />
                          <SkeletonBlock className="h-6 w-5/6" />
                          <SkeletonBlock className="h-6 w-4/6" />
                        </div>
                      ) : (
                        packagesData?.base_packages.map((pkg) => (
                          <div
                            key={pkg.name}
                            className="flex items-center justify-between rounded-lg bg-[#090D16]/45 px-2.5 py-1 text-xs"
                          >
                            <span className="flex items-center gap-1.5 font-mono text-slate-300">
                              <CheckCircle2 className="h-3 w-3 text-indigo-400" />
                              {pkg.name}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[10px] text-slate-500">
                                {pkg.version}
                              </span>
                              {project.is_guest && (
                                <button
                                  type="button"
                                  disabled={installingPkg}
                                  onClick={() => onUninstallPackage(pkg.name)}
                                  title={`Uninstall ${pkg.name}`}
                                  className="rounded p-0.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TEMPLATES PANEL */}
          {activeTab === "templates" && (
            <div className="flex h-full flex-col overflow-hidden">
              <div className="border-b border-white/[0.08] px-4 py-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Starter Templates
                </span>
              </div>
              <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
                {templates.map((tpl) => {
                  const active = project.template_key === tpl.key;
                  const loading = applyingTpl === tpl.key;
                  return (
                    <div
                      key={tpl.key}
                      className={`rounded-xl border p-3 transition-colors ${
                        active
                          ? "border-indigo-400/35 bg-indigo-500/10"
                          : "border-white/[0.08] bg-[#090D16]/60 hover:border-white/[0.16]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-semibold text-slate-100">{tpl.name}</h4>
                        <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                          {tpl.file_count} files
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                        {tpl.description}
                      </p>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={async () => {
                          setApplyingTpl(tpl.key);
                          try {
                            await onApplyTemplate(tpl.key);
                          } finally {
                            setApplyingTpl(null);
                          }
                        }}
                        className="studio-btn mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1E293B]/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-400/40 hover:text-white"
                      >
                        {loading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <PlayCircle className="h-3.5 w-3.5 text-indigo-400" />
                        )}
                        Load Template
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}


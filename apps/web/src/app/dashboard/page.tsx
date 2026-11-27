"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Box,
  Clock,
  Code2,
  ExternalLink,
  FileCode2,
  Loader2,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import { api, getStoredToken } from "@/lib/api";
import type { ProjectSummary, TemplateSummary, User } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { DashboardGridSkeleton } from "@/components/ui/Skeleton";
import { AuthModal } from "@/components/ide/AuthModal";

export default function DashboardPage() {
  const router = useRouter();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState({ projects: 0, runs: 0 });
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [creating, setCreating] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTpl, setNewTpl] = useState("signal-plotter");
  const [authOpen, setAuthOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const tplRes = await api.templates().catch(() => ({ templates: [] }));
      setTemplates(tplRes.templates);

      if (!getStoredToken()) {
        setUser(null);
        setLoading(false);
        return;
      }

      const [meRes, listRes] = await Promise.all([api.me(), api.listProjects()]);
      setUser(meRes.user);
      setStats(meRes.stats);
      setProjects(listRes.projects);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.createProject({
        name: newName.trim() || undefined,
        template_key: newTpl,
      });
      pushToast("Created persistent .venv project", { variant: "success" });
      router.push(`/?project=${res.project.public_id}`);
    } catch (err) {
      pushToast("Could not create project", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (publicId: string, name: string) => {
    try {
      await api.deleteProject(publicId);
      setProjects((prev) => prev.filter((p) => p.public_id !== publicId));
      pushToast(`Deleted ${name}`, { variant: "info" });
    } catch (err) {
      pushToast("Delete failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  const handleShareCopy = async (proj: ProjectSummary) => {
    try {
      let token = proj.share_token;
      if (!proj.is_public || !token) {
        const res = await api.updateProject(proj.public_id, { is_public: true });
        token = res.project.share_token;
        setProjects((prev) =>
          prev.map((p) =>
            p.public_id === proj.public_id ? { ...p, is_public: true, share_token: token } : p
          )
        );
      }
      if (token) {
        const url = `${window.location.origin}/s/${token}`;
        await navigator.clipboard.writeText(url);
        pushToast("Public share URL copied", { description: url, variant: "success" });
      }
    } catch (err) {
      pushToast("Share failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100">
      <header className="border-b border-white/[0.08] bg-[#0F172A]/80 backdrop-blur-[12px]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="studio-btn flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#1E293B]/60 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-400/40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Workbench
            </Link>
            <h1 className="text-base font-semibold tracking-tight text-white">
              Python Projects & Environments
            </h1>
          </div>

          {user && (
            <button
              type="button"
              onClick={() => setNewOpen(true)}
              className="studio-btn flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:bg-indigo-400"
            >
              <Plus className="h-3.5 w-3.5" />
              New Project
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {loading ? (
          <DashboardGridSkeleton />
        ) : !user ? (
          <div className="mx-auto mt-10 max-w-md rounded-2xl border border-white/[0.08] bg-[#0F172A]/85 p-6 text-center shadow-2xl">
            <Code2 className="mx-auto h-8 w-8 text-indigo-400" />
            <h2 className="mt-3 text-lg font-semibold text-white">
              Sign in to manage saved .venv projects
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Anonymous sandboxes run right away at <code className="text-slate-200">/</code>, and
              signing in unlocks persistent multi-project workspaces and custom PyPI installs.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="studio-btn rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                Sign In / Sign Up
              </button>
              <Link
                href="/"
                className="studio-btn rounded-xl border border-white/[0.08] bg-[#1E293B]/60 px-4 py-2 text-xs font-medium text-slate-200"
              >
                Open Sandbox
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Telemetry Summary Bento */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/[0.08] bg-[#0F172A]/80 p-5">
                <p className="text-xs font-medium text-slate-400">Developer</p>
                <p className="mt-1 text-lg font-semibold text-white">{user.name}</p>
                <p className="mt-0.5 font-mono text-xs text-slate-400">{user.email}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#0F172A]/80 p-5">
                <p className="text-xs font-medium text-slate-400">Persistent .venv Projects</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-indigo-300">
                  {stats.projects}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">Isolated per-project libraries</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#0F172A]/80 p-5">
                <p className="text-xs font-medium text-slate-400">Recorded Executions</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-emerald-300">
                  {stats.runs}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">Quota: {user.storage_quota_mb} MB</p>
              </div>
            </div>

            {/* Projects Grid */}
            {projects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#0F172A]/40 p-10 text-center">
                <p className="text-sm font-medium text-slate-300">No saved projects yet</p>
                <button
                  type="button"
                  onClick={() => setNewOpen(true)}
                  className="studio-btn mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create First Python Project
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {projects.map((proj) => (
                  <div
                    key={proj.public_id}
                    className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0F172A]/80 p-5 transition-colors hover:border-indigo-400/35"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-sm font-semibold text-white">{proj.name}</h3>
                        <span className="shrink-0 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                          .venv
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
                        {proj.description || "Python 3.12 workspace"}
                      </p>

                      <div className="mt-4 flex flex-wrap gap-3 font-mono text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <FileCode2 className="h-3.5 w-3.5 text-sky-400" />
                          {proj.file_count} files
                        </span>
                        <span className="flex items-center gap-1">
                          <Box className="h-3.5 w-3.5 text-indigo-400" />
                          {proj.custom_package_count} pkgs
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-500" />
                          {proj.run_count} runs
                        </span>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3.5">
                      <Link
                        href={`/?project=${proj.public_id}`}
                        className="studio-btn flex items-center gap-1.5 rounded-lg bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/30"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open IDE
                      </Link>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleShareCopy(proj)}
                          title="Copy share URL"
                          className="studio-btn rounded-lg border border-white/[0.08] p-1.5 text-slate-400 hover:text-white"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(proj.public_id, proj.name)}
                          title="Delete project"
                          className="studio-btn rounded-lg border border-white/[0.08] p-1.5 text-slate-400 hover:border-rose-400/30 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* New Project Modal */}
      {newOpen && (
        <div
          onClick={() => setNewOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D16]/80 p-4 backdrop-blur-[12px]"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreate}
            className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#0F172A] p-6 shadow-2xl"
          >
            <h2 className="text-base font-semibold text-white">Create Persistent Python Project</h2>
            <p className="mt-1 text-xs text-slate-400">
              Provisions an isolated <code className="text-indigo-300">.venv</code> linked to the
              prewarmed base stack.
            </p>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Project Name
                </label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Time Series Forecast"
                  className="studio-input h-10 w-full rounded-xl px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Starter Template
                </label>
                <select
                  value={newTpl}
                  onChange={(e) => setNewTpl(e.target.value)}
                  className="studio-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  {templates.map((t) => (
                    <option key={t.key} value={t.key} className="bg-[#0F172A]">
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewOpen(false)}
                className="studio-btn rounded-xl border border-white/[0.08] px-3.5 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="studio-btn flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white"
              >
                {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Create & Open
              </button>
            </div>
          </form>
        </div>
      )}

      <AuthModal
        open={authOpen}
        initialMode="login"
        hasGuestWork={false}
        onClose={() => setAuthOpen(false)}
        onLogin={async (email, password) => {
          const res = await api.login({ email, password });
          localStorage.setItem("pystudio_auth_token", res.token);
          await loadDashboard();
        }}
        onRegister={async (name, email, password) => {
          const res = await api.register({ name, email, password });
          localStorage.setItem("pystudio_auth_token", res.token);
          await loadDashboard();
        }}
      />
    </div>
  );
}


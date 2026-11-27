"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import Editor from "@monaco-editor/react";
import { ArrowLeft, FileCode2, GitFork, Loader2, User } from "lucide-react";
import { api, setStoredGuestToken } from "@/lib/api";
import type { ProjectDetail } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { IdeWorkbenchSkeleton } from "@/components/ui/Skeleton";

export default function SharedProjectPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [activePath, setActivePath] = useState("main.py");
  const [forking, setForking] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.getSharedProject(params.token);
        setProject(res.project);
        setActivePath(res.project.entrypoint || res.project.files[0]?.path || "main.py");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Shared project unavailable");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [params.token]);

  const handleFork = async () => {
    if (!project) return;
    setForking(true);
    try {
      const res = await api.forkProject(project.public_id);
      if (res.guest_token) {
        setStoredGuestToken(res.guest_token);
      }
      pushToast("Forked into your workspace!", { variant: "success" });
      router.push(`/?project=${res.project.public_id}`);
    } catch (err) {
      pushToast("Fork failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    } finally {
      setForking(false);
    }
  };

  if (loading) return <IdeWorkbenchSkeleton />;

  if (error || !project) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090D16] p-6">
        <div className="max-w-md rounded-2xl border border-white/[0.1] bg-[#0F172A] p-6 text-center">
          <h1 className="text-base font-semibold text-white">Shared Project Not Found</h1>
          <p className="mt-2 text-sm text-slate-400">{error}</p>
          <Link
            href="/"
            className="studio-btn mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white"
          >
            Open Fresh Sandbox
          </Link>
        </div>
      </div>
    );
  }

  const activeFile = project.files.find((f) => f.path === activePath) ?? project.files[0];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#090D16] text-slate-100">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0F172A]/85 px-4 backdrop-blur-[12px]">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="studio-btn flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#1E293B]/60 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            PyStudio
          </Link>
          <div>
            <h1 className="text-sm font-semibold text-white">{project.name}</h1>
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <User className="h-3 w-3" />
              {project.author_name || "PyStudio Developer"} · Read-only share
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={forking}
          onClick={handleFork}
          className="studio-btn flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:bg-indigo-400"
        >
          {forking ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <GitFork className="h-3.5 w-3.5" />
          )}
          Fork & Run in Workbench
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="w-60 shrink-0 border-r border-white/[0.08] bg-[#0F172A]/60 p-3">
          <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Files
          </p>
          <div className="space-y-1">
            {project.files.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setActivePath(f.path)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-xs ${
                  activeFile?.path === f.path
                    ? "bg-indigo-500/20 text-indigo-100"
                    : "text-slate-300 hover:bg-white/[0.05]"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span className="truncate">{f.path}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {activeFile && (
            <Editor
              height="100%"
              path={activeFile.path}
              language={activeFile.path.endsWith(".py") ? "python" : "plaintext"}
              value={activeFile.content}
              theme="vs-dark"
              options={{
                readOnly: true,
                fontFamily: "var(--font-mono), JetBrains Mono, monospace",
                fontSize: 13.5,
                minimap: { enabled: false },
                padding: { top: 16 },
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}


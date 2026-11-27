"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Code2, RefreshCw, Terminal } from "lucide-react";
import {
  api,
  getStoredToken,
  setStoredGuestToken,
  setStoredToken,
} from "@/lib/api";
import type {
  PackagesResponse,
  ProjectDetail,
  RichOutputItem,
  TemplateSummary,
  User,
} from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { IdeWorkbenchSkeleton } from "@/components/ui/Skeleton";
import { TopBar } from "./TopBar";
import { Sidebar, type SidebarTab } from "./Sidebar";
import { CodeEditorPane } from "./CodeEditorPane";
import {
  OutputWorkspace,
  type ConsoleLine,
  type OutputTab,
} from "./OutputWorkspace";
import { AuthModal } from "./AuthModal";
import { CommandPalette, type PaletteAction } from "./CommandPalette";

export function IdeWorkbench() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedProjectId = searchParams.get("project");
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);

  // Editor & Sidebar state
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("files");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeFilePath, setActiveFilePath] = useState<string>("main.py");
  const [dirtyPaths, setDirtyPaths] = useState<Set<string>>(new Set());
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved">("saved");

  // Packages state
  const [packagesData, setPackagesData] = useState<PackagesResponse | null>(null);
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [installingPkg, setInstallingPkg] = useState(false);
  const [pipLog, setPipLog] = useState("");

  // Execution & Output state
  const [outputTab, setOutputTab] = useState<OutputTab>("console");
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([]);
  const [richOutputs, setRichOutputs] = useState<RichOutputItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [lastRunMeta, setLastRunMeta] = useState<{
    status: string;
    exit_code: number | null;
    duration_ms: number | null;
  } | null>(null);

  // Terminal REPL state
  const [terminalLines, setTerminalLines] = useState<string[]>([]);
  const [terminalConnected, setTerminalConnected] = useState(false);

  // Layout & Modals
  const [mobilePane, setMobilePane] = useState<"editor" | "output">("editor");
  const [outputRatio, setOutputRatio] = useState(43);
  const [authModal, setAuthModal] = useState<{ open: boolean; mode: "login" | "register" }>({
    open: false,
    mode: "register",
  });
  const [paletteOpen, setPaletteOpen] = useState(false);

  const runWsRef = useRef<WebSocket | null>(null);
  const termWsRef = useRef<WebSocket | null>(null);
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const latestFilesRef = useRef<Map<string, string>>(new Map());
  const projectRef = useRef<ProjectDetail | null>(null);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  const hydrateProjectState = useCallback((proj: ProjectDetail) => {
    setProject(proj);
    const map = new Map<string, string>();
    proj.files.forEach((f) => map.set(f.path, f.content));
    latestFilesRef.current = map;

    const firstFile =
      proj.files.find((f) => f.path === proj.entrypoint)?.path ??
      proj.files[0]?.path ??
      "main.py";
    setActiveFilePath(firstFile);
    setOpenTabs(
      proj.files
        .slice(0, 4)
        .map((f) => f.path)
        .includes(firstFile)
        ? proj.files.slice(0, 4).map((f) => f.path)
        : [firstFile]
    );
    setDirtyPaths(new Set());
    setSaveState("saved");
  }, []);

  const loadPackages = useCallback(async (publicId: string) => {
    setPackagesLoading(true);
    try {
      const data = await api.listPackages(publicId);
      setPackagesData(data);
    } catch {
      // Runner might be starting up; packages drawer remains gracefully degraded
    } finally {
      setPackagesLoading(false);
    }
  }, []);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setBootError(null);
    try {
      const [tplRes] = await Promise.all([
        api.templates().catch(() => ({ templates: [] })),
      ]);
      setTemplates(tplRes.templates);

      let activeUser: User | null = null;
      if (getStoredToken()) {
        try {
          const meRes = await api.me();
          activeUser = meRes.user;
          setUser(activeUser);
        } catch {
          setStoredToken(null);
        }
      }

      let loadedProject: ProjectDetail;
      if (requestedProjectId) {
        const res = await api.getProject(requestedProjectId);
        loadedProject = res.project;
      } else if (activeUser) {
        const list = await api.listProjects();
        if (list.projects.length > 0) {
          const res = await api.getProject(list.projects[0].public_id);
          loadedProject = res.project;
        } else {
          const created = await api.createProject({ template_key: "signal-plotter" });
          loadedProject = created.project;
        }
      } else {
        const boot = await api.guestBootstrap("signal-plotter");
        setStoredGuestToken(boot.guest_token);
        loadedProject = boot.project;
      }

      hydrateProjectState(loadedProject);
      void loadPackages(loadedProject.public_id);
    } catch (err) {
      setBootError(
        err instanceof Error
          ? err.message
          : "Unable to connect to PyStudio PHP API or MySQL database."
      );
    } finally {
      setLoading(false);
    }
  }, [hydrateProjectState, loadPackages, requestedProjectId]);

  useEffect(() => {
    const timers = saveTimersRef.current;
    void bootstrap();
    return () => {
      runWsRef.current?.close();
      termWsRef.current?.close();
      timers.forEach((t) => clearTimeout(t));
    };
  }, [bootstrap]);

  // Global Ctrl+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const persistFileNow = useCallback(
    async (path: string, contentOverride?: string) => {
      const current = projectRef.current;
      if (!current) return;
      const content = contentOverride ?? latestFilesRef.current.get(path) ?? "";
      setSaveState("saving");
      try {
        await api.saveFile(current.public_id, path, content);
        setDirtyPaths((prev) => {
          const next = new Set(prev);
          next.delete(path);
          if (next.size === 0) setSaveState("saved");
          return next;
        });
      } catch (err) {
        setSaveState("unsaved");
        pushToast("Failed to save file", {
          description: err instanceof Error ? err.message : "Save error",
          variant: "error",
        });
      }
    },
    [pushToast]
  );

  const flushAllDirtyFiles = useCallback(async () => {
    const dirty = Array.from(dirtyPaths);
    for (const p of dirty) {
      const timer = saveTimersRef.current.get(p);
      if (timer) {
        clearTimeout(timer);
        saveTimersRef.current.delete(p);
      }
      await persistFileNow(p);
    }
  }, [dirtyPaths, persistFileNow]);

  const handleChangeContent = (path: string, value: string) => {
    latestFilesRef.current.set(path, value);
    setProject((prev) =>
      prev
        ? {
            ...prev,
            files: prev.files.map((f) => (f.path === path ? { ...f, content: value } : f)),
          }
        : prev
    );
    setDirtyPaths((prev) => new Set(prev).add(path));
    setSaveState("unsaved");

    const existingTimer = saveTimersRef.current.get(path);
    if (existingTimer) clearTimeout(existingTimer);
    saveTimersRef.current.set(
      path,
      setTimeout(() => {
        void persistFileNow(path, value);
      }, 750)
    );
  };

  const handleSelectFile = (path: string) => {
    setActiveFilePath(path);
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setMobilePane("editor");
  };

  const handleCloseTab = (path: string) => {
    setOpenTabs((prev) => {
      const filtered = prev.filter((t) => t !== path);
      if (activeFilePath === path && filtered.length > 0) {
        setActiveFilePath(filtered[filtered.length - 1]);
      }
      return filtered;
    });
  };

  const handleCreateFile = async (rawPath: string) => {
    if (!project) return;
    try {
      const starter = rawPath.endsWith(".py") ? "# New Python module\n" : "";
      const res = await api.saveFile(project.public_id, rawPath, starter);
      latestFilesRef.current.set(res.file.path, starter);
      setProject((prev) =>
        prev ? { ...prev, files: [...prev.files, res.file] } : prev
      );
      handleSelectFile(res.file.path);
      pushToast(`Created ${res.file.path}`, { variant: "success" });
    } catch (err) {
      pushToast("Could not create file", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  const handleRenameFile = async (oldPath: string, newPath: string) => {
    if (!project) return;
    try {
      await api.renameFile(project.public_id, oldPath, newPath);
      const oldContent = latestFilesRef.current.get(oldPath) ?? "";
      latestFilesRef.current.delete(oldPath);
      latestFilesRef.current.set(newPath, oldContent);

      setProject((prev) =>
        prev
          ? {
              ...prev,
              entrypoint: prev.entrypoint === oldPath ? newPath : prev.entrypoint,
              files: prev.files.map((f) => (f.path === oldPath ? { ...f, path: newPath } : f)),
            }
          : prev
      );
      setOpenTabs((prev) => prev.map((t) => (t === oldPath ? newPath : t)));
      if (activeFilePath === oldPath) setActiveFilePath(newPath);
      pushToast(`Renamed to ${newPath}`, { variant: "success" });
    } catch (err) {
      pushToast("Rename failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  const handleDeleteFile = async (path: string) => {
    if (!project) return;
    try {
      await api.deleteFile(project.public_id, path);
      latestFilesRef.current.delete(path);
      setProject((prev) =>
        prev ? { ...prev, files: prev.files.filter((f) => f.path !== path) } : prev
      );
      handleCloseTab(path);
      pushToast(`Deleted ${path}`, { variant: "info" });
    } catch (err) {
      pushToast("Delete failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  const handleUploadFile = async (path: string, content: string) => {
    if (!project) return;
    try {
      const res = await api.saveFile(project.public_id, path, content);
      latestFilesRef.current.set(res.file.path, content);
      setProject((prev) => {
        if (!prev) return prev;
        const exists = prev.files.some((f) => f.path === res.file.path);
        const files = exists
          ? prev.files.map((f) => (f.path === res.file.path ? res.file : f))
          : [...prev.files, res.file];
        return { ...prev, files };
      });
      handleSelectFile(res.file.path);
      pushToast(`Uploaded ${res.file.path}`, { variant: "success" });
    } catch (err) {
      pushToast("Upload failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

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

  const handleRun = useCallback(async () => {
    const current = projectRef.current;
    if (!current || isRunning) return;

    await flushAllDirtyFiles();
    runWsRef.current?.close();

    setConsoleLines([]);
    setRichOutputs([]);
    setIsRunning(true);
    setLastRunMeta({ status: "running", exit_code: null, duration_ms: null });
    setOutputTab("console");
    setMobilePane("output");

    try {
      const prep = await api.prepareRun(current.public_id, current.entrypoint);
      appendConsole(
        "system",
        `▶ Running ${prep.entrypoint} (${prep.is_guest ? "base_venv" : "persistent .venv"})...\n`
      );

      const ws = new WebSocket(`${prep.ws_url}?ticket=${encodeURIComponent(prep.ticket)}`);
      runWsRef.current = ws;

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === "stdout") {
          appendConsole("stdout", String(msg.data ?? ""));
        } else if (msg.type === "stderr") {
          appendConsole("stderr", String(msg.data ?? ""));
        } else if (msg.type === "rich_output" && msg.item) {
          setRichOutputs((prev) => [...prev, msg.item as RichOutputItem]);
          setOutputTab("plots");
        } else if (msg.type === "exit") {
          setIsRunning(false);
          setLastRunMeta({
            status: msg.status,
            exit_code: msg.exit_code,
            duration_ms: msg.duration_ms,
          });
          appendConsole(
            "system",
            `\n■ Process ${msg.status} (exit ${msg.exit_code ?? "?"}) in ${msg.duration_ms ?? 0}ms\n`
          );
          setTimeout(() => {
            if (projectRef.current) {
              void api.listRuns(projectRef.current.public_id).then((r) => {
                setProject((prev) => (prev ? { ...prev, runs: r.runs } : prev));
              });
            }
          }, 350);
        } else if (msg.type === "error") {
          setIsRunning(false);
          appendConsole("stderr", `[Error] ${msg.message}\n`);
        }
      };

      ws.onerror = () => {
        setIsRunning(false);
        appendConsole(
          "stderr",
          "[Connection error] Could not reach Python execution WebSocket (:8100).\n"
        );
      };

      ws.onclose = () => {
        setIsRunning(false);
      };
    } catch (err) {
      setIsRunning(false);
      appendConsole(
        "stderr",
        `[Prepare failed] ${err instanceof Error ? err.message : "Unknown error"}\n`
      );
    }
  }, [appendConsole, flushAllDirtyFiles, isRunning]);

  const handleStop = () => {
    if (runWsRef.current?.readyState === WebSocket.OPEN) {
      runWsRef.current.send(JSON.stringify({ type: "stop" }));
    }
  };

  const handleSendStdin = (text: string) => {
    if (runWsRef.current?.readyState === WebSocket.OPEN) {
      appendConsole("system", text);
      runWsRef.current.send(JSON.stringify({ type: "stdin", data: text }));
    }
  };

  const handleConnectTerminal = useCallback(async () => {
    const current = projectRef.current;
    if (!current) return;
    termWsRef.current?.close();
    setTerminalConnected(false);
    setTerminalLines(["Connecting to project Python REPL...\n"]);

    try {
      const prep = await api.prepareTerminal(current.public_id);
      const ws = new WebSocket(`${prep.ws_url}?ticket=${encodeURIComponent(prep.ticket)}`);
      termWsRef.current = ws;

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === "ready") {
          setTerminalConnected(true);
          setTerminalLines([msg.banner]);
        } else if (msg.type === "stdout" || msg.type === "stderr") {
          setTerminalLines((prev) => [...prev, String(msg.data ?? "")]);
        } else if (msg.type === "error") {
          setTerminalLines((prev) => [...prev, `[Error] ${msg.message}\n`]);
        }
      };
      ws.onclose = () => setTerminalConnected(false);
      ws.onerror = () => {
        setTerminalConnected(false);
        setTerminalLines((prev) => [...prev, "[Terminal connection failed]\n"]);
      };
    } catch (err) {
      setTerminalLines([
        `[Terminal unavailable] ${err instanceof Error ? err.message : "Error"}\n`,
      ]);
    }
  }, []);

  const handleSendTerminalInput = (cmd: string) => {
    if (termWsRef.current?.readyState === WebSocket.OPEN) {
      setTerminalLines((prev) => [...prev, `>>> ${cmd}`]);
      termWsRef.current.send(JSON.stringify({ type: "input", data: cmd }));
    }
  };

  const handleInstallPackages = async (pkgs: string[]) => {
    if (!project) return;
    setInstallingPkg(true);
    setPipLog(
      project.is_guest
        ? `Installing ${pkgs.join(", ")} into Public Shared Environment...\n`
        : `Installing ${pkgs.join(", ")} into .venv (using shared wheel cache)...\n`
    );
    try {
      if (project.is_guest) {
        const res = await api.publicInstallPackages(pkgs);
        setPackagesData((prev) => ({
          is_guest: true,
          venv_status: "base",
          base_packages: res.packages,
          project_packages: prev?.project_packages ?? [],
          cache_stats: res.cache_stats,
        }));
        setPipLog(res.log || "Installed into Public Shared Environment.");
        pushToast(`Installed ${pkgs.join(", ")} globally`, {
          description: "Saved in the Public Shared Environment for all students.",
          variant: "success",
        });
        return;
      }

      const res = await api.installPackages(project.public_id, pkgs);
      setPackagesData({
        is_guest: false,
        venv_status: "ready",
        base_packages: res.base_packages,
        project_packages: res.project_packages,
        cache_stats: res.cache_stats,
      });
      setPipLog(res.log || "Installed successfully.");
      const refreshed = await api.getProject(project.public_id);
      setProject(refreshed.project);
      refreshed.project.files.forEach((f) => latestFilesRef.current.set(f.path, f.content));
      pushToast(`Installed ${pkgs.join(", ")}`, {
        description: "Persisted in your project .venv for all future runs.",
        variant: "success",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Package install failed";
      setPipLog(msg);
      pushToast("Package installation failed", { description: msg, variant: "error" });
    } finally {
      setInstallingPkg(false);
    }
  };

  const handleUninstallPackage = async (pkg: string) => {
    if (!project) return;
    setInstallingPkg(true);
    try {
      if (project.is_guest) {
        const res = await api.publicUninstallPackage(pkg);
        setPackagesData((prev) => ({
          is_guest: true,
          venv_status: "base",
          base_packages: res.packages,
          project_packages: prev?.project_packages ?? [],
          cache_stats: res.cache_stats,
        }));
        setPipLog(res.log);
        pushToast(`Removed ${pkg} from Public Environment`, { variant: "info" });
        return;
      }

      const res = await api.uninstallPackage(project.public_id, pkg);
      setPackagesData({
        is_guest: false,
        venv_status: "ready",
        base_packages: res.base_packages,
        project_packages: res.project_packages,
        cache_stats: res.cache_stats,
      });
      setPipLog(res.log);
      pushToast(`Removed ${pkg}`, { variant: "info" });
    } catch (err) {
      pushToast("Uninstall failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    } finally {
      setInstallingPkg(false);
    }
  };

  const handleSyncRequirements = async () => {
    if (!project) return;
    await flushAllDirtyFiles();
    setInstallingPkg(true);
    setPipLog("Syncing requirements.txt into .venv...\n");
    try {
      const res = await api.syncRequirements(project.public_id);
      setPackagesData({
        is_guest: false,
        venv_status: "ready",
        base_packages: res.base_packages,
        project_packages: res.project_packages,
        cache_stats: res.cache_stats,
      });
      setPipLog(res.log);
      pushToast("Synced requirements.txt", { variant: "success" });
    } catch (err) {
      pushToast("Sync failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    } finally {
      setInstallingPkg(false);
    }
  };

  const handleApplyTemplate = async (templateKey: string) => {
    if (!project) return;
    try {
      const res = await api.applyTemplate(project.public_id, templateKey);
      hydrateProjectState(res.project);
      setConsoleLines([]);
      setRichOutputs([]);
      pushToast(`Loaded template: ${res.project.name}`, { variant: "success" });
    } catch (err) {
      pushToast("Template load failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  };

  const handleToggleShare = useCallback(async () => {
    if (!project) return;
    if (project.is_guest) {
      setAuthModal({ open: true, mode: "register" });
      pushToast("Sign in to share projects", {
        description: "Claim this sandbox first to generate a permanent read-only share URL.",
        variant: "info",
      });
      return;
    }

    try {
      let updated = project;
      if (!project.is_public || !project.share_token) {
        const res = await api.updateProject(project.public_id, { is_public: true });
        updated = res.project;
        setProject(updated);
      }
      if (updated.share_token) {
        const shareUrl = `${window.location.origin}/s/${updated.share_token}`;
        await navigator.clipboard.writeText(shareUrl);
        pushToast("Public share link copied", {
          description: shareUrl,
          variant: "success",
        });
      }
    } catch (err) {
      pushToast("Share failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    }
  }, [project, pushToast]);

  const handleLogin = async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setStoredToken(res.token);
    setUser(res.user);
    if (res.claimed_projects.length > 0) {
      const claimed = await api.getProject(res.claimed_projects[0]);
      hydrateProjectState(claimed.project);
      void loadPackages(claimed.project.public_id);
      pushToast("Signed in & claimed sandbox!", {
        description: "Your files are now saved with a persistent .venv.",
        variant: "success",
      });
    } else {
      await bootstrap();
      pushToast(`Welcome back, ${res.user.name}`, { variant: "success" });
    }
  };

  const handleRegister = async (name: string, email: string, password: string) => {
    const res = await api.register({ name, email, password });
    setStoredToken(res.token);
    setUser(res.user);
    if (res.claimed_projects.length > 0) {
      const claimed = await api.getProject(res.claimed_projects[0]);
      hydrateProjectState(claimed.project);
      void loadPackages(claimed.project.public_id);
      pushToast("Account created & sandbox claimed!", {
        description: "Dedicated persistent .venv provisioned for your project.",
        variant: "success",
      });
    } else {
      await bootstrap();
      pushToast("Account ready!", { variant: "success" });
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setStoredToken(null);
    setUser(null);
    router.push("/");
    await bootstrap();
    pushToast("Signed out", { variant: "info" });
  };

  // Drag resizer for Editor / Output panes
  const startDragResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startRatio = outputRatio;
    const totalW = window.innerWidth;

    const onMove = (ev: MouseEvent) => {
      const deltaPx = startX - ev.clientX;
      const deltaPct = (deltaPx / Math.max(totalW, 600)) * 100;
      setOutputRatio(Math.min(62, Math.max(26, startRatio + deltaPct)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const paletteActions: PaletteAction[] = useMemo(() => {
    if (!project) return [];
    const actions: PaletteAction[] = [
      {
        id: "run",
        label: `Run ${project.entrypoint}`,
        group: "Actions",
        shortcut: "Ctrl+Enter",
        icon: "run",
        onSelect: () => void handleRun(),
      },
      {
        id: "packages",
        label: "Open Python .venv Package Manager",
        group: "Navigation",
        icon: "pkg",
        onSelect: () => {
          setSidebarTab("packages");
          setSidebarCollapsed(false);
        },
      },
      {
        id: "templates",
        label: "Browse Starter Templates",
        group: "Navigation",
        icon: "tpl",
        onSelect: () => {
          setSidebarTab("templates");
          setSidebarCollapsed(false);
        },
      },
      {
        id: "share",
        label: "Copy Public Share Link",
        group: "Actions",
        icon: "share",
        onSelect: () => void handleToggleShare(),
      },
    ];
    project.files.forEach((f) => {
      actions.push({
        id: `file_${f.path}`,
        label: `Open ${f.path}`,
        group: "Files",
        icon: "file",
        onSelect: () => handleSelectFile(f.path),
      });
    });
    return actions;
  }, [project, handleRun, handleToggleShare]);

  if (loading) {
    return <IdeWorkbenchSkeleton />;
  }

  if (bootError || !project) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090D16] p-6">
        <div className="w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#0F172A]/90 p-6 shadow-2xl backdrop-blur-[12px]">
          <div className="flex items-center gap-3 text-amber-300">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h1 className="text-base font-semibold text-slate-100">
              Backend Services Not Reachable
            </h1>
          </div>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
            {bootError || "Could not initialize the workspace."}
          </p>
          <p className="mt-2 font-mono text-xs text-slate-400">
            Ensure MySQL (<code className="text-indigo-300">pyprovider</code>), PHP API (
            <code className="text-indigo-300">:8080</code>), and Python Runner (
            <code className="text-indigo-300">:8100</code>) are running — or use{" "}
            <code className="text-emerald-300">/embed</code> for standalone Python execution.
          </p>
          <button
            type="button"
            onClick={() => void bootstrap()}
            className="studio-btn mt-5 flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#090D16] text-slate-100">
      <TopBar
        project={project}
        user={user}
        isRunning={isRunning}
        saveState={saveState}
        onRenameProject={async (name) => {
          const res = await api.updateProject(project.public_id, { name });
          setProject(res.project);
          pushToast("Project renamed", { variant: "success" });
        }}
        onChangeEntrypoint={async (entrypoint) => {
          const res = await api.updateProject(project.public_id, { entrypoint });
          setProject(res.project);
          pushToast(`Entrypoint set to ${entrypoint}`, { variant: "info" });
        }}
        onRun={() => void handleRun()}
        onStop={handleStop}
        onToggleShare={handleToggleShare}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
        onLogout={handleLogout}
      />

      {/* Mobile Pane Toggle */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0F172A]/80 px-3 py-1.5 lg:hidden">
        <div className="grid w-full grid-cols-2 gap-1 rounded-lg bg-[#090D16] p-1">
          <button
            type="button"
            onClick={() => setMobilePane("editor")}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1 text-xs font-medium ${
              mobilePane === "editor" ? "bg-[#1E293B] text-white" : "text-slate-400"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Editor
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("output")}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1 text-xs font-medium ${
              mobilePane === "output" ? "bg-[#1E293B] text-white" : "text-slate-400"
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            Output & Plots
          </button>
        </div>
      </div>

      {/* Main IDE Workspace */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          activeTab={sidebarTab}
          onTabChange={setSidebarTab}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          project={project}
          activeFilePath={activeFilePath}
          onSelectFile={handleSelectFile}
          onCreateFile={handleCreateFile}
          onRenameFile={handleRenameFile}
          onDeleteFile={handleDeleteFile}
          onUploadFile={handleUploadFile}
          packagesData={packagesData}
          packagesLoading={packagesLoading}
          installingPkg={installingPkg}
          pipLog={pipLog}
          onInstallPackages={handleInstallPackages}
          onUninstallPackage={handleUninstallPackage}
          onSyncRequirements={handleSyncRequirements}
          templates={templates}
          onApplyTemplate={handleApplyTemplate}
        />

        {/* Editor Pane */}
        <div
          className={`min-w-0 flex-1 flex-col overflow-hidden ${
            mobilePane === "editor" ? "flex" : "hidden lg:flex"
          }`}
        >
          <CodeEditorPane
            files={project.files}
            openTabs={openTabs}
            activePath={activeFilePath}
            entrypoint={project.entrypoint}
            dirtyPaths={dirtyPaths}
            onSelectTab={handleSelectFile}
            onCloseTab={handleCloseTab}
            onChangeContent={handleChangeContent}
            onSetEntrypoint={async (ep) => {
              const res = await api.updateProject(project.public_id, { entrypoint: ep });
              setProject(res.project);
              pushToast(`Entrypoint set to ${ep}`, { variant: "info" });
            }}
            onSave={() => persistFileNow(activeFilePath)}
            onRun={() => void handleRun()}
            onOpenCommandPalette={() => setPaletteOpen(true)}
          />
        </div>

        {/* Desktop Drag Splitter */}
        <div
          role="separator"
          aria-orientation="vertical"
          onMouseDown={startDragResize}
          title="Drag to resize output pane"
          className="hidden w-1 shrink-0 cursor-col-resize bg-white/[0.06] transition-colors hover:bg-indigo-400/50 lg:block"
        />

        {/* Output Workspace */}
        <div
          className={`min-w-0 shrink-0 flex-col overflow-hidden border-l border-white/[0.08] lg:flex ${
            mobilePane === "output" ? "flex w-full lg:w-auto" : "hidden"
          }`}
        >
          <div
            className="flex h-full w-full flex-col lg:w-[var(--out-width)]"
            style={{ "--out-width": `${outputRatio}vw` } as React.CSSProperties}
          >
            <OutputWorkspace
              activeTab={outputTab}
              onTabChange={setOutputTab}
              consoleLines={consoleLines}
              richOutputs={richOutputs}
              runs={project.runs}
              isRunning={isRunning}
              lastRunMeta={lastRunMeta}
              onClearConsole={() => setConsoleLines([])}
              onSendStdin={handleSendStdin}
              terminalLines={terminalLines}
              terminalConnected={terminalConnected}
              onConnectTerminal={() => void handleConnectTerminal()}
              onSendTerminalInput={handleSendTerminalInput}
              onClearTerminal={() => setTerminalLines([])}
            />
          </div>
        </div>
      </main>

      <AuthModal
        open={authModal.open}
        initialMode={authModal.mode}
        hasGuestWork={project.is_guest}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        onLogin={handleLogin}
        onRegister={handleRegister}
      />

      <CommandPalette
        open={paletteOpen}
        actions={paletteActions}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}


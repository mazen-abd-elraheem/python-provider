import type {
  CacheStats,
  ExecutionRun,
  PackageEntry,
  PackagesResponse,
  ProjectDetail,
  ProjectSummary,
  RichOutputItem,
  TemplateSummary,
  User,
} from "./types";

export const PHP_API_URL =
  process.env.NEXT_PUBLIC_PHP_API_URL || "http://127.0.0.1:8080";
export const RUNNER_URL =
  process.env.NEXT_PUBLIC_RUNNER_URL || "http://127.0.0.1:8100";
export const RUNNER_WS_URL =
  process.env.NEXT_PUBLIC_RUNNER_WS_URL || "ws://127.0.0.1:8100";

const TOKEN_KEY = "pystudio_auth_token";
const GUEST_KEY = "pystudio_guest_token";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getOrCreateGuestToken(): string {
  if (typeof window === "undefined") return "";
  let gt = localStorage.getItem(GUEST_KEY);
  if (!gt) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    gt =
      "guest_" +
      Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(GUEST_KEY, gt);
  }
  return gt;
}

export function setStoredGuestToken(gt: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(GUEST_KEY, gt);
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getStoredToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const guestToken = typeof window !== "undefined" ? localStorage.getItem(GUEST_KEY) : null;
  if (guestToken) {
    headers.set("X-Guest-Token", guestToken);
  }

  const res = await fetch(`${PHP_API_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || data.detail || `Request failed (${res.status})`,
      res.status,
      data.code
    );
  }
  return data as T;
}

export const api = {
  health: () =>
    apiFetch<{ status: string; database: string; php_version: string }>("/api/health"),

  templates: () =>
    apiFetch<{ templates: TemplateSummary[] }>("/api/templates"),

  guestBootstrap: (templateKey = "signal-plotter") =>
    apiFetch<{ guest_token: string; project: ProjectDetail }>("/api/guest/bootstrap", {
      method: "POST",
      body: JSON.stringify({
        guest_token: getOrCreateGuestToken(),
        template_key: templateKey,
      }),
    }),

  register: (payload: { name: string; email: string; password: string }) =>
    apiFetch<{ token: string; user: User; claimed_projects: string[] }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        guest_token: typeof window !== "undefined" ? localStorage.getItem(GUEST_KEY) : undefined,
      }),
    }),

  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: User; claimed_projects: string[] }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        guest_token: typeof window !== "undefined" ? localStorage.getItem(GUEST_KEY) : undefined,
      }),
    }),

  logout: () => apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  me: () => apiFetch<{ user: User; stats: { projects: number; runs: number } }>("/api/auth/me"),

  listProjects: () => apiFetch<{ projects: ProjectSummary[] }>("/api/projects"),

  createProject: (payload: { name?: string; description?: string; template_key?: string }) =>
    apiFetch<{ project: ProjectDetail }>("/api/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getProject: (publicId: string) =>
    apiFetch<{ project: ProjectDetail }>(`/api/projects/${publicId}`),

  updateProject: (
    publicId: string,
    payload: { name?: string; description?: string; entrypoint?: string; is_public?: boolean }
  ) =>
    apiFetch<{ project: ProjectDetail }>(`/api/projects/${publicId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteProject: (publicId: string) =>
    apiFetch<{ ok: boolean }>(`/api/projects/${publicId}`, { method: "DELETE" }),

  applyTemplate: (publicId: string, templateKey: string) =>
    apiFetch<{ project: ProjectDetail }>(`/api/projects/${publicId}/apply-template`, {
      method: "POST",
      body: JSON.stringify({ template_key: templateKey }),
    }),

  forkProject: (publicId: string) =>
    apiFetch<{ guest_token: string | null; project: ProjectDetail }>(
      `/api/projects/${publicId}/fork`,
      { method: "POST" }
    ),

  getSharedProject: (shareToken: string) =>
    apiFetch<{ project: ProjectDetail }>(`/api/share/${shareToken}`),

  saveFile: (publicId: string, path: string, content: string) =>
    apiFetch<{ file: { path: string; language: string; size_bytes: number; content: string } }>(
      `/api/projects/${publicId}/files`,
      {
        method: "PUT",
        body: JSON.stringify({ path, content }),
      }
    ),

  renameFile: (publicId: string, oldPath: string, newPath: string) =>
    apiFetch<{ ok: boolean }>(`/api/projects/${publicId}/files/rename`, {
      method: "POST",
      body: JSON.stringify({ old_path: oldPath, new_path: newPath }),
    }),

  deleteFile: (publicId: string, path: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/projects/${publicId}/files?path=${encodeURIComponent(path)}`,
      { method: "DELETE" }
    ),

  listPackages: (publicId: string) =>
    apiFetch<PackagesResponse>(`/api/projects/${publicId}/packages`),

  installPackages: (publicId: string, packages: string[]) =>
    apiFetch<PackagesResponse & { ok: boolean; log: string; requirements_txt: string }>(
      `/api/projects/${publicId}/packages/install`,
      {
        method: "POST",
        body: JSON.stringify({ packages }),
      }
    ),

  syncRequirements: (publicId: string) =>
    apiFetch<PackagesResponse & { ok: boolean; log: string }>(
      `/api/projects/${publicId}/packages/sync-requirements`,
      { method: "POST" }
    ),

  uninstallPackage: (publicId: string, pkg: string) =>
    apiFetch<PackagesResponse & { ok: boolean; log: string; requirements_txt: string }>(
      `/api/projects/${publicId}/packages/uninstall`,
      {
        method: "POST",
        body: JSON.stringify({ package: pkg }),
      }
    ),

  prepareRun: (publicId: string, entrypoint?: string) =>
    apiFetch<{
      run_uid: string;
      entrypoint: string;
      is_guest: boolean;
      ticket: string;
      ws_url: string;
    }>(`/api/projects/${publicId}/runs/prepare`, {
      method: "POST",
      body: JSON.stringify({ entrypoint }),
    }),

  prepareTerminal: (publicId: string) =>
    apiFetch<{ is_guest: boolean; ticket: string; ws_url: string }>(
      `/api/projects/${publicId}/terminal/prepare`,
      { method: "POST" }
    ),

  listRuns: (publicId: string) =>
    apiFetch<{ runs: ExecutionRun[] }>(`/api/projects/${publicId}/runs`),

  // Zero-Auth Public Python Provider & Shared Environment API
  publicPackages: async () => {
    const res = await fetch(`${RUNNER_URL}/api/public/packages`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new ApiError(data.detail || "Failed to load public packages", res.status);
    return data as { python_version: string; packages: PackageEntry[]; cache_stats: CacheStats | null };
  },

  publicInstallPackages: async (packages: string[]) => {
    const res = await fetch(`${RUNNER_URL}/api/public/packages/install`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packages }),
    });
    const data = await res.json();
    if (!res.ok) throw new ApiError(data.detail || "Public install failed", res.status);
    return data as {
      ok: boolean;
      log: string;
      requirements_txt: string;
      packages: PackageEntry[];
      cache_stats: CacheStats | null;
    };
  },

  publicUninstallPackage: async (pkg: string) => {
    const res = await fetch(`${RUNNER_URL}/api/public/packages/uninstall`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ package: pkg }),
    });
    const data = await res.json();
    if (!res.ok) throw new ApiError(data.detail || "Public uninstall failed", res.status);
    return data as {
      ok: boolean;
      log: string;
      requirements_txt: string;
      packages: PackageEntry[];
      cache_stats: CacheStats | null;
    };
  },

  publicRun: async (payload: {
    code?: string;
    files?: Record<string, string>;
    entrypoint?: string;
    stdin?: string;
    packages?: string[];
  }) => {
    const res = await fetch(`${RUNNER_URL}/api/public/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new ApiError(data.detail || "Execution failed", res.status);
    return data as {
      ok: boolean;
      run_id: string;
      status: string;
      exit_code: number;
      duration_ms: number;
      stdout: string;
      stderr: string;
      rich_outputs: RichOutputItem[];
    };
  },
};


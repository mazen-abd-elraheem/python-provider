export interface User {
  id: number;
  name: string;
  email: string;
  role: string;
  storage_quota_mb: number;
  created_at?: string;
}

export interface ProjectFile {
  path: string;
  language: string;
  size_bytes: number;
  content: string;
  updated_at?: string;
}

export interface PackageEntry {
  name: string;
  version: string;
}

export interface CacheStats {
  cache_dir: string;
  files: number;
  size_mb: number;
}

export interface RichImageOutput {
  id: string;
  type: "image";
  filename: string;
  mime: string;
  title: string;
  data_url?: string;
}

export interface RichTableOutput {
  id: string;
  type: "table";
  title: string;
  columns: string[];
  rows: unknown[][];
  total_rows: number;
}

export type RichOutputItem = RichImageOutput | RichTableOutput;

export interface ExecutionRun {
  run_uid: string;
  entrypoint: string;
  status: "running" | "completed" | "failed" | "timeout" | "stopped";
  exit_code: number | null;
  duration_ms: number | null;
  stdout_excerpt?: string | null;
  stderr_excerpt?: string | null;
  rich_outputs?: RichOutputItem[];
  created_at: string;
  finished_at?: string | null;
}

export interface ProjectDetail {
  public_id: string;
  name: string;
  description: string;
  template_key: string;
  entrypoint: string;
  python_version: string;
  venv_status: "base" | "provisioning" | "ready" | "installing" | "error";
  is_guest: boolean;
  is_public: boolean;
  share_token: string | null;
  author_name?: string;
  last_run_at: string | null;
  created_at: string;
  updated_at: string;
  files: ProjectFile[];
  runs: ExecutionRun[];
}

export interface ProjectSummary {
  public_id: string;
  name: string;
  description: string;
  template_key: string;
  entrypoint: string;
  python_version: string;
  venv_status: string;
  is_public: boolean;
  share_token: string | null;
  file_count: number;
  custom_package_count: number;
  run_count: number;
  last_run_at: string | null;
  updated_at: string;
  created_at: string;
}

export interface TemplateSummary {
  key: string;
  name: string;
  description: string;
  entrypoint: string;
  file_count: number;
}

export interface PackagesResponse {
  is_guest: boolean;
  venv_status: string;
  base_packages: PackageEntry[];
  project_packages: PackageEntry[];
  cache_stats: CacheStats | null;
}


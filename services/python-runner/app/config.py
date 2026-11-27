import os
import sys
from pathlib import Path


def _load_root_env() -> Path:
    repo_root = Path(__file__).resolve().parents[3]
    env_path = repo_root / ".env"
    if env_path.is_file():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            trimmed = line.strip()
            if not trimmed or trimmed.startswith("#") or "=" not in trimmed:
                continue
            key, val = trimmed.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    return repo_root


REPO_ROOT = _load_root_env()


def _resolve_path(configured: str, default_rel: str) -> Path:
    raw = configured or default_rel
    p = Path(raw)
    if not p.is_absolute():
        p = (REPO_ROOT / p).resolve()
    return p


WORKSPACES_ROOT = _resolve_path(os.getenv("WORKSPACES_ROOT", "./workspaces"), "./workspaces")
SHARED_PIP_CACHE = WORKSPACES_ROOT / "shared_cache" / "pip"
BASE_VENV_DIR = WORKSPACES_ROOT / "base_venv"
RUNNER_TMP_ROOT = WORKSPACES_ROOT / ".runner_tmp"

EXECUTION_MODE = os.getenv("EXECUTION_MODE", "local").strip().lower()
INTERNAL_RUNNER_SECRET = os.getenv("INTERNAL_RUNNER_SECRET", "dev-internal-runner-secret-change-in-prod")
PHP_API_URL = os.getenv("PHP_API_URL", f"http://127.0.0.1:{os.getenv('PHP_API_PORT', '8080')}").rstrip("/")
EXECUTION_TIMEOUT_SEC = int(os.getenv("EXECUTION_TIMEOUT_SEC", "30"))
PIP_TIMEOUT_SEC = int(os.getenv("PIP_TIMEOUT_SEC", "120"))
MAX_MEMORY_MB = int(os.getenv("MAX_MEMORY_MB", "512"))
SANDBOX_DOCKER_IMAGE = os.getenv("SANDBOX_DOCKER_IMAGE", "pyprovider-sandbox:3.12")
PYTHON_BASE_BIN = os.getenv("PYTHON_BASE_BIN", sys.executable)


def venv_python_bin(venv_dir: Path) -> Path:
    if os.name == "nt":
        win_bin = venv_dir / "Scripts" / "python.exe"
        if win_bin.exists():
            return win_bin
    linux_bin = venv_dir / "bin" / "python"
    if linux_bin.exists():
        return linux_bin
    return venv_dir / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def venv_site_packages(venv_dir: Path) -> Path:
    if os.name == "nt":
        return venv_dir / "Lib" / "site-packages"
    candidates = list((venv_dir / "lib").glob("python*/site-packages"))
    if candidates:
        return candidates[0]
    return venv_dir / "lib" / "python3.12" / "site-packages"


for folder in (WORKSPACES_ROOT, SHARED_PIP_CACHE, RUNNER_TMP_ROOT):
    folder.mkdir(parents=True, exist_ok=True)


import asyncio
import json
import os
import re
import subprocess
from pathlib import Path

from fastapi import HTTPException

from .config import (
    BASE_VENV_DIR,
    PIP_TIMEOUT_SEC,
    PYTHON_BASE_BIN,
    SHARED_PIP_CACHE,
    WORKSPACES_ROOT,
    venv_python_bin,
    venv_site_packages,
)

IGNORED_CORE_PACKAGES = {"pip", "setuptools", "wheel"}
PROTECTED_PUBLIC_PACKAGES = {"pip", "setuptools", "wheel"}
PUBLIC_REQ_FILE = WORKSPACES_ROOT / "public_requirements.txt"
_public_pip_lock = asyncio.Lock()


def _pip_env() -> dict[str, str]:
    env = os.environ.copy()
    env["PIP_CACHE_DIR"] = str(SHARED_PIP_CACHE)
    env["PIP_DISABLE_PIP_VERSION_CHECK"] = "1"
    env["PYTHONUTF8"] = "1"
    return env


def ensure_base_venv() -> Path:
    py = venv_python_bin(BASE_VENV_DIR)
    if not py.exists():
        BASE_VENV_DIR.mkdir(parents=True, exist_ok=True)
        subprocess.run([PYTHON_BASE_BIN, "-m", "venv", str(BASE_VENV_DIR)], check=True)
    return BASE_VENV_DIR


def provision_project_venv(workspace_dir: Path) -> Path:
    ensure_base_venv()
    venv_dir = workspace_dir / ".venv"
    py = venv_python_bin(venv_dir)
    if not py.exists():
        subprocess.run([PYTHON_BASE_BIN, "-m", "venv", str(venv_dir)], check=True)

    # Link prewarmed base_venv packages via base_stack.pth so projects inherit NumPy/Pandas/Matplotlib instantly
    site_pkg = venv_site_packages(venv_dir)
    site_pkg.mkdir(parents=True, exist_ok=True)
    pth_file = site_pkg / "base_stack.pth"
    base_site = venv_site_packages(BASE_VENV_DIR).resolve()
    pth_file.write_text(str(base_site) + "\n", encoding="utf-8")
    return venv_dir


def resolve_execution_python(workspace_dir: Path, is_guest: bool) -> tuple[Path, str]:
    ensure_base_venv()
    if is_guest:
        return venv_python_bin(BASE_VENV_DIR), "base_venv"
    project_venv = workspace_dir / ".venv"
    py = venv_python_bin(project_venv)
    if not py.exists():
        provision_project_venv(workspace_dir)
        py = venv_python_bin(project_venv)
    return py, "project_venv"


def _run_pip_list(py_bin: Path, local_only: bool) -> list[dict]:
    if not py_bin.exists():
        return []
    args = [str(py_bin), "-m", "pip", "list", "--format=json"]
    if local_only:
        args.append("--local")
    proc = subprocess.run(args, capture_output=True, text=True, env=_pip_env(), timeout=30)
    if proc.returncode != 0:
        return []
    try:
        items = json.loads(proc.stdout or "[]")
    except json.JSONDecodeError:
        return []
    return [
        {"name": item["name"], "version": item["version"]}
        for item in items
        if item.get("name", "").lower() not in IGNORED_CORE_PACKAGES
    ]


def _cache_stats() -> dict:
    total_bytes = 0
    file_count = 0
    if SHARED_PIP_CACHE.exists():
        for p in SHARED_PIP_CACHE.rglob("*"):
            if p.is_file():
                file_count += 1
                try:
                    total_bytes += p.stat().st_size
                except OSError:
                    pass
    return {
        "cache_dir": str(SHARED_PIP_CACHE),
        "files": file_count,
        "size_mb": round(total_bytes / (1024 * 1024), 2),
    }


def list_packages_sync(workspace_dir: Path, is_guest: bool) -> dict:
    ensure_base_venv()
    base_pkgs = _run_pip_list(venv_python_bin(BASE_VENV_DIR), local_only=True)
    base_names = {p["name"].lower() for p in base_pkgs}

    project_pkgs: list[dict] = []
    if not is_guest:
        venv_dir = workspace_dir / ".venv"
        if not venv_python_bin(venv_dir).exists():
            provision_project_venv(workspace_dir)
        # Note: .venv's own site-packages holds project-specific installs; --local shows packages in .venv itself
        raw_local = _run_pip_list(venv_python_bin(venv_dir), local_only=True)
        # Filter out packages that are identical to base_venv unless user explicitly installed something into .venv
        local_site = venv_site_packages(venv_dir)
        dist_infos = {p.name.split("-")[0].lower().replace("_", "-") for p in local_site.glob("*.dist-info")}
        for item in raw_local:
            norm = item["name"].lower().replace("_", "-")
            if norm in dist_infos or norm not in base_names:
                project_pkgs.append(item)

    return {
        "base_packages": base_pkgs,
        "project_packages": project_pkgs,
        "cache_stats": _cache_stats(),
    }


def _extract_pkg_name(spec: str) -> str:
    return re.split(r"[=<>!~\[]", spec, maxsplit=1)[0].strip().lower().replace("_", "-")


async def _run_pip_command(py_bin: Path, cwd: Path, pip_args: list[str], timeout_sec: int = PIP_TIMEOUT_SEC) -> str:
    cmd = [str(py_bin), "-m", "pip", *pip_args]
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        cwd=str(cwd),
        env=_pip_env(),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    try:
        out_bytes, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout_sec)
    except asyncio.TimeoutError:
        proc.kill()
        raise HTTPException(status_code=504, detail="pip operation timed out")

    log = (out_bytes or b"").decode("utf-8", errors="replace")
    if proc.returncode != 0:
        raise HTTPException(status_code=422, detail=f"pip failed:\n{log[-2000:]}")
    return log


def _merge_requirements_file(req_path: Path, add_specs: list[str] | None = None, remove_pkg: str | None = None) -> str:
    existing_lines = req_path.read_text(encoding="utf-8").splitlines() if req_path.exists() else []
    entries: dict[str, str] = {}
    ordered_keys: list[str] = []

    for line in existing_lines:
        clean = line.strip()
        if not clean or clean.startswith("#"):
            continue
        k = _extract_pkg_name(clean)
        if k not in entries:
            ordered_keys.append(k)
        entries[k] = clean

    if add_specs:
        for spec in add_specs:
            k = _extract_pkg_name(spec)
            if k not in entries:
                ordered_keys.append(k)
            entries[k] = spec

    if remove_pkg:
        rk = _extract_pkg_name(remove_pkg)
        entries.pop(rk, None)
        ordered_keys = [k for k in ordered_keys if k != rk]

    content = "\n".join(entries[k] for k in ordered_keys if k in entries)
    if content:
        content += "\n"
    req_path.write_text(content, encoding="utf-8")
    return content


def _update_requirements_txt(workspace_dir: Path, add_specs: list[str] | None = None, remove_pkg: str | None = None) -> str:
    return _merge_requirements_file(workspace_dir / "requirements.txt", add_specs=add_specs, remove_pkg=remove_pkg)


async def install_packages(workspace_dir: Path, packages: list[str]) -> dict:
    venv_dir = provision_project_venv(workspace_dir)
    py_bin = venv_python_bin(venv_dir)
    log = await _run_pip_command(
        py_bin,
        workspace_dir,
        ["install", "--prefer-binary", "--no-input", *packages],
    )
    req_txt = _update_requirements_txt(workspace_dir, add_specs=packages)
    listed = list_packages_sync(workspace_dir, is_guest=False)
    return {
        "ok": True,
        "log": log,
        "requirements_txt": req_txt,
        **listed,
    }


async def sync_requirements(workspace_dir: Path) -> dict:
    venv_dir = provision_project_venv(workspace_dir)
    py_bin = venv_python_bin(venv_dir)
    req_path = workspace_dir / "requirements.txt"
    if not req_path.exists() or not req_path.read_text(encoding="utf-8").strip():
        listed = list_packages_sync(workspace_dir, is_guest=False)
        return {"ok": True, "log": "requirements.txt is empty — nothing to install.", **listed}

    log = await _run_pip_command(
        py_bin,
        workspace_dir,
        ["install", "--prefer-binary", "--no-input", "-r", str(req_path)],
    )
    listed = list_packages_sync(workspace_dir, is_guest=False)
    return {"ok": True, "log": log, **listed}


async def uninstall_package(workspace_dir: Path, package: str) -> dict:
    venv_dir = provision_project_venv(workspace_dir)
    py_bin = venv_python_bin(venv_dir)
    log = await _run_pip_command(py_bin, workspace_dir, ["uninstall", "-y", package], timeout_sec=60)
    req_txt = _update_requirements_txt(workspace_dir, remove_pkg=package)
    listed = list_packages_sync(workspace_dir, is_guest=False)
    return {
        "ok": True,
        "log": log,
        "requirements_txt": req_txt,
        **listed,
    }


def list_public_packages() -> dict:
    ensure_base_venv()
    pkgs = _run_pip_list(venv_python_bin(BASE_VENV_DIR), local_only=True)
    return {
        "python_version": "3.12",
        "packages": pkgs,
        "cache_stats": _cache_stats(),
    }


async def install_public_packages(packages: list[str]) -> dict:
    """Installs packages once into the shared public base_venv so all students/pages reuse them."""
    async with _public_pip_lock:
        ensure_base_venv()
        py_bin = venv_python_bin(BASE_VENV_DIR)
        log = await _run_pip_command(
            py_bin,
            WORKSPACES_ROOT,
            ["install", "--prefer-binary", "--no-input", *packages],
        )
        req_txt = _merge_requirements_file(PUBLIC_REQ_FILE, add_specs=packages)
        listed = list_public_packages()
        return {
            "ok": True,
            "log": log,
            "requirements_txt": req_txt,
            **listed,
        }


async def uninstall_public_package(package: str) -> dict:
    async with _public_pip_lock:
        if _extract_pkg_name(package) in PROTECTED_PUBLIC_PACKAGES:
            raise HTTPException(status_code=400, detail=f"Cannot uninstall core package: {package}")
        ensure_base_venv()
        py_bin = venv_python_bin(BASE_VENV_DIR)
        log = await _run_pip_command(py_bin, WORKSPACES_ROOT, ["uninstall", "-y", package], timeout_sec=60)
        req_txt = _merge_requirements_file(PUBLIC_REQ_FILE, remove_pkg=package)
        listed = list_public_packages()
        return {
            "ok": True,
            "log": log,
            "requirements_txt": req_txt,
            **listed,
        }


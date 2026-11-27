import asyncio
import os
import shutil
import time
import uuid
from pathlib import Path
from fastapi import HTTPException, WebSocket

from .config import (
    BASE_VENV_DIR,
    EXECUTION_MODE,
    EXECUTION_TIMEOUT_SEC,
    MAX_MEMORY_MB,
    RUNNER_TMP_ROOT,
    SANDBOX_DOCKER_IMAGE,
    venv_python_bin,
)
from .executor_docker import run_docker_session
from .executor_local import RICH_HOOK_PATH, _load_rich_outputs, run_local_session
from .security import resolve_safe_entrypoint, sanitize_package_specs
from .venv_manager import (
    _extract_pkg_name,
    ensure_base_venv,
    install_public_packages,
    list_public_packages,
)

MAX_PUBLIC_FILE_BYTES = 512 * 1024


def _safe_rel_path(raw: str) -> str:
    clean = raw.replace("\\", "/").strip("/")
    if not clean or "\0" in clean:
        raise HTTPException(status_code=400, detail="Invalid file path")
    parts = clean.split("/")
    if any(p in ("", ".", "..") or p.lower() in (".venv", "venv", "__pycache__", ".git") for p in parts):
        raise HTTPException(status_code=400, detail=f"Unsafe file path: {raw}")
    return "/".join(parts)


def _materialize_public_workspace(
    code: str | None,
    files: dict[str, str] | None,
    entrypoint: str,
) -> tuple[Path, str, str]:
    run_id = uuid.uuid4().hex[:16]
    ws_dir = (RUNNER_TMP_ROOT / f"pubws_{run_id}").resolve()
    ws_dir.mkdir(parents=True, exist_ok=True)

    entry_clean = _safe_rel_path(entrypoint or "main.py")
    written: dict[str, str] = {}

    if files:
        for raw_path, content in files.items():
            rel = _safe_rel_path(raw_path)
            text = str(content)
            if len(text.encode("utf-8")) > MAX_PUBLIC_FILE_BYTES:
                raise HTTPException(status_code=413, detail=f"File exceeds 512 KB limit: {rel}")
            written[rel] = text

    if code is not None:
        text = str(code)
        if len(text.encode("utf-8")) > MAX_PUBLIC_FILE_BYTES:
            raise HTTPException(status_code=413, detail="Code exceeds 512 KB limit")
        written[entry_clean] = text

    if not written:
        raise HTTPException(status_code=422, detail="Provide 'code' or 'files' to execute")

    if entry_clean not in written:
        entry_clean = next((k for k in written if k.endswith(".py")), next(iter(written)))

    for rel, text in written.items():
        target = (ws_dir / rel).resolve()
        if ws_dir not in target.parents:
            raise HTTPException(status_code=403, detail="Path escapes workspace")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")

    return ws_dir, entry_clean, run_id


async def _ensure_public_packages(packages: list[str] | None) -> list[str]:
    if not packages:
        return []
    specs = sanitize_package_specs(packages)
    current = list_public_packages()["packages"]
    installed_names = {p["name"].lower().replace("_", "-") for p in current}

    missing: list[str] = []
    for spec in specs:
        has_constraint = any(op in spec for op in ("=", "<", ">", "!", "~"))
        norm = _extract_pkg_name(spec)
        if has_constraint or norm not in installed_names:
            missing.append(spec)

    if missing:
        await install_public_packages(missing)
    return missing


async def execute_public_rest(
    code: str | None = None,
    files: dict[str, str] | None = None,
    entrypoint: str = "main.py",
    stdin: str = "",
    packages: list[str] | None = None,
    timeout_sec: int | None = None,
) -> dict:
    """
    Executes arbitrary Python code against the persistent shared public environment (base_venv)
    with zero authentication required and returns JSON stdout, stderr, timing, and rich outputs.
    """
    installed_now = await _ensure_public_packages(packages)
    ws_dir, entry_rel, run_id = _materialize_public_workspace(code, files, entrypoint)
    artifact_dir = (RUNNER_TMP_ROOT / f"pubart_{run_id}").resolve()
    artifact_dir.mkdir(parents=True, exist_ok=True)

    eff_timeout = max(1, min(int(timeout_sec or EXECUTION_TIMEOUT_SEC), EXECUTION_TIMEOUT_SEC))

    try:
        ensure_base_venv()
        entry_path = resolve_safe_entrypoint(ws_dir, entry_rel)

        if EXECUTION_MODE == "docker":
            shutil.copy2(RICH_HOOK_PATH, artifact_dir / "rich_hook.py")
            cmd = [
                "docker", "run", "--rm", "-i",
                "--name", f"pypub_{run_id}",
                "--network=none",
                "--cap-drop=ALL",
                "--security-opt=no-new-privileges:true",
                "--user", "10001:10001",
                "--cpus=1.0",
                f"--memory={MAX_MEMORY_MB}m",
                f"--memory-swap={MAX_MEMORY_MB}m",
                "--pids-limit=64",
                "-w", "/workspace",
                "-v", f"{ws_dir}:/workspace:rw",
                "-v", f"{artifact_dir}:/tmp/pyartifacts:rw",
                "-e", f"_PYSTUDIO_TARGET=/workspace/{entry_rel}",
                "-e", "_PYSTUDIO_ARTIFACTS=/tmp/pyartifacts",
                "-e", "PYTHONUNBUFFERED=1",
                "-e", "MPLCONFIGDIR=/tmp/pyartifacts/mpl",
                "-e", "OPENBLAS_NUM_THREADS=1",
                "-e", "OMP_NUM_THREADS=1",
                "-e", "MKL_NUM_THREADS=1",
                "-e", "NUMEXPR_NUM_THREADS=1",
                SANDBOX_DOCKER_IMAGE,
                "/opt/base_venv/bin/python", "-u", "/tmp/pyartifacts/rich_hook.py",
            ]
            env = os.environ.copy()
        else:
            py_bin = venv_python_bin(BASE_VENV_DIR)
            cmd = [str(py_bin), "-u", str(RICH_HOOK_PATH)]
            env = os.environ.copy()
            env["_PYSTUDIO_TARGET"] = str(entry_path)
            env["_PYSTUDIO_ARTIFACTS"] = str(artifact_dir)
            env["PYTHONUNBUFFERED"] = "1"
            env["PYTHONIOENCODING"] = "utf-8"
            env["OPENBLAS_NUM_THREADS"] = "1"
            env["OMP_NUM_THREADS"] = "1"
            env["MKL_NUM_THREADS"] = "1"
            env["NUMEXPR_NUM_THREADS"] = "1"
            env["OPENBLAS_VERBOSE"] = "0"

        start_ts = time.perf_counter()
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            cwd=str(ws_dir),
            env=env,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )

        timed_out = False
        try:
            out_b, err_b = await asyncio.wait_for(
                proc.communicate(input=(stdin or "").encode("utf-8")),
                timeout=eff_timeout,
            )
        except asyncio.TimeoutError:
            timed_out = True
            if EXECUTION_MODE == "docker":
                await asyncio.create_subprocess_exec("docker", "rm", "-f", f"pypub_{run_id}")
            else:
                proc.kill()
            out_b, err_b = await proc.communicate()

        duration_ms = int((time.perf_counter() - start_ts) * 1000)
        stdout = (out_b or b"").decode("utf-8", errors="replace")
        stderr = (err_b or b"").decode("utf-8", errors="replace")
        if timed_out:
            stderr += f"\n[Process killed: exceeded {eff_timeout}s execution timeout]\n"
            status = "timeout"
        elif proc.returncode == 0:
            status = "completed"
        else:
            status = "failed"

        rich_outputs = _load_rich_outputs(artifact_dir)
        return {
            "ok": status == "completed",
            "run_id": run_id,
            "status": status,
            "exit_code": proc.returncode,
            "duration_ms": duration_ms,
            "stdout": stdout,
            "stderr": stderr,
            "rich_outputs": rich_outputs,
            "installed_packages": installed_now,
        }
    finally:
        shutil.rmtree(ws_dir, ignore_errors=True)
        shutil.rmtree(artifact_dir, ignore_errors=True)


async def run_public_ws(websocket: WebSocket) -> None:
    """
    Zero-auth streaming WebSocket runner against the shared public environment.
    Expects first JSON message: { code?, files?, entrypoint?, packages? }.
    """
    await websocket.accept()
    ws_dir: Path | None = None
    try:
        init = await asyncio.wait_for(websocket.receive_json(), timeout=15.0)
        packages = init.get("packages")
        if packages:
            await websocket.send_json({
                "type": "stdout",
                "data": f"Ensuring public packages: {', '.join(packages)}...\n",
            })
            await _ensure_public_packages(packages)

        ws_dir, entry_rel, run_id = _materialize_public_workspace(
            code=init.get("code"),
            files=init.get("files"),
            entrypoint=str(init.get("entrypoint") or "main.py"),
        )

        if EXECUTION_MODE == "docker":
            await run_docker_session(websocket, ws_dir, entry_rel, run_id, is_guest=True)
        else:
            await run_local_session(websocket, ws_dir, entry_rel, run_id, is_guest=True)
    except Exception as exc:
        try:
            await websocket.send_json({"type": "stderr", "data": f"[Error] {exc}\n"})
            await websocket.send_json({"type": "exit", "status": "failed", "exit_code": 1, "duration_ms": 0})
        except Exception:
            pass
    finally:
        if ws_dir is not None:
            shutil.rmtree(ws_dir, ignore_errors=True)


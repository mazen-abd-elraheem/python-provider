import asyncio
import shutil
import time
from pathlib import Path
from fastapi import WebSocket

from .config import (
    EXECUTION_TIMEOUT_SEC,
    MAX_MEMORY_MB,
    RUNNER_TMP_ROOT,
    SANDBOX_DOCKER_IMAGE,
)
from .executor_local import RICH_HOOK_PATH, _load_rich_outputs
from .security import resolve_safe_entrypoint


async def run_docker_session(
    ws: WebSocket,
    workspace_dir: Path,
    entrypoint: str,
    run_uid: str,
    is_guest: bool,
) -> dict:
    """
    Production hardened Docker sandbox executor.
    - Runs as non-root UID 10001
    - Disables network (--network=none) during script execution
    - Caps CPU (--cpus=1.0), RAM (--memory), PIDs (--pids-limit=64)
    - Mounts only the isolated workspace + temporary artifact directory (never DB/PHP secrets)
    """
    resolve_safe_entrypoint(workspace_dir, entrypoint)
    artifact_dir = RUNNER_TMP_ROOT / f"run_{run_uid}"
    if artifact_dir.exists():
        shutil.rmtree(artifact_dir, ignore_errors=True)
    artifact_dir.mkdir(parents=True, exist_ok=True)
    hook_copy = artifact_dir / "rich_hook.py"
    shutil.copy2(RICH_HOOK_PATH, hook_copy)

    python_cmd = "/workspace/.venv/bin/python" if (not is_guest and (workspace_dir / ".venv" / "bin" / "python").exists()) else "/opt/base_venv/bin/python"

    docker_cmd = [
        "docker", "run", "--rm", "-i",
        "--name", f"pyrun_{run_uid}",
        "--network=none",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges:true",
        "--user", "10001:10001",
        "--cpus=1.0",
        f"--memory={MAX_MEMORY_MB}m",
        f"--memory-swap={MAX_MEMORY_MB}m",
        "--pids-limit=64",
        "-w", "/workspace",
        "-v", f"{workspace_dir.resolve()}:/workspace:rw",
        "-v", f"{artifact_dir.resolve()}:/tmp/pyartifacts:rw",
        "-e", f"_PYSTUDIO_TARGET=/workspace/{entrypoint}",
        "-e", "_PYSTUDIO_ARTIFACTS=/tmp/pyartifacts",
        "-e", "PYTHONUNBUFFERED=1",
        "-e", "MPLCONFIGDIR=/tmp/pyartifacts/mpl",
        "-e", "OPENBLAS_NUM_THREADS=1",
        "-e", "OMP_NUM_THREADS=1",
        "-e", "MKL_NUM_THREADS=1",
        "-e", "NUMEXPR_NUM_THREADS=1",
        SANDBOX_DOCKER_IMAGE,
        python_cmd, "-u", "/tmp/pyartifacts/rich_hook.py",
    ]

    await ws.send_json({
        "type": "status",
        "status": "running",
        "run_uid": run_uid,
        "env_kind": "docker_base" if is_guest else "docker_venv",
        "entrypoint": entrypoint,
    })

    start_ts = time.perf_counter()
    proc = await asyncio.create_subprocess_exec(
        *docker_cmd,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    stdout_buf: list[str] = []
    stderr_buf: list[str] = []
    stopped_by_user = False
    timed_out = False
    sent_artifact_ids: set[str] = set()

    async def pump_stream(stream, kind: str, collector: list[str]) -> None:
        if stream is None:
            return
        while True:
            chunk = await stream.read(4096)
            if not chunk:
                break
            text = chunk.decode("utf-8", errors="replace")
            collector.append(text)
            await ws.send_json({"type": kind, "data": text})

    async def pump_artifacts() -> None:
        while proc.returncode is None:
            for item in _load_rich_outputs(artifact_dir):
                aid = str(item.get("id", ""))
                if aid and aid not in sent_artifact_ids:
                    sent_artifact_ids.add(aid)
                    await ws.send_json({"type": "rich_output", "item": item})
            await asyncio.sleep(0.25)

    async def listen_client() -> None:
        nonlocal stopped_by_user
        try:
            while proc.returncode is None:
                msg = await ws.receive_json()
                mtype = msg.get("type")
                if mtype == "stdin" and proc.stdin is not None:
                    proc.stdin.write(str(msg.get("data", "")).encode("utf-8"))
                    await proc.stdin.drain()
                elif mtype == "stop":
                    stopped_by_user = True
                    await asyncio.create_subprocess_exec("docker", "rm", "-f", f"pyrun_{run_uid}")
                    break
        except Exception:
            pass

    async def watchdog() -> None:
        nonlocal timed_out
        await asyncio.sleep(EXECUTION_TIMEOUT_SEC)
        if proc.returncode is None:
            timed_out = True
            await asyncio.create_subprocess_exec("docker", "rm", "-f", f"pyrun_{run_uid}")

    tasks = [
        asyncio.create_task(pump_stream(proc.stdout, "stdout", stdout_buf)),
        asyncio.create_task(pump_stream(proc.stderr, "stderr", stderr_buf)),
        asyncio.create_task(pump_artifacts()),
    ]
    client_task = asyncio.create_task(listen_client())
    timeout_task = asyncio.create_task(watchdog())

    exit_code = await proc.wait()
    timeout_task.cancel()
    client_task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)

    all_artifacts = _load_rich_outputs(artifact_dir)
    for item in all_artifacts:
        aid = str(item.get("id", ""))
        if aid and aid not in sent_artifact_ids:
            sent_artifact_ids.add(aid)
            await ws.send_json({"type": "rich_output", "item": item})

    duration_ms = int((time.perf_counter() - start_ts) * 1000)
    status = "timeout" if timed_out else ("stopped" if stopped_by_user else ("completed" if exit_code == 0 else "failed"))

    await ws.send_json({
        "type": "exit",
        "status": status,
        "exit_code": exit_code,
        "duration_ms": duration_ms,
    })

    shutil.rmtree(artifact_dir, ignore_errors=True)
    db_artifacts = [{k: v for k, v in item.items() if k != "data_url"} for item in all_artifacts]
    return {
        "run_uid": run_uid,
        "status": status,
        "exit_code": exit_code,
        "duration_ms": duration_ms,
        "stdout_excerpt": "".join(stdout_buf)[-20000:],
        "stderr_excerpt": "".join(stderr_buf)[-20000:],
        "rich_outputs": db_artifacts,
    }


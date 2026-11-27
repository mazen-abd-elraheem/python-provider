import asyncio
import base64
import json
import os
import shutil
import time
from pathlib import Path
from fastapi import WebSocket

from .config import EXECUTION_TIMEOUT_SEC, RUNNER_TMP_ROOT
from .security import resolve_safe_entrypoint
from .venv_manager import resolve_execution_python

RICH_HOOK_PATH = Path(__file__).resolve().parent / "rich_hook.py"


def _load_rich_outputs(artifact_dir: Path) -> list[dict]:
    manifest = artifact_dir / "manifest.jsonl"
    if not manifest.exists():
        return []
    items: list[dict] = []
    for line in manifest.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            continue
        if entry.get("type") == "image":
            img_path = artifact_dir / str(entry.get("filename", ""))
            if img_path.is_file():
                b64 = base64.b64encode(img_path.read_bytes()).decode("ascii")
                entry["data_url"] = f"data:image/png;base64,{b64}"
        items.append(entry)
    return items


async def run_local_session(
    ws: WebSocket,
    workspace_dir: Path,
    entrypoint: str,
    run_uid: str,
    is_guest: bool,
) -> dict:
    py_bin, env_kind = resolve_execution_python(workspace_dir, is_guest=is_guest)
    entry_path = resolve_safe_entrypoint(workspace_dir, entrypoint)

    artifact_dir = RUNNER_TMP_ROOT / f"run_{run_uid}"
    if artifact_dir.exists():
        shutil.rmtree(artifact_dir, ignore_errors=True)
    artifact_dir.mkdir(parents=True, exist_ok=True)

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

    await ws.send_json({
        "type": "status",
        "status": "running",
        "run_uid": run_uid,
        "env_kind": env_kind,
        "entrypoint": entrypoint,
    })

    start_ts = time.perf_counter()
    proc = await asyncio.create_subprocess_exec(
        str(py_bin),
        "-u",
        str(RICH_HOOK_PATH),
        cwd=str(workspace_dir),
        env=env,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    stdout_buf: list[str] = []
    stderr_buf: list[str] = []
    stopped_by_user = False
    timed_out = False
    sent_artifact_ids: set[str] = set()

    async def pump_stream(stream: asyncio.StreamReader | None, kind: str, collector: list[str]) -> None:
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
                    data = str(msg.get("data", ""))
                    proc.stdin.write(data.encode("utf-8"))
                    await proc.stdin.drain()
                elif mtype == "stop":
                    stopped_by_user = True
                    proc.kill()
                    break
        except Exception:
            pass

    async def watchdog() -> None:
        nonlocal timed_out
        await asyncio.sleep(EXECUTION_TIMEOUT_SEC)
        if proc.returncode is None:
            timed_out = True
            proc.kill()

    stdout_task = asyncio.create_task(pump_stream(proc.stdout, "stdout", stdout_buf))
    stderr_task = asyncio.create_task(pump_stream(proc.stderr, "stderr", stderr_buf))
    artifact_task = asyncio.create_task(pump_artifacts())
    client_task = asyncio.create_task(listen_client())
    timeout_task = asyncio.create_task(watchdog())

    exit_code = await proc.wait()
    timeout_task.cancel()
    client_task.cancel()
    await asyncio.gather(stdout_task, stderr_task, artifact_task, return_exceptions=True)

    # Flush any final artifacts produced right before exit
    all_artifacts = _load_rich_outputs(artifact_dir)
    for item in all_artifacts:
        aid = str(item.get("id", ""))
        if aid and aid not in sent_artifact_ids:
            sent_artifact_ids.add(aid)
            await ws.send_json({"type": "rich_output", "item": item})

    duration_ms = int((time.perf_counter() - start_ts) * 1000)

    if timed_out:
        status = "timeout"
        await ws.send_json({"type": "stderr", "data": f"\n[Process killed: exceeded {EXECUTION_TIMEOUT_SEC}s execution timeout]\n"})
    elif stopped_by_user:
        status = "stopped"
    elif exit_code == 0:
        status = "completed"
    else:
        status = "failed"

    # Strip base64 payload from persisted DB summary to keep MySQL compact
    db_artifacts = [{k: v for k, v in item.items() if k != "data_url"} for item in all_artifacts]

    await ws.send_json({
        "type": "exit",
        "status": status,
        "exit_code": exit_code,
        "duration_ms": duration_ms,
    })

    shutil.rmtree(artifact_dir, ignore_errors=True)

    return {
        "run_uid": run_uid,
        "status": status,
        "exit_code": exit_code,
        "duration_ms": duration_ms,
        "stdout_excerpt": "".join(stdout_buf)[-20000:],
        "stderr_excerpt": "".join(stderr_buf)[-20000:],
        "rich_outputs": db_artifacts,
    }


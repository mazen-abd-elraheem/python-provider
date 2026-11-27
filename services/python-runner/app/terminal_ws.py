import asyncio
import os
from pathlib import Path
from fastapi import WebSocket

from .config import EXECUTION_MODE, SANDBOX_DOCKER_IMAGE
from .venv_manager import resolve_execution_python


async def run_terminal_session(ws: WebSocket, workspace_dir: Path, is_guest: bool) -> None:
    """
    Provides an interactive Python REPL / workspace shell session over WebSocket.
    Runs inside the project's .venv (or base_venv for guests) in the workspace directory.
    """
    py_bin, env_kind = resolve_execution_python(workspace_dir, is_guest=is_guest)

    if EXECUTION_MODE == "docker":
        docker_py = "/workspace/.venv/bin/python" if (not is_guest and (workspace_dir / ".venv" / "bin" / "python").exists()) else "/opt/base_venv/bin/python"
        cmd = [
            "docker", "run", "--rm", "-i",
            "--network=none",
            "--user", "10001:10001",
            "--cpus=0.5",
            "--memory=256m",
            "--pids-limit=32",
            "-w", "/workspace",
            "-v", f"{workspace_dir.resolve()}:/workspace:rw",
            SANDBOX_DOCKER_IMAGE,
            docker_py, "-i", "-u",
        ]
        env = os.environ.copy()
    else:
        # Interactive Python REPL bound to the project's .venv
        cmd = [str(py_bin), "-i", "-u"]
        env = os.environ.copy()
        env["PYTHONUNBUFFERED"] = "1"
        env["PYTHONIOENCODING"] = "utf-8"
        env["OPENBLAS_NUM_THREADS"] = "1"
        env["OMP_NUM_THREADS"] = "1"
        env["MKL_NUM_THREADS"] = "1"
        env["NUMEXPR_NUM_THREADS"] = "1"

    await ws.send_json({
        "type": "ready",
        "env_kind": env_kind,
        "banner": f"PyStudio Interactive Python REPL ({env_kind}) — cwd: {workspace_dir.name}\n",
    })

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        cwd=str(workspace_dir),
        env=env,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    async def pump(stream, stream_type: str) -> None:
        if stream is None:
            return
        while True:
            chunk = await stream.read(2048)
            if not chunk:
                break
            await ws.send_json({"type": stream_type, "data": chunk.decode("utf-8", errors="replace")})

    t_out = asyncio.create_task(pump(proc.stdout, "stdout"))
    t_err = asyncio.create_task(pump(proc.stderr, "stderr"))

    try:
        while proc.returncode is None:
            msg = await ws.receive_json()
            if msg.get("type") == "input" and proc.stdin is not None:
                data = str(msg.get("data", ""))
                proc.stdin.write(data.encode("utf-8"))
                await proc.stdin.drain()
            elif msg.get("type") == "close":
                proc.kill()
                break
    except Exception:
        if proc.returncode is None:
            proc.kill()
    finally:
        await asyncio.gather(t_out, t_err, return_exceptions=True)


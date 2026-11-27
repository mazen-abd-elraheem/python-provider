import httpx
from fastapi import FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .config import EXECUTION_MODE, INTERNAL_RUNNER_SECRET, PHP_API_URL
from .executor_docker import run_docker_session
from .executor_local import run_local_session
from .public_runner import execute_public_rest, run_public_ws
from .security import resolve_safe_workspace, sanitize_package_specs, verify_internal_secret, verify_ticket
from .terminal_ws import run_terminal_session
from .venv_manager import (
    ensure_base_venv,
    install_packages,
    install_public_packages,
    list_packages_sync,
    list_public_packages,
    provision_project_venv,
    sync_requirements,
    uninstall_package,
    uninstall_public_package,
)

app = FastAPI(title="PyStudio Execution Runner", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup() -> None:
    ensure_base_venv()


class WorkspaceReq(BaseModel):
    workspace_rel: str
    is_guest: bool = False


class InstallReq(BaseModel):
    workspace_rel: str
    packages: list[str]


class UninstallReq(BaseModel):
    workspace_rel: str
    package: str


class PublicRunReq(BaseModel):
    code: str | None = None
    files: dict[str, str] | None = None
    entrypoint: str = "main.py"
    stdin: str = ""
    packages: list[str] | None = None
    timeout_sec: int | None = None


class PublicInstallReq(BaseModel):
    packages: list[str]


class PublicUninstallReq(BaseModel):
    package: str


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "python-runner",
        "execution_mode": EXECUTION_MODE,
    }


@app.post("/internal/envs/provision")
def api_provision(req: WorkspaceReq, x_internal_secret: str | None = Header(default=None)):
    verify_internal_secret(x_internal_secret)
    ws_dir = resolve_safe_workspace(req.workspace_rel)
    venv_dir = provision_project_venv(ws_dir)
    return {"ok": True, "venv_dir": str(venv_dir)}


@app.post("/internal/envs/packages")
def api_packages(req: WorkspaceReq, x_internal_secret: str | None = Header(default=None)):
    verify_internal_secret(x_internal_secret)
    ws_dir = resolve_safe_workspace(req.workspace_rel)
    return list_packages_sync(ws_dir, is_guest=req.is_guest)


@app.post("/internal/envs/install")
async def api_install(req: InstallReq, x_internal_secret: str | None = Header(default=None)):
    verify_internal_secret(x_internal_secret)
    ws_dir = resolve_safe_workspace(req.workspace_rel)
    specs = sanitize_package_specs(req.packages)
    return await install_packages(ws_dir, specs)


@app.post("/internal/envs/sync-requirements")
async def api_sync_req(req: WorkspaceReq, x_internal_secret: str | None = Header(default=None)):
    verify_internal_secret(x_internal_secret)
    ws_dir = resolve_safe_workspace(req.workspace_rel)
    return await sync_requirements(ws_dir)


@app.post("/internal/envs/uninstall")
async def api_uninstall(req: UninstallReq, x_internal_secret: str | None = Header(default=None)):
    verify_internal_secret(x_internal_secret)
    ws_dir = resolve_safe_workspace(req.workspace_rel)
    specs = sanitize_package_specs([req.package])
    return await uninstall_package(ws_dir, specs[0])


async def _report_completion_to_php(summary: dict) -> None:
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            await client.post(
                f"{PHP_API_URL}/api/internal/runs/complete",
                json=summary,
                headers={"X-Internal-Secret": INTERNAL_RUNNER_SECRET},
            )
    except Exception:
        pass


@app.websocket("/ws/run")
async def ws_run(websocket: WebSocket, ticket: str = Query(...)):
    await websocket.accept()
    try:
        claims = verify_ticket(ticket)
        if claims.get("kind") != "run":
            raise ValueError("Invalid ticket kind")
        ws_dir = resolve_safe_workspace(str(claims["workspace_rel"]))
        entrypoint = str(claims["entrypoint"])
        run_uid = str(claims["run_uid"])
        is_guest = bool(claims.get("is_guest", False))
    except Exception as exc:
        await websocket.send_json({"type": "error", "message": str(exc)})
        await websocket.close(code=1008)
        return

    try:
        if EXECUTION_MODE == "docker":
            summary = await run_docker_session(websocket, ws_dir, entrypoint, run_uid, is_guest)
        else:
            summary = await run_local_session(websocket, ws_dir, entrypoint, run_uid, is_guest)
        await _report_completion_to_php(summary)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        await websocket.send_json({"type": "stderr", "data": f"\n[Runner error] {exc}\n"})
        await websocket.send_json({"type": "exit", "status": "failed", "exit_code": 1, "duration_ms": 0})
        await _report_completion_to_php({
            "run_uid": run_uid,
            "status": "failed",
            "exit_code": 1,
            "duration_ms": 0,
            "stderr_excerpt": str(exc),
        })


@app.websocket("/ws/terminal")
async def ws_terminal(websocket: WebSocket, ticket: str = Query(...)):
    await websocket.accept()
    try:
        claims = verify_ticket(ticket)
        if claims.get("kind") != "terminal":
            raise ValueError("Invalid ticket kind")
        ws_dir = resolve_safe_workspace(str(claims["workspace_rel"]))
        is_guest = bool(claims.get("is_guest", False))
    except Exception as exc:
        await websocket.send_json({"type": "error", "message": str(exc)})
        await websocket.close(code=1008)
        return

    try:
        await run_terminal_session(websocket, ws_dir, is_guest)
    except WebSocketDisconnect:
        pass


# =========================================================================
# Zero-Auth Public Student Provider API & Public Shared Environment
# =========================================================================

@app.get("/api/public/health")
def public_health():
    pkgs = list_public_packages()
    return {
        "status": "ok",
        "service": "pystudio-public-provider",
        "execution_mode": EXECUTION_MODE,
        "python_version": pkgs["python_version"],
        "public_packages_count": len(pkgs["packages"]),
    }


@app.get("/api/public/packages")
def public_list_packages():
    return list_public_packages()


@app.post("/api/public/packages/install")
async def public_install_packages(req: PublicInstallReq):
    specs = sanitize_package_specs(req.packages)
    return await install_public_packages(specs)


@app.post("/api/public/packages/uninstall")
async def public_uninstall_package(req: PublicUninstallReq):
    specs = sanitize_package_specs([req.package])
    return await uninstall_public_package(specs[0])


@app.post("/api/public/run")
@app.post("/api/v1/run")
async def public_run_code(req: PublicRunReq):
    return await execute_public_rest(
        code=req.code,
        files=req.files,
        entrypoint=req.entrypoint,
        stdin=req.stdin,
        packages=req.packages,
        timeout_sec=req.timeout_sec,
    )


@app.websocket("/ws/public/run")
async def ws_public_run(websocket: WebSocket):
    try:
        await run_public_ws(websocket)
    except WebSocketDisconnect:
        pass


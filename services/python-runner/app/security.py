import base64
import hashlib
import hmac
import json
import re
import time
from pathlib import Path
from fastapi import HTTPException

from .config import INTERNAL_RUNNER_SECRET, WORKSPACES_ROOT

PKG_SPEC_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._\-\[\],=<>!~*]{0,120}$")


def verify_internal_secret(provided: str | None) -> None:
    if not provided or not hmac.compare_digest(provided, INTERNAL_RUNNER_SECRET):
        raise HTTPException(status_code=403, detail="Forbidden internal request")


def _b64url_decode(segment: str) -> bytes:
    pad = "=" * ((4 - len(segment) % 4) % 4)
    return base64.urlsafe_b64decode(segment + pad)


def verify_ticket(token: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Malformed execution ticket")
    header_b64, payload_b64, sig_b64 = parts
    signing_input = f"{header_b64}.{payload_b64}".encode("utf-8")
    expected_sig = hmac.new(INTERNAL_RUNNER_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    provided_sig = _b64url_decode(sig_b64)
    if not hmac.compare_digest(expected_sig, provided_sig):
        raise ValueError("Invalid execution ticket signature")

    claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    if float(claims.get("exp", 0)) < time.time():
        raise ValueError("Execution ticket expired")
    return claims


def resolve_safe_workspace(workspace_rel: str) -> Path:
    clean = workspace_rel.replace("\\", "/").strip("/")
    if not clean or ".." in clean.split("/") or clean.startswith("."):
        raise HTTPException(status_code=400, detail="Invalid workspace path")
    target = (WORKSPACES_ROOT / clean).resolve()
    root_resolved = WORKSPACES_ROOT.resolve()
    if target == root_resolved or root_resolved not in target.parents:
        raise HTTPException(status_code=403, detail="Workspace path escapes sandbox root")
    target.mkdir(parents=True, exist_ok=True)
    return target


def resolve_safe_entrypoint(workspace_dir: Path, entrypoint: str) -> Path:
    clean = entrypoint.replace("\\", "/").strip("/")
    if not clean or ".." in clean.split("/") or "\0" in clean:
        raise ValueError("Invalid entrypoint path")
    target = (workspace_dir / clean).resolve()
    ws_resolved = workspace_dir.resolve()
    if ws_resolved not in target.parents:
        raise ValueError("Entrypoint escapes workspace")
    if not target.is_file():
        raise FileNotFoundError(f"Entrypoint file not found: {clean}")
    return target


def sanitize_package_specs(packages: list[str]) -> list[str]:
    cleaned: list[str] = []
    for raw in packages:
        spec = raw.strip()
        if not spec:
            continue
        if spec.startswith("-") or "://" in spec or "/" in spec or "\\" in spec:
            raise HTTPException(status_code=422, detail=f"Unsupported or unsafe package spec: {spec}")
        if not PKG_SPEC_RE.match(spec):
            raise HTTPException(status_code=422, detail=f"Invalid PyPI package specification: {spec}")
        cleaned.append(spec)
    if not cleaned:
        raise HTTPException(status_code=422, detail="No valid packages provided")
    return cleaned


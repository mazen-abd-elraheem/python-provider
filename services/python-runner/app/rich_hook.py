"""
Runtime bootstrap harness executed by the Python runner.
- Forces UTF-8 streaming output and Agg headless backend for Matplotlib.
- Hooks matplotlib.pyplot.show() (and remaining figures at exit) to export PNG artifacts.
- Exposes a clean `display(obj)` builtin for Pandas DataFrames / tabular metrics.
"""
import atexit
import builtins
import importlib.abc
import json
import os
import runpy
import sys
from pathlib import Path

for stream_name in ("stdout", "stderr"):
    stream = getattr(sys, stream_name, None)
    if stream and hasattr(stream, "reconfigure"):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
        except Exception:
            pass

os.environ["MPLBACKEND"] = "Agg"
os.environ["PYTHONUNBUFFERED"] = "1"

TARGET_SCRIPT = os.environ.pop("_PYSTUDIO_TARGET", "")
ARTIFACT_DIR = Path(os.environ.pop("_PYSTUDIO_ARTIFACTS", ""))
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
MANIFEST_PATH = ARTIFACT_DIR / "manifest.jsonl"

_artifact_seq = 0
_patched_plt = False


def _emit_manifest(item: dict) -> None:
    with MANIFEST_PATH.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(item, ensure_ascii=False) + "\n")


def _capture_open_figures(plt_mod) -> None:
    global _artifact_seq
    fignums = list(plt_mod.get_fignums())
    for num in fignums:
        fig = plt_mod.figure(num)
        if not fig.get_axes():
            continue
        _artifact_seq += 1
        fname = f"plot_{_artifact_seq}.png"
        out_path = ARTIFACT_DIR / fname
        title = ""
        if getattr(fig, "_suptitle", None) is not None:
            title = fig._suptitle.get_text() or ""
        elif fig.get_axes():
            title = fig.get_axes()[0].get_title() or f"Figure {num}"
        fig.savefig(out_path, format="png", bbox_inches="tight", facecolor=fig.get_facecolor())
        _emit_manifest({
            "id": f"fig_{_artifact_seq}",
            "type": "image",
            "filename": fname,
            "mime": "image/png",
            "title": title or f"Plot {_artifact_seq}",
        })
        plt_mod.close(fig)


def _patch_pyplot(plt_mod) -> None:
    global _patched_plt
    if _patched_plt:
        return
    _patched_plt = True
    try:
        plt_mod.switch_backend("Agg")
    except Exception:
        pass

    def _pystudio_show(*args, **kwargs):
        _capture_open_figures(plt_mod)

    plt_mod.show = _pystudio_show
    atexit.register(lambda: _capture_open_figures(plt_mod))


class _MatplotlibHookLoader(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path, target=None):
        return None


def _ensure_matplotlib_patched():
    if "matplotlib.pyplot" in sys.modules:
        _patch_pyplot(sys.modules["matplotlib.pyplot"])


_original_import = builtins.__import__


def _hooked_import(name, globals=None, locals=None, fromlist=(), level=0):
    mod = _original_import(name, globals, locals, fromlist, level)
    if name == "matplotlib.pyplot" or (name == "matplotlib" and fromlist and "pyplot" in fromlist):
        _ensure_matplotlib_patched()
    return mod


builtins.__import__ = _hooked_import


def _pystudio_display(obj, title: str | None = None):
    global _artifact_seq
    cls_name = type(obj).__name__
    mod_name = type(obj).__module__
    if mod_name.startswith("pandas") and cls_name in ("DataFrame", "Series"):
        df = obj.to_frame() if cls_name == "Series" else obj
        preview = df.head(100)
        _artifact_seq += 1
        _emit_manifest({
            "id": f"tbl_{_artifact_seq}",
            "type": "table",
            "title": title or f"DataFrame ({len(df)} rows × {len(df.columns)} cols)",
            "columns": [str(c) for c in preview.columns.tolist()],
            "rows": json.loads(preview.to_json(orient="values", date_format="iso", default_handler=str)),
            "total_rows": int(len(df)),
        })
        return
    print(repr(obj))


builtins.display = _pystudio_display

if TARGET_SCRIPT:
    target_path = Path(TARGET_SCRIPT).resolve()
    workspace_dir = str(target_path.parent)
    if workspace_dir not in sys.path:
        sys.path.insert(0, workspace_dir)
    os.chdir(workspace_dir)
    sys.argv = [str(target_path)]
    runpy.run_path(str(target_path), run_name="__main__")


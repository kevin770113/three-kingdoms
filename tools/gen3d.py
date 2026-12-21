#!/usr/bin/env python3
"""
gen3d.py (v1.5.0) - Universal Zero-Dependency Async CLI Client for Kintovale Gen3D Engine
Features:
- Auto-discovery of latest Colab endpoint via Google Drive endpoint.json (GEN3D_DISCOVERY_URL)
- Explicit Google Drive destination (--drive-dir / --drive-subdir / --drive-only)
- Batch execution (--batch jobs.json) with resume/skip, 1x transient retry, and CLI default inheritance
- Opt-in Blender Cycles 3-Pass Isometric Sprite Renderer (--iso-render, --render-glb, --iso-mat-preset neutral|ink_matte|inksteel_v2|inksteel_v3, --iso-exposure, --iso-sat, --iso-shadow-alpha, --export-ao, --iso-ink-line, --iso-ink-strength)
- v1.5.0 Hero Multi-Dir / 30-Frame Dual-Tier Atlas Pipeline (--render-hero-body, --render-hero-weapon, --render-hero-mount, --hero-dirs SE|8dir, --display-name, --no-ktx2)
- Works natively on Android Termux, Linux, macOS, Windows, and AI sandboxes (Python 3.8+ stdlib only)
"""
from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path


class AuthError(Exception):
    pass


class ClientInputError(Exception):
    pass


def load_dotenv(path: Path) -> None:
    if not path.is_file():
        return
    try:
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError:
        pass


def normalize_discovery_url(raw: str) -> str:
    raw = raw.strip()
    if not raw:
        return ""
    m = re.search(r"drive\.google\.com/file/d/([a-zA-Z0-9_-]+)", raw)
    if m:
        return f"https://drive.google.com/uc?export=download&id={m.group(1)}"
    m = re.search(r"[?&]id=([a-zA-Z0-9_-]+)", raw)
    if "drive.google.com" in raw and m:
        return f"https://drive.google.com/uc?export=download&id={m.group(1)}"
    if re.fullmatch(r"[a-zA-Z0-9_-]{20,}", raw):
        return f"https://drive.google.com/uc?export=download&id={raw}"
    return raw


def discover_base_url(discovery_url: str, timeout: int = 15) -> str:
    url = normalize_discovery_url(discovery_url)
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "Kintovale-Gen3D-CLI/1.5",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace").strip()
    except Exception as e:
        raise ConnectionError(f"Failed to fetch GEN3D_DISCOVERY_URL ({url}): {e}") from e

    if raw.startswith("<"):
        raise ConnectionError(
            "GEN3D_DISCOVERY_URL returned HTML instead of JSON. "
            "Ensure endpoint.json in Google Drive is shared as 'Anyone with the link -> Viewer'."
        )
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        raise ConnectionError(f"Invalid JSON in endpoint.json: {e}") from e

    found_url = str(data.get("url", "")).strip().rstrip("/")
    if not found_url:
        raise ConnectionError("endpoint.json has empty 'url' (Colab server has not booted yet).")
    return found_url


def build_multipart(fields: dict, file_field: str, file_path: Path) -> tuple[bytes, str]:
    boundary = f"----Gen3DBoundary{uuid.uuid4().hex}"
    body = bytearray()

    for key, val in fields.items():
        if val is None:
            continue
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode("utf-8"))
        body.extend(f"{val}\r\n".encode("utf-8"))

    mime_type = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
    file_bytes = file_path.read_bytes()
    body.extend(f"--{boundary}\r\n".encode("utf-8"))
    body.extend(
        f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\n'.encode("utf-8")
    )
    body.extend(f"Content-Type: {mime_type}\r\n\r\n".encode("utf-8"))
    body.extend(file_bytes)
    body.extend(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    return bytes(body), f"multipart/form-data; boundary={boundary}"


def build_multipart_multi(fields: dict, files: list[tuple[str, Path]]) -> tuple[bytes, str]:
    boundary = f"----Gen3DBoundary{uuid.uuid4().hex}"
    body = bytearray()

    for key, val in fields.items():
        if val is None:
            continue
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode("utf-8"))
        body.extend(f"{val}\r\n".encode("utf-8"))

    for file_field, file_path in files:
        mime_type = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
        file_bytes = file_path.read_bytes()
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(
            f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\n'.encode("utf-8")
        )
        body.extend(f"Content-Type: {mime_type}\r\n\r\n".encode("utf-8"))
        body.extend(file_bytes)
        body.extend(b"\r\n")

    body.extend(f"--{boundary}--\r\n".encode("utf-8"))
    return bytes(body), f"multipart/form-data; boundary={boundary}"


def http_json(
    url: str,
    api_key: str,
    method: str = "GET",
    data: bytes | None = None,
    content_type: str | None = None,
    timeout: int = 30,
) -> dict:
    headers = {
        "Accept": "application/json",
        "User-Agent": "Kintovale-Gen3D-CLI/1.5",
    }
    if api_key:
        headers["X-API-Key"] = api_key
    if content_type:
        headers["Content-Type"] = content_type

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw)
    except urllib.error.HTTPError as e:
        err_body = ""
        try:
            err_body = e.read().decode("utf-8", errors="replace")
        except Exception:
            pass
        if e.code in (401, 403):
            raise AuthError(f"HTTP {e.code} Auth failed: {err_body[:300]}") from e
        if e.code == 400:
            raise ClientInputError(f"HTTP 400 Bad Request: {err_body[:300]}") from e
        raise RuntimeError(f"HTTP {e.code}: {err_body[:400]}") from e
    except urllib.error.URLError as e:
        raise ConnectionError(f"Connection failed ({url}): {e.reason}") from e


def resolve_endpoint(explicit_url: str, discovery_url: str) -> str:
    if explicit_url.strip():
        return explicit_url.strip().rstrip("/")
    if discovery_url.strip():
        return discover_base_url(discovery_url)
    return ""


def validate_drive_path_arg(val: str, flag_name: str) -> str:
    val = val.strip()
    if not val:
        return ""
    if val.startswith("/") or val.startswith("\\") or ".." in val.split("/") or "\\" in val or "\x00" in val:
        raise ClientInputError(f"Invalid {flag_name}: '{val}' (must be relative path without '..' or leading '/')")
    return val.strip("/")


def poll_async_job(base_url: str, api_key: str, job_id: str, timeout: int, poll_interval: float) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        poll_res = http_json(f"{base_url}/jobs/{job_id}", api_key, method="GET", timeout=30)
        status = poll_res.get("status")
        if status == "done":
            return poll_res
        if status == "error":
            raise RuntimeError(poll_res.get("error", "Server job failed"))
        time.sleep(max(0.5, poll_interval))
    raise RuntimeError(f"Job {job_id} timed out after {timeout}s")


def save_iso_outputs_local(out_base_dir: Path, model_id: str, res: dict) -> tuple[str | None, str | None]:
    albedo_path = None
    normal_path = None
    albedo_b64 = res.get("albedo_b64")
    normal_b64 = res.get("normal_b64")
    if albedo_b64:
        p = out_base_dir / f"{model_id}_albedo.webp"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(base64.b64decode(albedo_b64))
        albedo_path = str(p)
    if normal_b64:
        p = out_base_dir / f"{model_id}_normal.webp"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(base64.b64decode(normal_b64))
        normal_path = str(p)
    ao_b64 = res.get("ao_b64")
    if ao_b64:
        p_ao = out_base_dir / f"{model_id}_ao.webp"
        p_ao.parent.mkdir(parents=True, exist_ok=True)
        p_ao.write_bytes(base64.b64decode(ao_b64))
    return albedo_path, normal_path


def run_render_glb_job(base_url: str, api_key: str, job: dict, timeout: int, poll_interval: float) -> dict:
    glb_str = str(job.get("render_glb", "")).strip()
    out_str = str(job.get("out", "")).strip()
    drive_dir = validate_drive_path_arg(str(job.get("drive_dir", "") or ""), "--drive-dir")
    drive_subdir = validate_drive_path_arg(str(job.get("drive_subdir", "") or ""), "--drive-subdir")
    drive_only = bool(job.get("drive_only", False))

    if not glb_str:
        raise ClientInputError("Missing required field: render_glb")
    glb_path = Path(glb_str)
    if not glb_path.is_file():
        raise ClientInputError(f"GLB file not found: {glb_path}")

    if drive_only and not (drive_dir or drive_subdir):
        raise ClientInputError("--drive-only requires --drive-dir or --drive-subdir")
    if not drive_only and not out_str:
        raise ClientInputError("--out (directory or base path) is required unless --drive-only is enabled")

    model_id = str(job.get("model_id", "") or "").strip()
    if not model_id:
        model_id = Path(out_str).stem if (out_str and Path(out_str).suffix) else glb_path.stem

    fields = {
        "model_id": model_id,
        "iso_res": str(int(job.get("iso_res", 384))),
        "iso_ortho_scale": str(float(job.get("iso_ortho_scale", 0.0))),
        "iso_anchor_y": str(float(job.get("iso_anchor_y", 0.86))),
        "iso_rot_y": str(float(job.get("iso_rot_y", 0.0))),
        "iso_mat_preset": str(job.get("iso_mat_preset", "neutral")),
        "iso_exposure": "" if job.get("iso_exposure") is None else str(job.get("iso_exposure")),
        "iso_sat": "" if job.get("iso_sat") is None else str(job.get("iso_sat")),
        "iso_shadow_alpha": str(job.get("iso_shadow_alpha", 0.38)),
        "export_ao": "true" if job.get("export_ao") else "false",
        "iso_ink_line": "true" if job.get("iso_ink_line") else "false",
        "iso_ink_strength": str(job.get("iso_ink_strength", 0.65)),
        "drive_dir": drive_dir,
        "drive_subdir": drive_subdir,
        "drive_only": "true" if drive_only else "false",
    }

    body, content_type = build_multipart(fields, "glb", glb_path)
    submit_res = http_json(
        f"{base_url}/render-iso",
        api_key,
        method="POST",
        data=body,
        content_type=content_type,
        timeout=60,
    )

    if "meta" in submit_res:
        res = submit_res
    else:
        job_id = submit_res.get("job_id")
        if not job_id:
            raise RuntimeError(f"Unexpected /render-iso response: {submit_res}")
        res = poll_async_job(base_url, api_key, job_id, timeout, poll_interval)

    meta = res.get("meta")
    if not isinstance(meta, dict):
        raise RuntimeError("Invalid /render-iso payload: missing meta")

    albedo_path = None
    normal_path = None
    meta_path = None
    if out_str:
        out_p = Path(out_str)
        out_dir = out_p.parent if out_p.suffix else out_p
        if not drive_only:
            albedo_path, normal_path = save_iso_outputs_local(out_dir, model_id, res)
        meta_p = out_dir / f"{model_id}.iso.meta.json"
        meta_p.parent.mkdir(parents=True, exist_ok=True)
        meta_p.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        meta_path = str(meta_p)

    iso_info = meta.get("iso_render", {})
    return {
        "ok": True,
        "mode": "render_iso",
        "model_id": model_id,
        "albedo_path": albedo_path,
        "normal_path": normal_path,
        "meta_path": meta_path,
        "albedo_drive_path": iso_info.get("albedo_drive_path"),
        "normal_drive_path": iso_info.get("normal_drive_path"),
        "albedo_kb": iso_info.get("albedo_kb"),
        "normal_kb": iso_info.get("normal_kb"),
        "meta": meta,
    }


def run_render_hero_atlas_job(base_url: str, api_key: str, job: dict, timeout: int, poll_interval: float) -> dict:
    body_str = str(job.get("render_hero_body", "") or "").strip()
    weapon_str = str(job.get("render_hero_weapon", "") or "").strip()
    mount_str = str(job.get("render_hero_mount", "") or "").strip()
    out_str = str(job.get("out", "") or "").strip()
    drive_dir = validate_drive_path_arg(str(job.get("drive_dir", "") or ""), "--drive-dir")
    drive_subdir = validate_drive_path_arg(str(job.get("drive_subdir", "") or ""), "--drive-subdir")
    drive_only = bool(job.get("drive_only", True))

    if not body_str:
        raise ClientInputError("Missing required field: render_hero_body")
    body_path = Path(body_str)
    if not body_path.is_file():
        raise ClientInputError(f"Hero body GLB not found: {body_path}")

    files: list[tuple[str, Path]] = [("body_glb", body_path)]
    if weapon_str:
        wp = Path(weapon_str)
        if not wp.is_file():
            raise ClientInputError(f"Hero weapon GLB not found: {wp}")
        files.append(("weapon_glb", wp))
    if mount_str:
        mp = Path(mount_str)
        if not mp.is_file():
            raise ClientInputError(f"Hero mount GLB not found: {mp}")
        files.append(("mount_glb", mp))

    if not (drive_dir or drive_subdir):
        raise ClientInputError("--render-hero-body requires --drive-dir or --drive-subdir to store atlas outputs on Drive")

    asset_id = str(job.get("model_id", "") or "").strip() or body_path.stem
    display_name = str(job.get("display_name", "") or "").strip() or asset_id
    hero_dirs = str(job.get("hero_dirs", "SE") or "SE").strip()
    export_ktx2 = not bool(job.get("no_ktx2", False))

    fields = {
        "asset_id": asset_id,
        "display_name": display_name,
        "dirs": hero_dirs,
        "iso_res": str(int(job.get("iso_res", 384))),
        "iso_mat_preset": str(job.get("iso_mat_preset", "neutral")),
        "iso_exposure": "" if job.get("iso_exposure") is None else str(job.get("iso_exposure")),
        "iso_sat": "" if job.get("iso_sat") is None else str(job.get("iso_sat")),
        "iso_ink_line": "true" if job.get("iso_ink_line", True) else "false",
        "iso_ink_strength": str(job.get("iso_ink_strength", 0.65)),
        "export_ktx2": "true" if export_ktx2 else "false",
        "drive_dir": drive_dir,
        "drive_subdir": drive_subdir,
        "drive_only": "true" if drive_only else "false",
    }

    body, content_type = build_multipart_multi(fields, files)
    submit_res = http_json(
        f"{base_url}/render-hero-atlas",
        api_key,
        method="POST",
        data=body,
        content_type=content_type,
        timeout=90,
    )

    job_id = submit_res.get("job_id")
    if not job_id:
        raise RuntimeError(f"Unexpected /render-hero-atlas response: {submit_res}")

    eff_timeout = max(timeout, 2700 if hero_dirs.lower() == "8dir" else 900)
    res = poll_async_job(base_url, api_key, job_id, eff_timeout, poll_interval)
    meta = res.get("meta")
    if not isinstance(meta, dict):
        raise RuntimeError("Invalid /render-hero-atlas payload: missing meta")

    meta_path = None
    if out_str:
        out_p = Path(out_str)
        out_dir_p = out_p.parent if out_p.suffix else out_p
        meta_p = out_dir_p / f"{asset_id}.atlas.meta.json"
        meta_p.parent.mkdir(parents=True, exist_ok=True)
        meta_p.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        meta_path = str(meta_p)

    return {
        "ok": True,
        "mode": "render_hero_atlas",
        "model_id": asset_id,
        "dirs": hero_dirs,
        "qa_pass": meta.get("qa_pass"),
        "drive_files": meta.get("drive_files"),
        "meta_path": meta_path,
        "meta": meta,
    }


def run_single_job(base_url: str, api_key: str, job: dict, timeout: int, poll_interval: float) -> dict:
    if str(job.get("render_hero_body", "") or "").strip():
        return run_render_hero_atlas_job(base_url, api_key, job, timeout, poll_interval)
    if str(job.get("render_glb", "") or "").strip():
        return run_render_glb_job(base_url, api_key, job, timeout, poll_interval)

    image_str = str(job.get("image", "")).strip()
    out_str = str(job.get("out", "")).strip()
    drive_dir = validate_drive_path_arg(str(job.get("drive_dir", "") or ""), "--drive-dir")
    drive_subdir = validate_drive_path_arg(str(job.get("drive_subdir", "") or ""), "--drive-subdir")
    drive_only = bool(job.get("drive_only", False))
    iso_render = bool(job.get("iso_render", False))

    if not image_str:
        raise ClientInputError("Missing required field: image (or render_glb)")
    img_path = Path(image_str)
    if not img_path.is_file():
        raise ClientInputError(f"Image not found: {img_path}")

    if drive_only and not (drive_dir or drive_subdir):
        raise ClientInputError("--drive-only requires --drive-dir or --drive-subdir (prevents unorganized Drive writes)")
    if not drive_only and not out_str:
        raise ClientInputError("--out is required unless --drive-only is enabled")

    out_path = None
    meta_path = None
    if out_str:
        out_path = Path(out_str)
        if out_path.suffix.lower() != ".glb":
            out_path = out_path.with_suffix(".glb")
        meta_path = out_path.with_suffix(".meta.json")

    model_id = str(job.get("model_id", "") or "").strip()
    if not model_id:
        model_id = out_path.stem if out_path else img_path.stem

    max_kb = int(job.get("max_kb", 500))
    fields = {
        "model_id": model_id,
        "category": str(job.get("category", "item")),
        "tris": str(int(job.get("tris", 3000))),
        "tex_res": str(int(job.get("tex_res", 512))),
        "style": str(job.get("style", "pbr_standard")),
        "rot_y": str(float(job.get("rot_y", 0.0))),
        "scale_hint": str(float(job.get("scale_hint", 1.0))),
        "steps": str(int(job.get("steps", 30))),
        "seed": str(int(job.get("seed", 42))),
        "drive_dir": drive_dir,
        "drive_subdir": drive_subdir,
        "drive_only": "true" if drive_only else "false",
        "iso_render": "true" if iso_render else "false",
        "iso_res": str(int(job.get("iso_res", 384))),
        "iso_ortho_scale": str(float(job.get("iso_ortho_scale", 0.0))),
        "iso_anchor_y": str(float(job.get("iso_anchor_y", 0.86))),
        "iso_rot_y": str(float(job.get("iso_rot_y", 0.0))),
        "iso_mat_preset": str(job.get("iso_mat_preset", "neutral")),
        "iso_exposure": "" if job.get("iso_exposure") is None else str(job.get("iso_exposure")),
        "iso_sat": "" if job.get("iso_sat") is None else str(job.get("iso_sat")),
        "iso_shadow_alpha": str(job.get("iso_shadow_alpha", 0.38)),
        "export_ao": "true" if job.get("export_ao") else "false",
        "iso_ink_line": "true" if job.get("iso_ink_line") else "false",
        "iso_ink_strength": str(job.get("iso_ink_strength", 0.65)),
    }

    body, content_type = build_multipart(fields, "image", img_path)

    submit_res = http_json(
        f"{base_url}/generate",
        api_key,
        method="POST",
        data=body,
        content_type=content_type,
        timeout=60,
    )

    if "meta" in submit_res and ("glb_b64" in submit_res or drive_only):
        res = submit_res
    else:
        job_id = submit_res.get("job_id")
        if not job_id:
            raise RuntimeError(f"Unexpected /generate response: {submit_res}")
        res = poll_async_job(base_url, api_key, job_id, timeout, poll_interval)

    meta = res.get("meta")
    if not isinstance(meta, dict):
        raise RuntimeError("Invalid response payload: missing meta")

    glb_b64 = res.get("glb_b64")
    albedo_path = None
    normal_path = None
    if not drive_only:
        if not glb_b64:
            raise RuntimeError("Invalid response payload: missing glb_b64")
        glb_bytes = base64.b64decode(glb_b64)
        size_kb = round(len(glb_bytes) / 1024.0, 2)
        meta["size_kb"] = size_kb
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(glb_bytes)
        if iso_render:
            albedo_path, normal_path = save_iso_outputs_local(out_path.parent, model_id, res)
        meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    else:
        size_kb = float(meta.get("size_kb", 0.0))
        if meta_path is not None:
            meta_path.parent.mkdir(parents=True, exist_ok=True)
            meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    budget_ok = size_kb <= max_kb
    if meta.get("compress_warn"):
        sys.stderr.write(f"[gen3d] WARN ({model_id}): compression warning: {meta['compress_warn']}\n")
    if meta.get("preview_warn"):
        sys.stderr.write(f"[gen3d] WARN ({model_id}): preview warning: {meta['preview_warn']}\n")
    if meta.get("iso_warn"):
        sys.stderr.write(f"[gen3d] WARN ({model_id}): iso render warning: {meta['iso_warn']}\n")
    if not budget_ok:
        sys.stderr.write(
            f"[gen3d] WARN ({model_id}): {size_kb} KB exceeds --max-kb {max_kb}. "
            f"Consider lowering --tex-res or --tris.\n"
        )

    return {
        "ok": True,
        "model_id": model_id,
        "glb_path": str(out_path) if (out_path and not drive_only) else None,
        "meta_path": str(meta_path) if meta_path else None,
        "albedo_path": albedo_path,
        "normal_path": normal_path,
        "drive_path": meta.get("drive_path"),
        "preview_path": meta.get("preview_path"),
        "size_kb": size_kb,
        "budget_ok": budget_ok,
        "meta": meta,
    }


def main() -> int:
    load_dotenv(Path.cwd() / ".env")
    load_dotenv(Path(__file__).resolve().parent / ".env")

    parser = argparse.ArgumentParser(
        description="Universal CLI client (v1.5.0) for Kintovale Gen3D Engine (Image->GLB, Drive Sync, Batch, 3-Pass Iso Sprites, Hero 8-Dir Dual-Tier KTX2 Atlas)."
    )
    parser.add_argument("--health", action="store_true", help="Check Colab engine health and exit")
    parser.add_argument("--batch", type=str, default="", help="Path to jobs.json for sequential batch execution")
    parser.add_argument("--force", action="store_true", help="Batch mode: regenerate even if local output already exists")
    parser.add_argument("--image", type=str, default="", help="Input 2D reference image path (png/jpg/webp)")
    parser.add_argument("--render-glb", type=str, default="", help="Existing local .glb path to render 2-pass iso sprites directly via POST /render-iso")
    parser.add_argument("--out", type=str, default="", help="Output .glb path (or output dir for --render-glb; optional when --drive-only)")
    parser.add_argument("--model-id", type=str, default="", help="Asset ID (defaults to output/input filename stem)")
    parser.add_argument("--category", type=str, default="item", choices=["item", "building", "prop", "character"], help="Asset category")
    parser.add_argument("--tris", type=int, default=3000, help="Target max triangle count (default: 3000)")
    parser.add_argument("--tex-res", type=int, default=512, choices=[256, 512, 1024, 2048], help="Max WebP texture resolution (default: 512)")
    parser.add_argument(
        "--style",
        type=str,
        default="pbr_standard",
        choices=["pbr_standard", "pbr_matte", "ink_matte", "metallic", "unlit"],
        help="GLB material style preset (default: pbr_standard = untouched PBR)",
    )
    parser.add_argument("--rot-y", type=float, default=0.0, help="GLB Y-axis rotation offset in degrees (default: 0)")
    parser.add_argument("--scale-hint", type=float, default=1.0, help="Recommended world scale hint in meta.json")
    parser.add_argument("--max-kb", type=int, default=500, help="Target GLB file size budget in KB (default: 500)")
    parser.add_argument("--steps", type=int, default=30, help="Diffusion inference steps (default: 30)")
    parser.add_argument("--seed", type=int, default=42, help="Random seed (default: 42)")
    parser.add_argument("--drive-dir", type=str, default="", help="Target folder relative to Google Drive MyDrive/ (e.g. 'MyGame/3D')")
    parser.add_argument("--drive-subdir", type=str, default="", help="Shorthand subfolder under MyDrive/Kintovale_Gen3D_Engine/Outputs/")
    parser.add_argument("--drive-only", action="store_true", help="Save directly to Google Drive and skip downloading binary outputs locally")
    # v1.4 Iso Render Rig flags
    parser.add_argument("--iso-render", action="store_true", help="Enable Blender Cycles 2-pass isometric sprite export (albedo + view-space normal)")
    parser.add_argument("--iso-res", type=int, default=384, choices=[384, 512], help="Isometric sprite square resolution (default: 384)")
    parser.add_argument("--iso-ortho-scale", type=float, default=0.0, help="Locked orthographic camera scale per tier (0 = auto)")
    parser.add_argument("--iso-anchor-y", type=float, default=0.86, help="Shared bottom-center anchor Y ratio (default: 0.86)")
    parser.add_argument("--iso-rot-y", type=float, default=0.0, help="Extra Y-axis rotation offset in degrees for iso camera")
    parser.add_argument(
        "--iso-mat-preset",
        type=str,
        default="neutral",
        choices=["neutral", "ink_matte", "inksteel_v2", "inksteel_v3"],
        help="Iso renderer PBR material preset (default: neutral; opt-in: ink_matte, inksteel_v2, inksteel_v3)",
    )
    parser.add_argument("--iso-exposure", type=str, default="", help="Optional exposure override (blank = preset default)")
    parser.add_argument("--iso-sat", type=str, default="", help="Optional BaseColor saturation override (blank = preset default)")
    parser.add_argument("--iso-shadow-alpha", type=float, default=0.38, help="Max Contact AO shadow alpha (default: 0.38)")
    parser.add_argument("--export-ao", action="store_true", help="Also export standalone {id}_ao.webp Contact AO layer")
    parser.add_argument("--iso-ink-line", action="store_true", help="Enable Pass-1-only directional indigo ink outline (#121822)")
    parser.add_argument("--iso-ink-strength", type=float, default=0.65, help="Ink outline strength 0.0-1.0 (default: 0.65)")
    # v1.5.0 Hero Multi-Dir / 30-Frame Dual-Tier Atlas flags
    parser.add_argument("--render-hero-body", type=str, default="", help="Hero body .glb path for POST /render-hero-atlas")
    parser.add_argument("--render-hero-weapon", type=str, default="", help="Optional separated weapon .glb path for hero atlas")
    parser.add_argument("--render-hero-mount", type=str, default="", help="Optional mount .glb path for hero atlas")
    parser.add_argument("--hero-dirs", type=str, default="SE", help="Hero atlas directions: SE (Gate 0, 30f) or 8dir (240f) or comma list")
    parser.add_argument("--display-name", type=str, default="", help="Optional hero display name for atlas.manifest.json")
    parser.add_argument("--no-ktx2", action="store_true", help="Skip toktx KTX2 encoding (export PNG atlases + manifest only)")
    parser.add_argument("--url", type=str, default=os.environ.get("GEN3D_URL", ""), help="Colab engine base URL (or env GEN3D_URL)")
    parser.add_argument(
        "--discovery-url",
        type=str,
        default=os.environ.get("GEN3D_DISCOVERY_URL", ""),
        help="URL or Google Drive link/ID of endpoint.json for auto-discovery (or env GEN3D_DISCOVERY_URL)",
    )
    parser.add_argument("--api-key", type=str, default=os.environ.get("GEN3D_API_KEY", ""), help="API key (or env GEN3D_API_KEY)")
    parser.add_argument("--timeout", type=int, default=300, help="Per-job generation timeout in seconds (default: 300)")
    parser.add_argument("--poll-interval", type=float, default=3.0, help="Async job poll interval in seconds (default: 3.0)")

    args = parser.parse_args()

    if not args.url.strip() and not args.discovery_url.strip():
        print(json.dumps({"ok": False, "error": "Missing GEN3D_URL or GEN3D_DISCOVERY_URL"}))
        return 1

    try:
        base_url = resolve_endpoint(args.url, args.discovery_url)
    except ConnectionError as e:
        print(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False))
        return 2

    if args.health:
        try:
            res = http_json(f"{base_url}/health", args.api_key, method="GET", timeout=15)
            print(json.dumps({"ok": True, "url": base_url, "health": res}, ensure_ascii=False))
            return 0
        except Exception as e:
            print(json.dumps({"ok": False, "url": base_url, "error": str(e)}, ensure_ascii=False))
            return 2

    defaults = {
        "category": args.category,
        "tris": args.tris,
        "tex_res": args.tex_res,
        "style": args.style,
        "rot_y": args.rot_y,
        "scale_hint": args.scale_hint,
        "max_kb": args.max_kb,
        "steps": args.steps,
        "seed": args.seed,
        "drive_dir": args.drive_dir,
        "drive_subdir": args.drive_subdir,
        "drive_only": args.drive_only,
        "iso_render": args.iso_render,
        "iso_res": args.iso_res,
        "iso_ortho_scale": args.iso_ortho_scale,
        "iso_anchor_y": args.iso_anchor_y,
        "iso_rot_y": args.iso_rot_y,
        "iso_mat_preset": args.iso_mat_preset,
        "iso_exposure": args.iso_exposure.strip() if args.iso_exposure else None,
        "iso_sat": args.iso_sat.strip() if args.iso_sat else None,
        "iso_shadow_alpha": float(args.iso_shadow_alpha),
        "export_ao": bool(args.export_ao),
        "iso_ink_line": bool(args.iso_ink_line),
        "iso_ink_strength": float(args.iso_ink_strength),
        "hero_dirs": args.hero_dirs,
        "display_name": args.display_name,
        "no_ktx2": bool(args.no_ktx2),
    }

    if args.batch:
        batch_path = Path(args.batch)
        if not batch_path.is_file():
            print(json.dumps({"ok": False, "error": f"Batch file not found: {batch_path}"}))
            return 1
        try:
            raw_jobs = json.loads(batch_path.read_text(encoding="utf-8"))
            jobs_list = raw_jobs["jobs"] if isinstance(raw_jobs, dict) and "jobs" in raw_jobs else raw_jobs
            if not isinstance(jobs_list, list):
                raise ValueError("jobs.json must be a JSON array or {\"jobs\": [...]}")
        except Exception as e:
            print(json.dumps({"ok": False, "error": f"Invalid batch JSON: {e}"}))
            return 1

        try:
            http_json(f"{base_url}/health", args.api_key, method="GET", timeout=15)
        except Exception as e:
            print(json.dumps({"ok": False, "mode": "batch", "url": base_url, "error": str(e)}, ensure_ascii=False))
            return 2

        results = []
        succeeded = 0
        skipped = 0
        failed = 0

        for idx, item in enumerate(jobs_list):
            if not isinstance(item, dict):
                failed += 1
                results.append({"index": idx, "ok": False, "error": "Job entry is not a JSON object"})
                continue

            merged = dict(defaults)
            merged.update({k: v for k, v in item.items() if v is not None})

            out_str = str(merged.get("out", "") or "").strip()
            drive_only = bool(merged.get("drive_only", False))
            is_render_glb = bool(str(merged.get("render_glb", "") or "").strip())
            if out_str and not drive_only and not args.force:
                if is_render_glb:
                    out_p = Path(out_str)
                    out_dir = out_p.parent if out_p.suffix else out_p
                    mid = str(merged.get("model_id", "") or "").strip() or (out_p.stem if out_p.suffix else Path(merged["render_glb"]).stem)
                    if (out_dir / f"{mid}_albedo.webp").is_file() and (out_dir / f"{mid}_normal.webp").is_file():
                        skipped += 1
                        results.append({"index": idx, "ok": True, "skipped": True, "albedo_path": str(out_dir / f"{mid}_albedo.webp")})
                        continue
                else:
                    target_glb = Path(out_str)
                    if target_glb.suffix.lower() != ".glb":
                        target_glb = target_glb.with_suffix(".glb")
                    if target_glb.is_file():
                        skipped += 1
                        results.append({"index": idx, "ok": True, "skipped": True, "glb_path": str(target_glb)})
                        continue

            last_err = None
            job_result = None
            for attempt in range(2):
                try:
                    job_result = run_single_job(base_url, args.api_key, merged, args.timeout, args.poll_interval)
                    break
                except (ClientInputError, AuthError) as e:
                    last_err = str(e)
                    break
                except Exception as e:
                    last_err = str(e)
                    if attempt == 0:
                        sys.stderr.write(f"[gen3d] Retry 1/1 for job #{idx} after error: {last_err}\n")
                        time.sleep(3)

            if job_result is not None:
                succeeded += 1
                job_result["index"] = idx
                results.append(job_result)
            else:
                failed += 1
                results.append({"index": idx, "ok": False, "error": last_err, "image": merged.get("image") or merged.get("render_glb")})

        summary = {
            "ok": failed == 0,
            "mode": "batch",
            "total": len(jobs_list),
            "succeeded": succeeded,
            "skipped": skipped,
            "failed": failed,
            "results": results,
        }
        print(json.dumps(summary, ensure_ascii=False))
        return 0 if failed == 0 else 3

    single_job = dict(defaults)
    single_job.update({
        "image": args.image,
        "render_glb": args.render_glb,
        "render_hero_body": args.render_hero_body,
        "render_hero_weapon": args.render_hero_weapon,
        "render_hero_mount": args.render_hero_mount,
        "out": args.out,
        "model_id": args.model_id,
    })
    try:
        res = run_single_job(base_url, args.api_key, single_job, args.timeout, args.poll_interval)
        print(json.dumps(res, ensure_ascii=False))
        return 0
    except ClientInputError as e:
        print(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False))
        return 1
    except (ConnectionError, AuthError) as e:
        print(json.dumps({"ok": False, "url": base_url, "error": str(e)}, ensure_ascii=False))
        return 2
    except Exception as e:
        print(json.dumps({"ok": False, "url": base_url, "error": str(e)}, ensure_ascii=False))
        return 3


if __name__ == "__main__":
    sys.exit(main())

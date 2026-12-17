#!/usr/bin/env python3
"""
RiffLab Local AI Stem Separation Sidecar (FastAPI + yt-dlp + Meta Demucs htdemucs_6s).
Runs locally on http://127.0.0.1:8765 so the RiffLab Web App (GitHub Pages or localhost)
can separate any YouTube song into 6 independent stems (guitar, vocals, drums, bass, piano, other).
"""

import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Dict, Optional

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent
DIST_DIR = BASE_DIR.parent / "dist"
CACHE_DIR = BASE_DIR / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

STEM_NAMES = ["guitar", "vocals", "drums", "bass", "piano", "other"]
MODEL_NAME = "htdemucs_6s"
VIDEO_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{11}$")

# Ensure Homebrew binaries (ffmpeg, yt-dlp) are reachable
os.environ["PATH"] = (
    f"/opt/homebrew/bin:/usr/local/bin:{os.environ.get('PATH', '')}"
)
os.environ["PYTORCH_ENABLE_MPS_FALLBACK"] = "1"


def detect_torch_device() -> str:
    try:
        import torch

        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return "mps"
        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    return "cpu"


TORCH_DEVICE = detect_torch_device()


class JobState:
    def __init__(
        self,
        status: str = "idle",
        progress_text: str = "",
        error: Optional[str] = None,
    ):
        self.status = status
        self.progress_text = progress_text
        self.error = error
        self.updated_at = time.time()


jobs: Dict[str, JobState] = {}
jobs_lock = threading.Lock()


def get_stems_dir(video_id: str) -> Path:
    return CACHE_DIR / video_id / "stems"


def get_meta_file(video_id: str) -> Path:
    return CACHE_DIR / video_id / "meta.json"


def has_cached_stems(video_id: str) -> bool:
    stems_dir = get_stems_dir(video_id)
    if not stems_dir.exists():
        return False
    return (stems_dir / "guitar.mp3").exists() and (stems_dir / "drums.mp3").exists()


def build_stem_urls(video_id: str, base_url: str) -> Dict[str, str]:
    stems_dir = get_stems_dir(video_id)
    urls: Dict[str, str] = {}
    clean_base = base_url.rstrip("/")
    for name in STEM_NAMES:
        if (stems_dir / f"{name}.mp3").exists():
            urls[name] = f"{clean_base}/stems/{video_id}/{name}.mp3"
    return urls


def set_job(video_id: str, status: str, progress_text: str, error: Optional[str] = None):
    with jobs_lock:
        jobs[video_id] = JobState(status=status, progress_text=progress_text, error=error)


def run_separation_worker(video_id: str, title: str):
    song_dir = CACHE_DIR / video_id
    song_dir.mkdir(parents=True, exist_ok=True)
    source_template = str(song_dir / "source.%(ext)s")
    source_wav = song_dir / "source.wav"
    demucs_out = song_dir / "demucs_out"
    stems_dir = get_stems_dir(video_id)

    try:
        # Step 1: Download audio from YouTube via yt-dlp
        set_job(video_id, "downloading", "1/2 正在下載 YouTube 音訊軌…")
        yt_url = f"https://www.youtube.com/watch?v={video_id}"
        yt_dlp_bin = shutil.which("yt-dlp") or "yt-dlp"

        dl_cmd = [
            yt_dlp_bin,
            "-x",
            "--audio-format",
            "wav",
            "--audio-quality",
            "0",
            "--no-playlist",
            "--print-to-file",
            "%(title)s",
            str(song_dir / "title.txt"),
            "-o",
            source_template,
            yt_url,
        ]
        dl_res = subprocess.run(
            dl_cmd, capture_output=True, text=True, check=False
        )
        if dl_res.returncode != 0 or not source_wav.exists():
            err_msg = (dl_res.stderr or dl_res.stdout or "yt-dlp 下載失敗").strip()
            raise RuntimeError(f"下載 YouTube 音訊失敗：{err_msg[-260:]}")

        resolved_title = title
        title_file = song_dir / "title.txt"
        if title_file.exists():
            t = title_file.read_text(encoding="utf-8", errors="ignore").strip()
            if t:
                resolved_title = t

        # Step 2: Run Meta Demucs v4 6-stem separation
        set_job(
            video_id,
            "separating",
            f"2/2 正在執行 Meta Demucs 6 軌 AI 分離（裝置：{TORCH_DEVICE.upper()}，首次會下載模型，通常約 20–40 秒）…",
        )

        def invoke_demucs(device: str) -> subprocess.CompletedProcess:
            cmd = [
                sys.executable,
                "-m",
                "demucs.separate",
                "-n",
                MODEL_NAME,
                "-d",
                device,
                "--mp3",
                "--mp3-bitrate",
                "192",
                "-o",
                str(demucs_out),
                str(source_wav),
            ]
            return subprocess.run(cmd, capture_output=True, text=True, check=False)

        sep_res = invoke_demucs(TORCH_DEVICE)
        if sep_res.returncode != 0 and TORCH_DEVICE == "mps":
            # Safe fallback to CPU if MPS hits an unsupported op
            set_job(
                video_id,
                "separating",
                "2/2 MPS 遇到相容性問題，已自動改用 CPU 繼續分離音軌…",
            )
            sep_res = invoke_demucs("cpu")

        if sep_res.returncode != 0:
            err_msg = (sep_res.stderr or sep_res.stdout or "Demucs 分離失敗").strip()
            raise RuntimeError(f"AI 分軌失敗：{err_msg[-300:]}")

        # Move produced MP3 stems to clean stems/ directory
        produced_dir = demucs_out / MODEL_NAME / "source"
        if not produced_dir.exists():
            raise RuntimeError("找不到 Demucs 輸出的分軌資料夾。")

        stems_dir.mkdir(parents=True, exist_ok=True)
        for stem in STEM_NAMES:
            src_mp3 = produced_dir / f"{stem}.mp3"
            if src_mp3.exists():
                shutil.move(str(src_mp3), str(stems_dir / f"{stem}.mp3"))

        # Save metadata & clean up large intermediate files
        get_meta_file(video_id).write_text(
            json.dumps(
                {
                    "videoId": video_id,
                    "title": resolved_title or video_id,
                    "model": MODEL_NAME,
                    "createdAt": int(time.time() * 1000),
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        if source_wav.exists():
            source_wav.unlink()
        if demucs_out.exists():
            shutil.rmtree(demucs_out, ignore_errors=True)

        set_job(video_id, "ready", "AI 6 軌分離完成！")
    except Exception as exc:
        set_job(video_id, "error", "分軌處理失敗", error=str(exc))


app = FastAPI(title="RiffLab Local AI Stem Server")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_private_network_header(request: Request, call_next):
    # Required by Chrome Private Network Access when GitHub Pages (HTTPS) calls 127.0.0.1 (HTTP)
    if request.method == "OPTIONS":
        resp = Response(status_code=204)
    else:
        resp = await call_next(request)
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "*"
    resp.headers["Access-Control-Allow-Private-Network"] = "true"
    return resp


class SeparateRequest(BaseModel):
    videoId: str
    title: str = ""


@app.get("/health")
def health():
    cached = [
        p.name
        for p in CACHE_DIR.iterdir()
        if p.is_dir() and has_cached_stems(p.name)
    ]
    return {
        "ok": True,
        "model": MODEL_NAME,
        "device": TORCH_DEVICE,
        "cachedCount": len(cached),
    }


@app.post("/api/separate")
def start_separation(req: SeparateRequest, request: Request):
    video_id = req.videoId.strip()
    if not VIDEO_ID_RE.match(video_id):
        raise HTTPException(status_code=400, detail="無效的 YouTube Video ID")

    base_url = str(request.base_url)

    if has_cached_stems(video_id):
        return {
            "videoId": video_id,
            "status": "ready",
            "progressText": "已載入本機快取的 6 軌音檔！",
            "stems": build_stem_urls(video_id, base_url),
        }

    with jobs_lock:
        existing = jobs.get(video_id)
        if existing and existing.status in ("downloading", "separating"):
            return {
                "videoId": video_id,
                "status": existing.status,
                "progressText": existing.progress_text,
            }
        jobs[video_id] = JobState(
            status="downloading", progress_text="正在啟動 YouTube 下載與 AI 分軌…"
        )

    thread = threading.Thread(
        target=run_separation_worker,
        args=(video_id, req.title),
        daemon=True,
    )
    thread.start()

    return {
        "videoId": video_id,
        "status": "downloading",
        "progressText": "正在啟動 YouTube 下載與 AI 分軌…",
    }


@app.get("/api/status/{video_id}")
def get_status(video_id: str, request: Request):
    if not VIDEO_ID_RE.match(video_id):
        raise HTTPException(status_code=400, detail="無效的 YouTube Video ID")

    base_url = str(request.base_url)

    if has_cached_stems(video_id):
        return {
            "videoId": video_id,
            "status": "ready",
            "progressText": "AI 6 軌已就緒！",
            "stems": build_stem_urls(video_id, base_url),
        }

    with jobs_lock:
        job = jobs.get(video_id)

    if not job:
        return {"videoId": video_id, "status": "idle", "progressText": ""}

    return {
        "videoId": video_id,
        "status": job.status,
        "progressText": job.progress_text,
        "error": job.error,
    }


@app.get("/stems/{video_id}/{stem_name}.mp3")
def serve_stem(video_id: str, stem_name: str):
    if not VIDEO_ID_RE.match(video_id) or stem_name not in STEM_NAMES:
        raise HTTPException(status_code=404, detail="Stem not found")

    file_path = get_stems_dir(video_id) / f"{stem_name}.mp3"
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Stem file missing")

    return FileResponse(
        path=str(file_path),
        media_type="audio/mpeg",
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Private-Network": "true",
            "Cache-Control": "public, max-age=86400",
        },
    )


# Serve built RiffLab frontend directly on http://localhost:8765/ (same-origin, zero CORS/Mixed-Content issues!)
if DIST_DIR.exists() and (DIST_DIR / "assets").exists():
    app.mount(
        "/assets",
        StaticFiles(directory=str(DIST_DIR / "assets")),
        name="assets",
    )


@app.get("/")
def serve_frontend():
    index_file = DIST_DIR / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file), media_type="text/html")
    return {
        "ok": True,
        "message": "RiffLab AI Stem Server is running. Run `npm run build` to serve the Web UI here.",
    }


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", "8765"))
    print(
        f"🎸 RiffLab AI Stem Server + Web UI running on http://localhost:{port} (model={MODEL_NAME}, device={TORCH_DEVICE})"
    )
    uvicorn.run(app, host="127.0.0.1", port=port)

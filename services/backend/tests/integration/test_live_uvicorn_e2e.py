from __future__ import annotations

import os
from pathlib import Path
import socket
import subprocess
import sys
import time

import cv2
import httpx
import numpy as np


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_live_uvicorn_full_mvp_http_workflow(tmp_path: Path) -> None:
    """
    Launches the actual FastAPI Uvicorn server on a local ephemeral port and runs
    the complete end-to-end MVP workflow over real HTTP:
    /health -> /docs -> /images -> /tables/calibrate -> /balls/detect
    -> /sessions -> /shots/analyze -> /shots/{id} -> DELETE /sessions/{id}.
    """
    port = _find_free_port()
    db_file = tmp_path / "live_e2e.db"
    storage_dir = tmp_path / "storage"

    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{db_file.as_posix()}"
    env["LOCAL_STORAGE_DIR"] = str(storage_dir)

    backend_root = Path(__file__).resolve().parents[2]
    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
        ],
        cwd=str(backend_root),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    try:
        base = f"http://127.0.0.1:{port}"
        started = False
        for _ in range(40):
            try:
                health = httpx.get(f"{base}/api/v1/health", timeout=1.0)
                if health.status_code == 200:
                    started = True
                    break
            except httpx.HTTPError:
                time.sleep(0.2)
        assert started, "Live Uvicorn server failed to respond on /api/v1/health"

        # 1. Swagger UI
        docs = httpx.get(f"{base}/docs", timeout=5.0)
        assert docs.status_code == 200

        # 2. Upload synthetic table image with cue ball and red target ball
        img = np.full((720, 1280, 3), (22, 22, 26), dtype=np.uint8)
        cv2.rectangle(img, (140, 110), (1140, 610), (42, 118, 32), -1)
        cv2.circle(img, (460, 360), 12, (248, 248, 248), -1, lineType=cv2.LINE_AA)
        cv2.circle(img, (860, 260), 12, (20, 45, 235), -1, lineType=cv2.LINE_AA)
        ok, buf = cv2.imencode(".png", img)
        assert ok

        upload = httpx.post(
            f"{base}/api/v1/images",
            files={"file": ("live_table.png", buf.tobytes(), "image/png")},
            timeout=10.0,
        )
        assert upload.status_code == 201
        image_id = upload.json()["imageId"]

        # 3. Calibrate 9ft table
        corners = {
            "topLeft": {"x": 140, "y": 110},
            "topRight": {"x": 1140, "y": 110},
            "bottomRight": {"x": 1140, "y": 610},
            "bottomLeft": {"x": 140, "y": 610},
        }
        cal = httpx.post(
            f"{base}/api/v1/tables/calibrate",
            json={
                "imageId": image_id,
                "imageWidth": 1280,
                "imageHeight": 720,
                "sizeKey": "9ft",
                "corners": corners,
            },
            timeout=10.0,
        )
        assert cal.status_code == 200
        table = cal.json()["table"]
        assert cal.json()["warpedImageUrl"] is not None

        # 4. Detect balls
        det = httpx.post(
            f"{base}/api/v1/balls/detect",
            json={"imageId": image_id, "sizeKey": "9ft", "corners": corners},
            timeout=10.0,
        )
        assert det.status_code == 200
        balls = det.json()["balls"]
        assert len(balls) == 2
        cue_id = next(b["id"] for b in balls if b["type"] == "cue")
        target_id = next(b["id"] for b in balls if b["id"] != cue_id)

        # 5. Create session
        sess = httpx.post(
            f"{base}/api/v1/sessions",
            json={
                "title": "Live E2E Pool Session",
                "tableSizeKey": "9ft",
                "imageId": image_id,
                "table": table,
                "balls": balls,
            },
            timeout=10.0,
        )
        assert sess.status_code == 201
        session_id = sess.json()["sessionId"]

        # 6. Analyze shot & Position Play
        shot = httpx.post(
            f"{base}/api/v1/shots/analyze",
            json={
                "sessionId": session_id,
                "table": table,
                "balls": balls,
                "cueBallId": cue_id,
                "targetBallId": target_id,
                "targetPocketId": "top-right",
                "positionGoal": {"center": {"x": 1270, "y": 635}, "radius": 160},
                "constraints": {"allowCushion": True, "allowSpin": True, "maxOptions": 3},
            },
            timeout=15.0,
        )
        assert shot.status_code == 200
        shot_body = shot.json()
        assert shot_body["status"] == "completed"
        assert 1 <= len(shot_body["candidates"]) <= 3
        shot_id = shot_body["analysisId"]

        # 7. Retrieve persisted shot & verify session cascade delete
        assert httpx.get(f"{base}/api/v1/shots/{shot_id}", timeout=5.0).status_code == 200
        sess_after = httpx.get(f"{base}/api/v1/sessions/{session_id}", timeout=5.0)
        assert sess_after.status_code == 200
        assert sess_after.json()["status"] == "analyzed"

        assert httpx.delete(f"{base}/api/v1/sessions/{session_id}", timeout=5.0).status_code == 204
        assert httpx.get(f"{base}/api/v1/shots/{shot_id}", timeout=5.0).status_code == 404
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()

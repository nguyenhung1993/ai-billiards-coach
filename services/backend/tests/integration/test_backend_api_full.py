from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.api.v1.images import get_storage
from app.core.database import build_engine, get_db, init_db
from app.main import create_app
from app.schemas.common import build_standard_pockets
from app.services.storage import LocalImageStorage


def _sample_table_payload() -> dict:
    pockets = [p.model_dump() for p in build_standard_pockets(2540.0, 1270.0)]
    return {
        "id": "table_9ft_test",
        "type": "pool",
        "sizeKey": "9ft",
        "width": 2540.0,
        "height": 1270.0,
        "unit": "mm",
        "ballRadius": 28.575,
        "pockets": pockets,
    }


@pytest.fixture()
def api_client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_file = tmp_path / "test_billiards.db"
    test_engine = build_engine(f"sqlite:///{db_file.as_posix()}")
    init_db(test_engine)
    TestSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)

    def _override_db() -> Generator[Session, None, None]:
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()

    storage = LocalImageStorage(tmp_path / "storage")
    app = create_app()
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_storage] = lambda: storage

    with TestClient(app) as client:
        yield client

    test_engine.dispose()


def test_alembic_upgrade_and_downgrade_migrations(tmp_path: Path) -> None:
    backend_root = Path(__file__).resolve().parents[2]
    alembic_ini = backend_root / "alembic.ini"
    db_path = tmp_path / "alembic_check.db"

    cfg = Config(str(alembic_ini))
    cfg.set_main_option("script_location", str(backend_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_path.as_posix()}")

    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    assert db_path.exists()


def test_full_session_and_shot_analysis_persistence_lifecycle(api_client: TestClient) -> None:
    # 1. Create a session
    create_resp = api_client.post(
        "/api/v1/sessions",
        json={
            "title": "Thế bi tập điều bi góc phải",
            "tableSizeKey": "9ft",
            "note": "Tập đánh trô kéo về giữa bàn",
        },
    )
    assert create_resp.status_code == 201
    session_data = create_resp.json()
    session_id = session_data["sessionId"]
    assert session_data["status"] == "draft"

    # 2. List sessions includes the created session
    list_resp = api_client.get("/api/v1/sessions")
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 1
    assert list_resp.json()["items"][0]["sessionId"] == session_id

    # 3. Analyze shot linked to session
    shot_resp = api_client.post(
        "/api/v1/shots/analyze",
        json={
            "sessionId": session_id,
            "table": _sample_table_payload(),
            "balls": [
                {
                    "id": "cue",
                    "type": "cue",
                    "position": {"x": 1560.0, "y": 490.0},
                    "radius": 28.575,
                    "confidence": 0.92,
                    "manuallyAdjusted": True,
                },
                {
                    "id": "obj_1",
                    "type": "solid",
                    "position": {"x": 2120.0, "y": 210.0},
                    "radius": 28.575,
                    "confidence": 0.88,
                    "manuallyAdjusted": False,
                },
            ],
            "cueBallId": "cue",
            "targetBallId": "obj_1",
            "targetPocketId": "top-right",
            "positionGoal": {
                "center": {"x": 1270.0, "y": 635.0},
                "radius": 160.0,
            },
            "constraints": {
                "allowCushion": True,
                "allowSpin": True,
                "maxOptions": 3,
            },
        },
    )
    assert shot_resp.status_code == 200
    shot_body = shot_resp.json()
    assert shot_body["status"] == "completed"
    assert shot_body["sessionId"] == session_id
    assert 1 <= len(shot_body["candidates"]) <= 3
    assert shot_body["geometryDerived"]["isValid"] is True
    assert shot_body["metadata"]["probabilityCalibrationStatus"] == "not_calibrated"
    assert shot_body["metadata"]["visionConfidence"]["hasVisionDetections"] is True
    assert shot_body["metadata"]["visionConfidence"]["minBallConfidence"] == 0.88

    first_cand = shot_body["candidates"][0]
    assert first_cand["difficultyLabel"] in ("Dễ", "Trung bình", "Khó")
    assert len(first_cand["cueTrajectory"]) >= 2
    assert len(first_cand["objectTrajectory"]) >= 2
    assert "ghost ball" in first_cand["explanation"].lower()

    analysis_id = shot_body["analysisId"]

    # 4. Retrieve persisted shot analysis via GET /api/v1/shots/{shot_id}
    get_shot_resp = api_client.get(f"/api/v1/shots/{analysis_id}")
    assert get_shot_resp.status_code == 200
    assert get_shot_resp.json()["analysisId"] == analysis_id
    assert len(get_shot_resp.json()["candidates"]) == len(shot_body["candidates"])

    # 5. Session is automatically upgraded to 'analyzed' and lists the linked shot
    get_sess_resp = api_client.get(f"/api/v1/sessions/{session_id}")
    assert get_sess_resp.status_code == 200
    assert get_sess_resp.json()["status"] == "analyzed"
    assert len(get_sess_resp.json()["shots"]) == 1
    assert get_sess_resp.json()["shots"][0]["analysisId"] == analysis_id

    # 6. Delete session cascades to child shot analyses
    del_resp = api_client.delete(f"/api/v1/sessions/{session_id}")
    assert del_resp.status_code == 204

    assert api_client.get(f"/api/v1/sessions/{session_id}").status_code == 404
    assert api_client.get(f"/api/v1/shots/{analysis_id}").status_code == 404


def test_analyze_shot_rejects_overlapping_balls_with_422(api_client: TestClient) -> None:
    resp = api_client.post(
        "/api/v1/shots/analyze",
        json={
            "table": _sample_table_payload(),
            "balls": [
                {"id": "cue", "type": "cue", "position": {"x": 600.0, "y": 600.0}, "radius": 28.575},
                {"id": "obj", "type": "solid", "position": {"x": 615.0, "y": 600.0}, "radius": 28.575},
            ],
            "cueBallId": "cue",
            "targetBallId": "obj",
            "targetPocketId": "top-right",
        },
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["code"] == "OVERLAPPING_BALLS"


def test_analyze_shot_blocked_path_returns_structured_no_valid_shot(api_client: TestClient) -> None:
    resp = api_client.post(
        "/api/v1/shots/analyze",
        json={
            "table": _sample_table_payload(),
            "balls": [
                {"id": "cue", "type": "cue", "position": {"x": 700.0, "y": 720.0}, "radius": 28.575},
                {"id": "obj", "type": "solid", "position": {"x": 1700.0, "y": 420.0}, "radius": 28.575},
                {"id": "blocker", "type": "eight", "position": {"x": 2120.0, "y": 210.0}, "radius": 28.575},
            ],
            "cueBallId": "cue",
            "targetBallId": "obj",
            "targetPocketId": "top-right",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "no_valid_shot"
    assert body["geometryDerived"]["isObjectPathBlocked"] is True
    assert body["candidates"] == []
    assert len(body["warnings"]) >= 1


def test_missing_shot_or_session_returns_404(api_client: TestClient) -> None:
    assert api_client.get("/api/v1/shots/shot_does_not_exist").status_code == 404
    assert api_client.get("/api/v1/sessions/sess_does_not_exist").status_code == 404
    assert api_client.delete("/api/v1/sessions/sess_does_not_exist").status_code == 404

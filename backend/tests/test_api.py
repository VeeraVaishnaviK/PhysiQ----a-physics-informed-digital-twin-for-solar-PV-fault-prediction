"""API integration tests for PhysiQ FastAPI endpoints."""

from fastapi.testclient import TestClient

from backend.api.main import app

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_simulate_endpoint():
    payload = {
        "irradiance": 950.0,
        "temperature": 30.0,
        "fault_type": "hot_spot",
        "tariff_inr_per_kwh": 8.0,
    }
    res = client.post("/simulate", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert len(data["voltage"]) == 60
    assert len(data["current"]) == 60
    assert data["pmpp"] < data["healthy_pmpp"]
    assert data["energy_loss_inr_per_hr"] > 0.0


def test_diagnose_endpoint():
    sim = client.post(
        "/simulate",
        json={"irradiance": 1000.0, "temperature": 25.0, "fault_type": "degradation"},
    ).json()
    diag_res = client.post(
        "/diagnose",
        json={
            "voltage": sim["voltage"],
            "current": sim["current"],
            "irradiance": 1000.0,
            "temperature": 25.0,
        },
    )
    assert diag_res.status_code == 200
    data = diag_res.json()
    assert "fault_class" in data
    assert 0.0 <= data["confidence"] <= 1.0
    assert len(data["inferred_params"]) == 3
    assert 0.0 <= data["health_score"] <= 100.0
    assert len(data["explanation"]) > 10


def test_rul_endpoint():
    res = client.get("/rul")
    assert res.status_code == 200
    data = res.json()
    assert data["estimated_rul_years"] > 0
    assert len(data["timeline"]) > 10


def test_websocket_stream():
    with client.websocket_connect("/stream") as ws:
        msg = ws.receive_json()
        assert "irradiance" in msg
        assert "fault_type" in msg
        assert "curve" in msg
        assert len(msg["curve"]) > 10

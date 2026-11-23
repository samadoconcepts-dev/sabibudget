import pytest

from app.core.config import settings


async def register_and_sign_in(client, email="admin@example.com"):
    registered = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Analytics Admin",
            "email": email,
            "password": "TestAdminPassword123",
        },
    )
    assert registered.status_code == 201
    verification_token = registered.json().get("development_token")
    assert verification_token
    verified = await client.post(
        "/api/v1/auth/verify-email",
        json={"token": verification_token},
    )
    assert verified.status_code == 200
    logged_in = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "TestAdminPassword123"},
    )
    assert logged_in.status_code == 200
    return {"Authorization": f"Bearer {logged_in.json()['access_token']}"}


@pytest.mark.asyncio
async def test_admin_analytics_is_restricted_to_allowlisted_account(client, monkeypatch):
    headers = await register_and_sign_in(client)
    monkeypatch.setattr(settings, "admin_emails", "someone-else@example.com")

    response = await client.get("/api/v1/admin/analytics", headers=headers)

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_allowlisted_admin_can_read_aggregates_and_recent_activity(client, monkeypatch):
    headers = await register_and_sign_in(client)
    monkeypatch.setattr(settings, "admin_emails", "admin@example.com")

    tracked = await client.post(
        "/api/v1/analytics/events",
        headers=headers,
        json={"event_name": "ui.tab_view", "area": "Home"},
    )
    assert tracked.status_code == 202

    response = await client.get("/api/v1/admin/analytics?days=7", headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert payload["range_days"] == 7
    assert payload["summary"]["total_users"] == 1
    assert payload["summary"]["active_users_7d"] == 1
    assert payload["summary"]["active_users_period"] == 1
    assert any(item["event"] == "ui.tab_view" for item in payload["recent_activity"])

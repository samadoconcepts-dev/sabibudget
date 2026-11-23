import json
from datetime import datetime, timedelta, timezone

import pytest

from app.db.database import get_db
from app.main import app
from app.models.entities import User
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from jose import jwt

from app.core.config import settings


@pytest.fixture
def privy_signing_keys(monkeypatch):
    private_key = ec.generate_private_key(ec.SECP256R1())
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    public_pem = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode()
    monkeypatch.setattr(settings, "privy_app_id", "sabibudget-test-app")
    monkeypatch.setattr(settings, "privy_verification_key", public_pem)
    return private_pem


def make_privy_tokens(private_key: str, *, access_sub="did:privy:test-user", identity_sub=None, audience="sabibudget-test-app"):
    now = datetime.now(timezone.utc)
    base_claims = {
        "iss": "privy.io",
        "aud": audience,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=10)).timestamp()),
    }
    access = jwt.encode(
        {**base_claims, "sub": access_sub, "sid": "test-session"},
        private_key,
        algorithm="ES256",
    )
    identity = jwt.encode(
        {
            **base_claims,
            "sub": identity_sub or access_sub,
            "linked_accounts": json.dumps([
                {
                    "type": "google_oauth",
                    "email": "test.user@example.com",
                    "name": "Test User",
                }
            ]),
        },
        private_key,
        algorithm="ES256",
    )
    return access, identity


@pytest.mark.asyncio
async def test_privy_google_login_creates_a_verified_sabibudget_session(client, privy_signing_keys):
    access, identity = make_privy_tokens(privy_signing_keys)

    response = await client.post(
        "/api/v1/auth/privy",
        json={"access_token": access, "identity_token": identity},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["user"]["email"] == "test.user@example.com"
    assert body["user"]["full_name"] == "Test User"
    assert body["user"]["is_verified"] is True
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert "sb_refresh=" in response.headers.get("set-cookie", "")
    profile = await client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert profile.status_code == 200
    assert profile.json()["email"] == "test.user@example.com"


@pytest.mark.asyncio
async def test_privy_login_rejects_identity_token_for_another_user(client, privy_signing_keys):
    access, identity = make_privy_tokens(
        privy_signing_keys,
        access_sub="did:privy:one-user",
        identity_sub="did:privy:another-user",
    )

    response = await client.post(
        "/api/v1/auth/privy",
        json={"access_token": access, "identity_token": identity},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_privy_login_rejects_token_for_another_app(client, privy_signing_keys):
    access, identity = make_privy_tokens(privy_signing_keys, audience="another-privy-app")

    response = await client.post(
        "/api/v1/auth/privy",
        json={"access_token": access, "identity_token": identity},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_privy_login_does_not_trust_client_supplied_email(client, privy_signing_keys):
    access, identity = make_privy_tokens(privy_signing_keys)

    response = await client.post(
        "/api/v1/auth/privy",
        json={
            "access_token": access,
            "identity_token": identity,
            "email": "attacker@example.com",
            "name": "Impersonated User",
        },
    )

    assert response.status_code == 200
    assert response.json()["user"]["email"] == "test.user@example.com"


@pytest.mark.asyncio
async def test_privy_login_does_not_auto_link_an_existing_password_account(client, privy_signing_keys):
    # Seed a verified password account directly so this test focuses on the
    # account-linking policy rather than consuming the registration rate limit.
    db_generator = app.dependency_overrides[get_db]()
    db = await db_generator.__anext__()
    try:
        db.add(User(
            email="test.user@example.com",
            full_name="Existing Password User",
            password_hash="unused-existing-password-hash",
            is_verified=True,
        ))
        await db.commit()
    finally:
        await db_generator.aclose()

    access, identity = make_privy_tokens(privy_signing_keys)
    response = await client.post(
        "/api/v1/auth/privy",
        json={"access_token": access, "identity_token": identity},
    )

    assert response.status_code == 409
    assert "not auto-merged" in response.json()["detail"]

@pytest.mark.asyncio
async def test_privy_login_reuses_the_existing_privy_link(client, privy_signing_keys):
    access, identity = make_privy_tokens(privy_signing_keys)
    first = await client.post(
        "/api/v1/auth/privy",
        json={"access_token": access, "identity_token": identity},
    )
    second = await client.post(
        "/api/v1/auth/privy",
        json={"access_token": access, "identity_token": identity},
    )

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json()["user"]["id"] == second.json()["user"]["id"]

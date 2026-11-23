import pytest

async def create_verified_user(client,email):
    created=await client.post("/api/v1/auth/register",json={"email":email,"password":"SabiBudget-Test-123!","full_name":"Test User"})
    assert created.status_code==201
    token=created.json().get("development_token")
    assert token
    verified=await client.post("/api/v1/auth/verify-email",json={"token":token})
    assert verified.status_code==200
    login=await client.post("/api/v1/auth/login",json={"email":email,"password":"SabiBudget-Test-123!"})
    assert login.status_code==200
    return login.json()["access_token"]

@pytest.mark.asyncio
async def test_transaction_is_private_to_owner(client):
    token_a=await create_verified_user(client,"owner-a@example.test")
    token_b=await create_verified_user(client,"owner-b@example.test")
    headers_a={"Authorization":"Bearer "+token_a}
    headers_b={"Authorization":"Bearer "+token_b}
    cats=(await client.get("/api/v1/categories",headers=headers_a)).json()["items"]
    category=next(item for item in cats if item["kind"]=="expense")
    created=await client.post("/api/v1/transactions",headers=headers_a,json={"type":"expense","amount":"2500.50","category_id":category["id"],"description":"Test purchase","occurred_at":"2026-01-10"})
    assert created.status_code==201
    denied=await client.get("/api/v1/transactions/"+created.json()["id"],headers=headers_b)
    assert denied.status_code==404

@pytest.mark.asyncio
async def test_savings_contribution_does_not_create_income(client):
    token=await create_verified_user(client,"goal-owner@example.test")
    headers={"Authorization":"Bearer "+token}
    goal=await client.post("/api/v1/savings-goals",headers=headers,json={"name":"Emergency fund","target_amount":"100000.00"})
    assert goal.status_code==201
    contribution=await client.post("/api/v1/savings-goals/"+goal.json()["id"]+"/contributions",headers=headers,json={"amount":"5000.00","contributed_at":"2026-01-10"})
    assert contribution.status_code==201
    transactions=await client.get("/api/v1/transactions",headers=headers)
    assert transactions.json()["total"]==0
    from decimal import Decimal\n    assert Decimal(str(contribution.json()["current_amount"])) == Decimal("5000.00")

@pytest.mark.asyncio
async def test_unauthenticated_financial_access_is_rejected(client):
    response=await client.get("/api/v1/transactions")
    assert response.status_code==401

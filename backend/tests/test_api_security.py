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
    token_a=await create_verified_user(client,"owner-a@example.com")
    token_b=await create_verified_user(client,"owner-b@example.com")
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
    token=await create_verified_user(client,"goal-owner@example.com")
    headers={"Authorization":"Bearer "+token}
    goal=await client.post("/api/v1/savings-goals",headers=headers,json={"name":"Emergency fund","target_amount":"100000.00"})
    assert goal.status_code==201
    contribution=await client.post("/api/v1/savings-goals/"+goal.json()["id"]+"/contributions",headers=headers,json={"amount":"5000.00","contributed_at":"2026-01-10"})
    assert contribution.status_code==201
    transactions=await client.get("/api/v1/transactions",headers=headers)
    assert transactions.json()["total"]==0
    from decimal import Decimal
    assert Decimal(str(contribution.json()["current_amount"])) == Decimal("5000.00")

@pytest.mark.asyncio
async def test_unauthenticated_financial_access_is_rejected(client):
    response=await client.get("/api/v1/transactions")
    assert response.status_code==401


@pytest.mark.asyncio
async def test_budget_actual_uses_expense_transactions_only(client):
    token=await create_verified_user(client,"budget-owner@example.com")
    headers={"Authorization":"Bearer "+token}
    categories=(await client.get("/api/v1/categories",headers=headers)).json()["items"]
    food=next(item for item in categories if item["kind"]=="expense" and item["name"]=="Food & groceries")
    created=await client.post("/api/v1/transactions",headers=headers,json={"type":"expense","amount":"7500.00","category_id":food["id"],"description":"Groceries","occurred_at":"2026-11-05"})
    assert created.status_code==201
    budget=await client.post("/api/v1/budgets",headers=headers,json={"amount":"10000.00","category_id":food["id"],"period_start":"2026-11-01","period_end":"2026-11-30","warning_threshold":80})
    assert budget.status_code==201
    from decimal import Decimal
    result=budget.json()
    assert Decimal(str(result["actual_spending"]))==Decimal("7500.00")
    assert Decimal(str(result["remaining"]))==Decimal("2500.00")
    assert result["percentage_used"]==75.0

@pytest.mark.asyncio
async def test_legacy_import_requires_matching_verified_email_and_preserves_snapshot(client):
    token=await create_verified_user(client,"migration-owner@example.com")
    headers={"Authorization":"Bearer "+token}
    personal={"transactions":[{"type":"income","amount":"120000.00","name":"Salary","cat":"Salary","date":"05/11/2026"}],"goals":[{"name":"Emergency fund","target":"50000.00","saved":"7500.00"}],"bills":[],"budget":150000,"categoryBudgets":{"Food":12000},"currency":"NGN","payday":"25","incomePlan":120000}
    export={"format":"sabibudget-migration","schemaVersion":1,"sourceAppId":"pocketbudget-b0pulv","sourceAccount":{"userId":"legacy-user-123","email":"wrong@example.com"},"personalData":personal}
    wrong=await client.post("/api/v1/migrations/import-legacy",headers=headers,json={"payload":export})
    assert wrong.status_code==403
    export["sourceAccount"]["email"]="migration-owner@example.com"
    imported=await client.post("/api/v1/migrations/import-legacy",headers=headers,json={"payload":export})
    assert imported.status_code==200
    assert imported.json()["imported"]=={"transactions":1,"savings_goals":1,"bills":0}
    saved=await client.get("/api/data",headers=headers)
    assert saved.json()["data"]["transactions"][0]["name"]=="Salary"
    duplicate=await client.post("/api/v1/migrations/import-legacy",headers=headers,json={"payload":export})
    assert duplicate.status_code==409

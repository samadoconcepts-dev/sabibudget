import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine, AsyncSession
from app.main import app
from app.db.database import get_db
from app.models.entities import Base
from app.core.rate_limit import limiter

@pytest_asyncio.fixture
async def client():
    limiter._storage.reset()
    engine=create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    session_factory=async_sessionmaker(engine,class_=AsyncSession,expire_on_commit=False)
    async def override_get_db():
        async with session_factory() as session:
            yield session
    app.dependency_overrides[get_db]=override_get_db
    app.state.disable_activity_tracking = True
    async with AsyncClient(transport=ASGITransport(app=app),base_url="http://test") as test_client:
        yield test_client
    app.dependency_overrides.clear()
    app.state.disable_activity_tracking = False
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
    await engine.dispose()
    limiter._storage.reset()

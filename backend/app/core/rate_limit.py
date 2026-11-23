from slowapi import Limiter
from slowapi.util import get_remote_address
from app.core.config import settings

# Redis is used when configured; otherwise a per-process limiter protects local development.
limiter=Limiter(key_func=get_remote_address,storage_uri=settings.redis_url or "memory://")

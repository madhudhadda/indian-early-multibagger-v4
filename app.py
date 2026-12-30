"""ASGI entrypoint alias for zero-config platforms (e.g., Vercel FastAPI detection)."""

from server import app

__all__ = ["app"]

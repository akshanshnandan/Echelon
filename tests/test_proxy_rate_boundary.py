"""A forwarded address affects throttling only through an explicitly trusted proxy."""

import asyncio

import httpx
from starlette.responses import JSONResponse
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from echelon import web_api


async def _okay(scope, receive, send):
    await JSONResponse({"ok": True})(scope, receive, send)


async def _statuses(trusted_hosts, addresses):
    guarded = ProxyHeadersMiddleware(web_api.PublicGuard(_okay), trusted_hosts=trusted_hosts)
    transport = httpx.ASGITransport(app=guarded, client=("172.17.0.1", 1234))
    async with httpx.AsyncClient(transport=transport, base_url="http://local") as client:
        return [(await client.post("/api/command", json={},
                                   headers={"X-Forwarded-For": address})).status_code
                for address in addresses]


def test_untrusted_forwarding_cannot_bypass_peer_rate_limit(monkeypatch):
    monkeypatch.setattr(web_api, "rate_limiter", web_api.RateLimiter())
    different_headers = [f"198.18.0.{index}" for index in range(1, 14)]
    untrusted = asyncio.run(_statuses(["127.0.0.1"], different_headers))
    assert untrusted == [200] * 12 + [429]
    monkeypatch.setattr(web_api, "rate_limiter", web_api.RateLimiter())
    trusted = asyncio.run(_statuses(["172.17.0.1"], different_headers))
    assert trusted == [200] * 13
    monkeypatch.setattr(web_api, "rate_limiter", web_api.RateLimiter())
    repeated_client = asyncio.run(_statuses(["172.17.0.1"], ["198.18.0.1"] * 13))
    assert repeated_client == [200] * 12 + [429]

"""FastAPI backend for Indian Early Multibagger Intelligence v4.0.

Bridges the browser UI to NSE India's official Streamable HTTP MCP servers
(https://mcp.nseindia.in/cmmkt/mcp and https://mcp.nseindia.in/bhavcopy/cm/mcp).
"""

from __future__ import annotations

import pathlib
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from nse_mcp_client import NSEMcpClient, NSEMcpError

BASE_DIR = pathlib.Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(
    title="Indian Early Multibagger Intelligence v4.0",
    description="Live NSE MCP-powered equity screening, technicals, and forensic research workbench.",
    version="4.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = NSEMcpClient(timeout=22.0)


class EnrichRequest(BaseModel):
    symbols: list[str] = Field(default_factory=list, max_length=40)
    benchmark: str = "Nifty 500"


class CompareRequest(BaseModel):
    symbols: list[str] = Field(default_factory=list, min_length=2, max_length=10)
    months: int = Field(default=6, ge=1, le=24)


class McpCallRequest(BaseModel):
    server: str
    tool: str
    arguments: dict[str, Any] = Field(default_factory=dict)


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/health")
def api_health() -> dict[str, Any]:
    return client.get_health_status()


@app.post("/api/cache/clear")
def api_cache_clear() -> dict[str, Any]:
    removed = client.clear_cache()
    return {"cleared": removed}


@app.get("/api/market/pulse")
def api_market_pulse() -> dict[str, Any]:
    return client.get_market_pulse()


@app.get("/api/market/indices")
def api_indices(
    group: str = Query(default="all", description="broad, sectoral, thematic, strategy, fixed-income, derivatives, or all"),
    nameFilter: str = Query(default=""),
) -> Any:
    args: dict[str, Any] = {}
    if group and group != "all":
        args["group"] = group
    if nameFilter:
        args["nameFilter"] = nameFilter
    return client.call_tool("cmmkt", "cm_get_live_indices", args, ttl=60.0)


@app.get("/api/market/rotation")
def api_sector_rotation(
    period: str = Query(default="1M", pattern="^(1D|1W|1M|3M|6M|1Y)$"),
    n: int = Query(default=10, ge=3, le=25),
    scope: str = Query(default="sectoral"),
) -> Any:
    latest = client.get_latest_trading_date()
    return client.call_tool(
        "bhavcopy",
        "get_index_movers",
        {"date": latest, "period": period, "n": n, "scope": scope},
        ttl=300.0,
    )


@app.get("/api/market/movers")
def api_movers(
    indexName: str = Query(default="allSec"),
    limit: int = Query(default=15, ge=1, le=50),
) -> Any:
    return client.call_tool(
        "cmmkt",
        "nse_get_market_movers",
        {"indexName": indexName, "limit": limit},
        ttl=60.0,
    )


@app.get("/api/market/active")
def api_active(
    n: int = Query(default=20, ge=5, le=50),
    sortBy: str = Query(default="value", pattern="^(value|volume)$"),
) -> Any:
    latest = client.get_latest_trading_date()
    return client.call_tool(
        "bhavcopy",
        "get_top_by_volume",
        {"date": latest, "n": n, "sortBy": sortBy},
        ttl=300.0,
    )


@app.get("/api/market/sme")
def api_sme(
    limit: int = Query(default=40, ge=5, le=200),
    symbolFilter: str = Query(default=""),
) -> Any:
    return client.call_tool(
        "cmmkt",
        "cm_get_sme_stocks",
        {"limit": limit, "symbolFilter": symbolFilter},
        ttl=60.0,
    )


@app.get("/api/market/equities")
def api_equities(
    limit: int = Query(default=40, ge=5, le=200),
    symbolFilter: str = Query(default=""),
) -> Any:
    return client.call_tool(
        "cmmkt",
        "cm_get_equity_stocks",
        {"limit": limit, "symbolFilter": symbolFilter},
        ttl=60.0,
    )


@app.get("/api/search")
def api_search(q: str = Query(..., min_length=1, max_length=32)) -> Any:
    try:
        res = client.call_tool("bhavcopy", "search_symbols", {"query": q.strip().upper()}, ttl=120.0)
        return res
    except NSEMcpError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/stock/{symbol}")
def api_stock_detail(
    symbol: str,
    benchmark: str = Query(default="Nifty 500"),
) -> dict[str, Any]:
    try:
        data = client.enrich_symbol(symbol, benchmark=benchmark, include_deep=True)
        return data
    except NSEMcpError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/stock/{symbol}/history")
def api_stock_history(
    symbol: str,
    months: int = Query(default=6, ge=1, le=24),
) -> dict[str, Any]:
    try:
        return client.get_stock_history_chained(symbol, months=months)
    except NSEMcpError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/enrich")
def api_enrich_batch(req: EnrichRequest) -> dict[str, Any]:
    if not req.symbols:
        return {"results": {}}
    return {"results": client.enrich_batch(req.symbols, benchmark=req.benchmark)}


@app.post("/api/compare")
def api_compare(req: CompareRequest) -> dict[str, Any]:
    clean = [s.strip().upper() for s in req.symbols if s.strip()][:10]
    if len(clean) < 2:
        raise HTTPException(status_code=400, detail="Provide at least 2 symbols to compare.")
    try:
        summary = client.call_tool(
            "bhavcopy",
            "compare_stocks",
            {"symbols": clean, "months": req.months},
            ttl=300.0,
        )
        # Also pull normalized series for charting (up to 6 symbols to keep snappy),
        # aligned to compare_stocks' exact date window so legend & table returns match.
        from_date = summary.get("from_date") if isinstance(summary, dict) else None
        to_date = summary.get("to_date") if isinstance(summary, dict) else None
        series: dict[str, list[dict[str, Any]]] = {}
        for sym in clean[:6]:
            try:
                hist = client.get_stock_history_chained(sym, months=req.months)
                rows = [r for r in (hist.get("data") or []) if r.get("close") is not None and r.get("date")]
                if from_date or to_date:
                    aligned = [
                        r for r in rows
                        if (not from_date or r["date"] >= from_date) and (not to_date or r["date"] <= to_date)
                    ]
                    if len(aligned) >= 2:
                        rows = aligned
                if rows:
                    base = float(rows[0]["close"])
                    if base > 0:
                        series[sym] = [
                            {"date": r["date"], "close": float(r["close"]), "indexed": round((float(r["close"]) / base) * 100, 2)}
                            for r in rows
                        ]
            except Exception:
                pass
        return {"summary": summary, "series": series}
    except NSEMcpError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/mcp/tools")
def api_mcp_tools() -> dict[str, Any]:
    return {
        "cmmkt": client.list_tools("cmmkt"),
        "bhavcopy": client.list_tools("bhavcopy"),
    }


@app.post("/api/mcp/call")
def api_mcp_call(req: McpCallRequest) -> dict[str, Any]:
    try:
        data = client.call_tool(req.server, req.tool, req.arguments, ttl=15.0)
        return {"server": req.server, "tool": req.tool, "result": data}
    except NSEMcpError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(str(STATIC_DIR / "index.html"))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=False)

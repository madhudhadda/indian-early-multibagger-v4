"""Lightweight client for NSE India's official Streamable HTTP MCP servers.

Endpoints:
  - Live Market (cmmkt):    https://mcp.nseindia.in/cmmkt/mcp
  - Historical (bhavcopy):  https://mcp.nseindia.in/bhavcopy/cm/mcp

Uses only the Python standard library (urllib + threading + json) so it runs
without extra HTTP client dependencies.
"""

from __future__ import annotations

import json
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, timedelta
from typing import Any

CMMKT_URL = "https://mcp.nseindia.in/cmmkt/mcp"
BHAVCOPY_URL = "https://mcp.nseindia.in/bhavcopy/cm/mcp"

SERVERS: dict[str, str] = {
    "cmmkt": CMMKT_URL,
    "bhavcopy": BHAVCOPY_URL,
}


class NSEMcpError(RuntimeError):
    """Raised when an official NSE MCP call fails or returns an error payload."""


class _TTLCache:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._store: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Any | None:
        now = time.monotonic()
        with self._lock:
            item = self._store.get(key)
            if item is None:
                return None
            expires_at, value = item
            if now >= expires_at:
                del self._store[key]
                return None
            return value

    def set(self, key: str, value: Any, ttl_seconds: float) -> None:
        with self._lock:
            self._store[key] = (time.monotonic() + ttl_seconds, value)

    def clear(self) -> int:
        with self._lock:
            count = len(self._store)
            self._store.clear()
            return count

    def stats(self) -> dict[str, Any]:
        now = time.monotonic()
        with self._lock:
            alive = sum(1 for exp, _ in self._store.values() if now < exp)
            return {"entries": len(self._store), "alive": alive}


class NSEMcpClient:
    """Thread-safe Streamable HTTP JSON-RPC client for official NSE MCP servers."""

    def __init__(self, timeout: float = 20.0) -> None:
        self.timeout = timeout
        self._cache = _TTLCache()
        self._req_id = 0
        self._id_lock = threading.Lock()
        self._last_latest_date: str | None = None

    def _next_id(self) -> int:
        with self._id_lock:
            self._req_id += 1
            return self._req_id

    def _parse_response(self, raw_text: str) -> dict[str, Any]:
        text = raw_text.strip()
        if not text:
            raise NSEMcpError("Empty response from NSE MCP server.")
        if text.startswith("{"):
            return json.loads(text)
        # Support SSE framing if returned by Streamable HTTP transport
        for line in reversed(text.splitlines()):
            if line.startswith("data:"):
                payload = line[5:].strip()
                if payload and payload.startswith("{"):
                    return json.loads(payload)
        raise NSEMcpError(f"Unrecognized MCP response format: {text[:240]}")

    def rpc(self, server: str, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        url = SERVERS.get(server)
        if not url:
            raise NSEMcpError(f"Unknown MCP server '{server}'. Valid: {list(SERVERS.keys())}")
        body = json.dumps(
            {
                "jsonrpc": "2.0",
                "id": self._next_id(),
                "method": method,
                "params": params or {},
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
                "User-Agent": "IndianEarlyMultibagger/4.0 (NSE-MCP-Client)",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:300]
            raise NSEMcpError(f"NSE MCP HTTP {exc.code} on {server}/{method}: {detail}") from exc
        except urllib.error.URLError as exc:
            raise NSEMcpError(f"NSE MCP network error on {server}/{method}: {exc.reason}") from exc

        data = self._parse_response(raw)
        if "error" in data and data["error"]:
            raise NSEMcpError(f"MCP error on {server}/{method}: {data['error']}")
        return data.get("result", {})

    def list_tools(self, server: str, ttl: float = 1800.0) -> list[dict[str, Any]]:
        key = f"tools:{server}"
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        result = self.rpc(server, "tools/list", {})
        tools = result.get("tools", [])
        self._cache.set(key, tools, ttl)
        return tools

    def call_tool(
        self,
        server: str,
        name: str,
        arguments: dict[str, Any] | None = None,
        ttl: float = 60.0,
    ) -> Any:
        args = arguments or {}
        cache_key = f"call:{server}:{name}:{json.dumps(args, sort_keys=True)}"
        if ttl > 0:
            cached = self._cache.get(cache_key)
            if cached is not None:
                return cached

        result = self.rpc(server, "tools/call", {"name": name, "arguments": args})
        if result.get("isError"):
            content = result.get("content", [])
            msg = content[0].get("text", "Tool returned error") if content else "Tool error"
            raise NSEMcpError(f"{name}: {msg}")

        content = result.get("content", [])
        if not content:
            parsed: Any = result
        else:
            raw_text = content[0].get("text", "")
            try:
                parsed = json.loads(raw_text)
            except (json.JSONDecodeError, TypeError):
                # Some tools (e.g. moving_average) return a plain float string
                try:
                    parsed = float(raw_text.strip())
                except (ValueError, AttributeError):
                    parsed = raw_text

        if ttl > 0:
            self._cache.set(cache_key, parsed, ttl)
        return parsed

    def clear_cache(self) -> int:
        return self._cache.clear()

    def cache_stats(self) -> dict[str, Any]:
        return self._cache.stats()

    def get_latest_trading_date(self) -> str:
        cached = self._cache.get("latest_trading_date")
        if cached:
            return cached
        try:
            status = self.call_tool("bhavcopy", "get_cache_status", {}, ttl=300.0)
            if isinstance(status, dict) and status.get("cache_to"):
                d = str(status["cache_to"])
                self._last_latest_date = d
                self._cache.set("latest_trading_date", d, 300.0)
                return d
        except Exception:
            pass
        return self._last_latest_date or date.today().isoformat()

    def get_health_status(self) -> dict[str, Any]:
        with ThreadPoolExecutor(max_workers=4) as pool:
            f_all = pool.submit(self.call_tool, "cmmkt", "cm_get_allstocks_status", {}, 30.0)
            f_data = pool.submit(self.call_tool, "cmmkt", "cm_get_data_status", {}, 30.0)
            f_cache = pool.submit(self.call_tool, "bhavcopy", "get_cache_status", {}, 120.0)
            f_t1 = pool.submit(self.list_tools, "cmmkt")
            f_t2 = pool.submit(self.list_tools, "bhavcopy")

            def safe(fut: Any) -> Any:
                try:
                    return fut.result()
                except Exception as exc:
                    return {"error": str(exc)}

            allstocks = safe(f_all)
            data_status = safe(f_data)
            bhav_cache = safe(f_cache)
            cm_tools = safe(f_t1)
            bhav_tools = safe(f_t2)

        cm_count = len(cm_tools) if isinstance(cm_tools, list) else 0
        bhav_count = len(bhav_tools) if isinstance(bhav_tools, list) else 0
        return {
            "connected": bool(
                (isinstance(allstocks, dict) and allstocks.get("available"))
                or (isinstance(bhav_cache, dict) and bhav_cache.get("total_symbols"))
            ),
            "endpoints": SERVERS,
            "toolCounts": {"cmmkt": cm_count, "bhavcopy": bhav_count, "total": cm_count + bhav_count},
            "allstocksStatus": allstocks,
            "moversStatus": data_status,
            "bhavcopyCache": bhav_cache,
            "localCache": self.cache_stats(),
            "latestTradingDate": self.get_latest_trading_date(),
        }

    def get_market_pulse(self) -> dict[str, Any]:
        latest = self.get_latest_trading_date()
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = {
                "broad_indices": pool.submit(self.call_tool, "cmmkt", "cm_get_live_indices", {"group": "broad"}, 60.0),
                "movers": pool.submit(self.call_tool, "cmmkt", "nse_get_market_movers", {"indexName": "allSec", "limit": 8}, 60.0),
                "wrap": pool.submit(self.call_tool, "cmmkt", "cm_get_market_wrap", {}, 60.0),
                "mood": pool.submit(self.call_tool, "bhavcopy", "get_market_mood", {"date": latest}, 300.0),
                "breadth": pool.submit(self.call_tool, "bhavcopy", "get_market_breadth", {"date": latest}, 300.0),
                "smallcap_val": pool.submit(
                    self.call_tool,
                    "bhavcopy",
                    "get_index_valuation",
                    {"indexName": "Nifty Smallcap 100", "months": 12, "date": latest},
                    600.0,
                ),
                "nifty_val": pool.submit(
                    self.call_tool,
                    "bhavcopy",
                    "get_index_valuation",
                    {"indexName": "Nifty 50", "months": 12, "date": latest},
                    600.0,
                ),
                "allstocks": pool.submit(self.call_tool, "cmmkt", "cm_get_allstocks_status", {}, 60.0),
            }
            out: dict[str, Any] = {"latestTradingDate": latest}
            for k, fut in futures.items():
                try:
                    out[k] = fut.result()
                except Exception as exc:
                    out[k] = {"error": str(exc)}
            return out

    def _compute_technical_score(
        self,
        ltp: float | None,
        sma20: float | None,
        sma50: float | None,
        sma200: float | None,
        hi52: dict[str, Any] | None,
        vol: dict[str, Any] | None,
    ) -> dict[str, Any]:
        """Compute canonical v4.0 15-point live technical score from NSE MCP data."""
        points = 0.0
        breakdown: list[dict[str, Any]] = []
        signals: list[str] = []

        if ltp is None or ltp <= 0:
            return {"score": 0, "max": 15, "status": "Insufficient history", "breakdown": breakdown, "signals": signals}

        # 1. Price vs 50D SMA (4 pts)
        p50 = 0.0
        if sma50 and sma50 > 0:
            if ltp > sma50:
                p50 = 4.0
                signals.append("Above 50D SMA")
            else:
                signals.append("Below 50D SMA")
        points += p50
        breakdown.append({"metric": "Price vs 50D SMA", "points": p50, "max": 4})

        # 2. Price vs 200D SMA (4 pts)
        p200 = 0.0
        if sma200 and sma200 > 0:
            if ltp > sma200:
                p200 = 4.0
                signals.append("Above 200D SMA")
            else:
                signals.append("Below 200D SMA")
        points += p200
        breakdown.append({"metric": "Price vs 200D SMA", "points": p200, "max": 4})

        # 3. Trend Alignment: 50D > 200D Golden Structure (2 pts)
        pgold = 0.0
        if sma50 and sma200 and sma50 > 0 and sma200 > 0:
            if sma50 > sma200:
                pgold = 2.0
                signals.append("50D > 200D (Bullish)")
            elif sma20 and sma20 > sma50:
                pgold = 1.0
                signals.append("20D > 50D (Recovering)")
        points += pgold
        breakdown.append({"metric": "Moving Avg Structure", "points": pgold, "max": 2})

        # 4. 52-Week Range Position (3 pts)
        p52 = 0.0
        pos = None
        if isinstance(hi52, dict):
            pos = hi52.get("position_in_range_pct")
            if isinstance(pos, (int, float)):
                if pos >= 75:
                    p52 = 3.0
                    signals.append("Near 52W High")
                elif pos >= 50:
                    p52 = 1.5
                elif pos <= 20:
                    signals.append("Near 52W Low")
        points += p52
        breakdown.append({"metric": "52W Range Position", "points": p52, "max": 3})

        # 5. Volume Confirmation (2 pts)
        pvol = 0.0
        if isinstance(vol, dict):
            last_vs_avg = vol.get("last_vs_avg_pct")
            spike_days = vol.get("volume_spike_days") or 0
            if isinstance(last_vs_avg, (int, float)) and last_vs_avg >= 25:
                pvol = 1.5
                signals.append(f"Vol +{last_vs_avg:.0f}% vs 20D")
            elif isinstance(last_vs_avg, (int, float)) and last_vs_avg >= 0:
                pvol = 0.5
            if spike_days >= 1:
                pvol = min(2.0, pvol + 0.5)
                signals.append(f"{spike_days} Vol Spike(s)")
        points += pvol
        breakdown.append({"metric": "Volume Confirmation", "points": pvol, "max": 2})

        # Primary summary label (backward-compatible with v3.0)
        if sma50 and sma200:
            if ltp > sma50 and ltp > sma200 and sma50 > sma200:
                status = "Stage 2 · >50D & >200D"
            elif ltp > sma50 and ltp > sma200:
                status = "Above 50D & 200D"
            elif ltp > sma50:
                status = "Above 50D SMA"
            elif ltp > sma200:
                status = "Above 200D (<50D)"
            else:
                status = "Below 50D & 200D"
        elif sma50:
            status = "Above 50D SMA" if ltp > sma50 else "Below 50D SMA"
        else:
            status = "Insufficient history"

        return {
            "score": round(min(15.0, points), 1),
            "max": 15,
            "status": status,
            "breakdown": breakdown,
            "signals": signals,
        }

    def enrich_symbol(self, symbol: str, benchmark: str = "Nifty 500", include_deep: bool = True) -> dict[str, Any]:
        sym = symbol.strip().upper()
        latest = self.get_latest_trading_date()
        two_years_ago = (date.fromisoformat(latest) - timedelta(days=730)).isoformat()

        tasks: dict[str, tuple[str, str, dict[str, Any], float]] = {
            "quote": ("cmmkt", "cm_get_stock_quote", {"symbol": sym}, 60.0),
            "sma20": ("bhavcopy", "moving_average", {"symbol": sym, "days": 20}, 300.0),
            "sma50": ("bhavcopy", "moving_average", {"symbol": sym, "days": 50}, 300.0),
            "sma200": ("bhavcopy", "moving_average", {"symbol": sym, "days": 200}, 300.0),
            "hi52": ("bhavcopy", "get_52_week_high_low", {"symbol": sym}, 300.0),
            "perf": ("bhavcopy", "get_price_performance", {"symbol": sym}, 300.0),
            "vol": ("bhavcopy", "get_volume_analysis", {"symbol": sym, "days": 20}, 300.0),
        }
        if include_deep:
            tasks["volatility"] = ("bhavcopy", "get_volatility", {"symbol": sym, "days": 60}, 600.0)
            tasks["vs_index"] = (
                "bhavcopy",
                "get_stock_vs_index",
                {"symbol": sym, "indexName": benchmark, "months": 6, "date": latest},
                600.0,
            )
            tasks["corporate_actions"] = (
                "bhavcopy",
                "get_corporate_actions",
                {"symbol": sym, "fromDate": two_years_ago, "toDate": latest},
                1800.0,
            )

        results: dict[str, Any] = {}
        with ThreadPoolExecutor(max_workers=len(tasks)) as pool:
            fmap = {
                key: pool.submit(self.call_tool, srv, tool, args, ttl)
                for key, (srv, tool, args, ttl) in tasks.items()
            }
            for key, fut in fmap.items():
                try:
                    results[key] = fut.result()
                except Exception as exc:
                    results[key] = {"error": str(exc)}

        stock = results["quote"].get("stock") if isinstance(results.get("quote"), dict) else None
        hi52 = results.get("hi52") if isinstance(results.get("hi52"), dict) and "error" not in results["hi52"] else None
        vol = results.get("vol") if isinstance(results.get("vol"), dict) and "error" not in results["vol"] else None
        perf = results.get("perf") if isinstance(results.get("perf"), dict) and "error" not in results["perf"] else None

        ltp = None
        if isinstance(stock, dict) and stock.get("lastTradedPrice") is not None:
            ltp = float(stock["lastTradedPrice"])
        elif hi52 and hi52.get("last_close") is not None:
            ltp = float(hi52["last_close"])

        def to_num(val: Any) -> float | None:
            if isinstance(val, (int, float)):
                return float(val)
            return None

        sma20 = to_num(results.get("sma20"))
        sma50 = to_num(results.get("sma50"))
        sma200 = to_num(results.get("sma200"))

        tech = self._compute_technical_score(ltp, sma20, sma50, sma200, hi52, vol)

        ca_raw = results.get("corporate_actions")
        ca_list = ca_raw.get("actions", []) if isinstance(ca_raw, dict) else []
        split_or_bonus = any(
            str(a.get("actionType", "")).upper() in {"SPLIT", "BONUS", "RIGHTS"}
            for a in ca_list
            if isinstance(a, dict)
        )

        return {
            "symbol": sym,
            "found": stock is not None or hi52 is not None,
            "updatedAt": results["quote"].get("updatedAt") if isinstance(results.get("quote"), dict) else None,
            "latestTradingDate": latest,
            "quote": stock,
            "ltp": ltp,
            "sma20": round(sma20, 2) if sma20 is not None else None,
            "sma50": round(sma50, 2) if sma50 is not None else None,
            "sma200": round(sma200, 2) if sma200 is not None else None,
            "hi52": hi52,
            "performance": perf.get("performance") if perf else None,
            "volume": vol,
            "volatility": results.get("volatility") if include_deep and "error" not in (results.get("volatility") or {}) else None,
            "vsIndex": results.get("vs_index") if include_deep and "error" not in (results.get("vs_index") or {}) else None,
            "corporateActions": ca_list if include_deep else None,
            "hasSplitOrBonus": split_or_bonus if include_deep else None,
            "technical": tech,
        }

    def enrich_batch(self, symbols: list[str], benchmark: str = "Nifty 500") -> dict[str, dict[str, Any]]:
        clean = list(dict.fromkeys(s.strip().upper() for s in symbols if s and s.strip()))[:40]
        if not clean:
            return {}
        out: dict[str, dict[str, Any]] = {}
        with ThreadPoolExecutor(max_workers=6) as pool:
            fmap = {pool.submit(self.enrich_symbol, sym, benchmark, True): sym for sym in clean}
            for fut in as_completed(fmap):
                sym = fmap[fut]
                try:
                    out[sym] = fut.result()
                except Exception as exc:
                    out[sym] = {"symbol": sym, "found": False, "error": str(exc)}
        return out

    def get_stock_history_chained(self, symbol: str, months: int = 6) -> dict[str, Any]:
        """Fetch >3 months of daily OHLCV history by chaining NSE MCP's 3-month window."""
        sym = symbol.strip().upper()
        latest = self.get_latest_trading_date()
        months = max(1, min(24, int(months)))

        if months <= 3:
            res = self.call_tool(
                "bhavcopy",
                "get_stock_history",
                {"symbol": sym, "months": months, "endDate": latest},
                ttl=300.0,
            )
            return res if isinstance(res, dict) else {"symbol": sym, "data": []}

        chunks_needed = (months + 2) // 3
        end_dt = latest
        all_rows: dict[str, dict[str, Any]] = {}
        remaining = months
        for _ in range(chunks_needed):
            span = min(3, remaining)
            res = self.call_tool(
                "bhavcopy",
                "get_stock_history",
                {"symbol": sym, "months": span, "endDate": end_dt},
                ttl=600.0,
            )
            if not isinstance(res, dict):
                break
            rows = res.get("data") or []
            if not rows:
                break
            for row in rows:
                if row.get("date"):
                    all_rows[row["date"]] = row
            remaining -= span
            if remaining <= 0:
                break
            earliest = min(row["date"] for row in rows if row.get("date"))
            end_dt = (date.fromisoformat(earliest) - timedelta(days=1)).isoformat()

        ordered = [all_rows[d] for d in sorted(all_rows.keys())]
        closes = [float(r["close"]) for r in ordered if r.get("close") is not None]
        vols = [float(r["volume"]) for r in ordered if r.get("volume") is not None]
        summary = {}
        if closes:
            summary = {
                "first_close": closes[0],
                "last_close": closes[-1],
                "period_high": max(float(r.get("high", r["close"])) for r in ordered if r.get("close") is not None),
                "period_low": min(float(r.get("low", r["close"])) for r in ordered if r.get("close") is not None),
                "return_pct": round((closes[-1] - closes[0]) / closes[0] * 100, 2) if closes[0] else 0.0,
                "avg_daily_vol": int(sum(vols) / len(vols)) if vols else 0,
            }
        return {
            "symbol": sym,
            "from_date": ordered[0]["date"] if ordered else None,
            "to_date": ordered[-1]["date"] if ordered else None,
            "trading_days": len(ordered),
            "summary": summary,
            "data": ordered,
        }

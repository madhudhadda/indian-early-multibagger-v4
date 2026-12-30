# Indian Early Multibagger Intelligence v4.0 (Live NSE MCP)

Recreated from **v3.0 (CSV-only)** and upgraded to connect directly to **NSE India's official, free, no-auth Streamable HTTP MCP servers**:

- **Live Market Snapshot (`cmmkt`)**: `https://mcp.nseindia.in/cmmkt/mcp` (18 tools — live equity/SME quotes, ~140 indices, top gainers/losers, market wrap)
- **Historical & Analytics (`bhavcopy`)**: `https://mcp.nseindia.in/bhavcopy/cm/mcp` (25 tools — 5-year EOD OHLCV across ~7,210 symbols, SMAs, 52W high/low, volume spikes, volatility, stock vs index beta/alpha, corporate actions, market mood/India VIX, breadth, index valuation)

## Quick Start

```bash
chmod +x start.sh
./start.sh
```

Or run directly:

```bash
uvicorn server:app --host 0.0.0.0 --port 8000
```

Then open `http://localhost:8000`.

## Key Upgrades from v3.0 → v4.0

1. **Zero Daily Price CSV Needed**: Every NSE ticker is enriched live via official NSE MCP (LTP, 1D%, 1W/1M/3M/6M/1Y returns, 20D/50D/200D SMAs, 52W range gauge, volume spike analysis, 60D volatility, beta/alpha vs Nifty 500, and 2-year corporate actions).
2. **Scoring Bug Fixes**:
   - **Balance Sheet & Ownership (20 pts)**: Fixed v3.0's 19-point max bug (FII/DII changed from 2+2 → 2.5+2.5).
   - **Technical Setup (15 pts)**: Now actually computed live from NSE MCP (`>50D` 4, `>200D` 4, `50D>200D` 2, `52W Pos` 3, `Volume` 2) instead of awarding 0 pts in JS.
   - **Forensic Quality (25 pts)**: Now assigns all 25 pts (`CFO/PAT` 8, `Pledge` 5, `Dilution` 4, `Auditor` 4, `Related-Party` 4) while keeping all hard `HOLD / INVESTIGATE` overrides.
3. **Live Market Pulse & Sector Rotation**: Real-time ribbon (Nifty 50, Midcap 150, Smallcap 250, India VIX, A/D breadth), valuation P/E percentiles, and 1D–1Y sector rotation heatbars.
4. **Live NSE Discovery & Comparator**: Search 3,194+ equities and 596 SME stocks, view most active by turnover, and compare up to 6 stocks on a normalized return SVG chart.
5. **Interactive Deep-Dive Research Drawer**: Slide-over dossier with price + SMA + volume chart, 52W range gauge, corporate actions, editable fundamentals/forensics, and one-click AI prompt export.
6. **Built-in Live NSE MCP Console**: Inspect all 43 dynamically discovered official NSE MCP tools and run live JSON-RPC calls from the browser.

## Cloud Deployment (Free Tier Ready)

Included configs make this project ready for zero-config cloud hosting:

- **Render (Recommended, no card)**: Push this folder to GitHub, then click **New → Blueprint** on Render. [render.yaml](render.yaml) configures the free Python tier in **Singapore** with `/healthz` health checks.
- **Vercel (Python Runtime, no card)**: Import the GitHub repo in Vercel. [app.py](app.py) and `requirements.txt` enable automatic FastAPI detection.
- **Docker (Cloud Run / Railway / Fly.io / VPS)**: Build with `docker build -t multibagger-v4 .` and run with `docker run -p 8000:8000 multibagger-v4`.

## Fundamentals CSV Schema

Required columns:
`symbol,market_cap_cr,sales_growth_3y,profit_growth_3y,roce,debt_equity,promoter_pct`

Optional forensic columns:
`name,exchange,pledge_pct,cfo_pat,sales_growth,pat_growth,shareholder_change_pct,fii_change_pct,dii_change_pct,dilution_pct,auditor_flag,related_party_flag`

> **Data Integrity Notice**: NSE's official MCP servers do **not** expose fundamental accounting ratios (ROCE, CAGRs, pledge, CFO/PAT, auditor remarks). Those remain user-supplied via CSV or manual entry. Market data is for research/educational use only and is not SEBI investment advice.

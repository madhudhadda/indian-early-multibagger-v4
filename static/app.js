/* Indian Early Multibagger Intelligence v4.0 — Frontend Application */
(() => {
  'use strict';

  const STORAGE_KEY = 'iem_v4_state_v1';

  // Verified live NSE symbols (fundamental fields intentionally left blank to maintain strict data integrity)
  const LIVE_WATCHLIST_SEEDS = [
    { symbol: 'KPITTECH', name: 'KPIT Technologies Ltd', market_cap_cr: 4200, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'CDSL', name: 'Central Depository Services', market_cap_cr: 3800, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'KAYNES', name: 'Kaynes Technology India', market_cap_cr: 4600, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'APARINDS', name: 'Apar Industries Ltd', market_cap_cr: 4900, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'JUBLINGREA', name: 'Jubilant Ingrevia Ltd', market_cap_cr: 3400, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'TRUALT', name: 'TruAlt Bioenergy Ltd', market_cap_cr: 1450, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'SHALPAINTS', name: 'Shalimar Paints Ltd', market_cap_cr: 480, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'MASKINVEST', name: 'Mask Investments Ltd', market_cap_cr: 240, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'SUPREME', name: 'Supreme Holdings & Hosp.', market_cap_cr: 320, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
    { symbol: 'MONOMARK', name: 'Monomark (NSE EQ)', market_cap_cr: 380, note: 'Live NSE seed (edit Mcap & import fundamentals CSV)' },
  ];

  // Clearly fictional v3.0 parity dataset (not real listed companies)
  const FICTIONAL_DEMO = [
    { symbol: 'DEMO_A1', name: 'Illustrative Precision Ltd (Fictional)', market_cap_cr: 250, sales_growth_3y: 26, profit_growth_3y: 38, roce: 27, debt_equity: 0.12, promoter_pct: 64, pledge_pct: 0, cfo_pat: 1.15, pat_growth: 32, sales_growth: 24, fii_change_pct: 1.4, dii_change_pct: 1.8, dilution_pct: 0, auditor_flag: 'no', related_party_flag: 'no' },
    { symbol: 'DEMO_A2', name: 'Illustrative ChemWorks (Fictional)', market_cap_cr: 410, sales_growth_3y: 19, profit_growth_3y: 24, roce: 18, debt_equity: 0.55, promoter_pct: 52, pledge_pct: 24, cfo_pat: 0.42, pat_growth: 12, sales_growth: 14, dilution_pct: 5, auditor_flag: 'no', related_party_flag: 'high' },
    { symbol: 'DEMO_B1', name: 'Illustrative Grid Systems (Fictional)', market_cap_cr: 1450, sales_growth_3y: 22, profit_growth_3y: 31, roce: 23, debt_equity: 0.18, promoter_pct: 58, pledge_pct: 0, cfo_pat: 1.08, pat_growth: 28, sales_growth: 21, fii_change_pct: 2.1, dii_change_pct: 1.2, dilution_pct: 0, auditor_flag: 'no', related_party_flag: 'no' },
    { symbol: 'DEMO_B2', name: 'Illustrative Textiles Co (Fictional)', market_cap_cr: 2850, sales_growth_3y: 16, profit_growth_3y: 21, roce: 17, debt_equity: 0.35, promoter_pct: 61, pledge_pct: 2, cfo_pat: 0.85, shareholder_change_pct: -12, dilution_pct: 2, auditor_flag: 'no', related_party_flag: 'no' },
  ];

  const state = {
    firms: [],
    prices: [],
    liveCache: {},      // symbol -> live NSE MCP enrichment object
    weights: { growth: 40, own: 20, tech: 15, forensic: 25 },
    sort: { A: { col: 'score', dir: 'desc' }, B: { col: 'score', dir: 'desc' } },
    filters: {
      A: { search: '', tech: 'all', cleanOnly: false, minScore: 0 },
      B: { search: '', tech: 'all', cleanOnly: false, minScore: 0 },
    },
    rotationPeriod: '1M',
    discoveryMode: 'active',
    discoveryRows: [],
    mcpTools: { cmmkt: [], bhavcopy: [] },
    latestTradingDate: null,
    activeDrawerSymbol: null,
    drawerHistoryMonths: 6,
  };

  // --- Utilities ---
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (v) => String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const num = (v) => {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const parsed = Number(String(v).replace(/,/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  };

  const fmtNum = (v, d = 2) => {
    const n = typeof v === 'number' ? v : num(v);
    if (n === null) return '—';
    return n.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  };

  const fmtInt = (v) => {
    const n = typeof v === 'number' ? v : num(v);
    if (n === null) return '—';
    return Math.round(n).toLocaleString('en-IN');
  };

  const fmtPct = (v, showSign = true) => {
    const n = typeof v === 'number' ? v : num(v);
    if (n === null) return '—';
    const sign = showSign && n > 0 ? '+' : '';
    return `${sign}${n.toFixed(2)}%`;
  };

  const pctClass = (v) => {
    const n = typeof v === 'number' ? v : num(v);
    if (n === null || n === 0) return '';
    return n > 0 ? 'good-text' : 'bad-text';
  };

  function toast(msg, kind = 'info') {
    const box = $('#toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  async function api(path, opts = {}) {
    const res = await fetch(path, opts);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        detail = j.detail || detail;
      } catch (_) {}
      throw new Error(detail);
    }
    return res.json();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        firms: state.firms,
        weights: state.weights,
        liveCache: state.liveCache,
        theme: document.documentElement.dataset.theme || 'light',
      }));
    } catch (_) {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.firms)) state.firms = parsed.firms;
      if (parsed.weights) state.weights = { ...state.weights, ...parsed.weights };
      if (parsed.liveCache && typeof parsed.liveCache === 'object') state.liveCache = parsed.liveCache;
      if (parsed.theme) applyTheme(parsed.theme);
    } catch (_) {}
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const isDark = theme === 'dark';
    $('#themeIconMoon').hidden = isDark;
    $('#themeIconSun').hidden = !isDark;
  }

  // --- CSV Parser (RFC-4180 compliant) ---
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (inQ && text[i + 1] === '"') { cell += '"'; i++; }
        else inQ = !inQ;
      } else if (c === ',' && !inQ) {
        row.push(cell); cell = '';
      } else if ((c === '\n' || c === '\r') && !inQ) {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell);
        if (row.some((x) => x.trim())) rows.push(row);
        row = []; cell = '';
      } else {
        cell += c;
      }
    }
    row.push(cell);
    if (row.some((x) => x.trim())) rows.push(row);
    const headers = (rows.shift() || []).map((h) => h.trim().toLowerCase());
    return rows.map((r) => Object.fromEntries(headers.map((k, i) => [k, (r[i] || '').trim()])));
  }

  // --- Offline Price Technical Fallback (if Daily Prices CSV imported) ---
  function offlineTechnical(sym) {
    const closes = state.prices
      .filter((p) => (p.symbol || '').toUpperCase() === (sym || '').toUpperCase())
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .map((p) => num(p.close))
      .filter((v) => v !== null);
    if (closes.length < 50) return null;
    const sma50 = closes.slice(-50).reduce((a, b) => a + b, 0) / 50;
    const ltp = closes[closes.length - 1];
    const above50 = ltp > sma50;
    return {
      score: above50 ? 6 : 0,
      max: 15,
      status: above50 ? 'Above 50D (CSV)' : 'Below 50D (CSV)',
      signals: [above50 ? 'Above 50D SMA (CSV)' : 'Below 50D SMA (CSV)'],
      offline: true,
    };
  }

  // --- v4.0 Scoring Engine (fixes v3.0 missing technical & forensic points) ---
  function computeScore(firm) {
    const sym = (firm.symbol || '').toUpperCase();
    const live = state.liveCache[sym];

    // Pillar 1: Growth & Profitability (raw max 40)
    let growth = 0;
    const p3y = num(firm.profit_growth_3y);
    const s3y = num(firm.sales_growth_3y);
    const roce = num(firm.roce);
    const pg = num(firm.pat_growth);
    const sg = num(firm.sales_growth);
    if (p3y !== null) growth += Math.max(0, Math.min(15, (p3y / 40) * 15));
    if (s3y !== null) growth += Math.max(0, Math.min(10, (s3y / 30) * 10));
    if (roce !== null) growth += Math.max(0, Math.min(10, (roce / 30) * 10));
    if (pg !== null) growth += Math.max(0, Math.min(3, (pg / 30) * 3));
    if (sg !== null) growth += Math.max(0, Math.min(2, (sg / 25) * 2));

    // Pillar 2: Balance Sheet & Ownership (raw max 20 — fixed from v3.0's 19)
    let own = 0;
    const de = num(firm.debt_equity);
    const prom = num(firm.promoter_pct);
    const fii = num(firm.fii_change_pct);
    const dii = num(firm.dii_change_pct);
    if (de !== null) own += Math.max(0, Math.min(8, (1 - de) * 8));
    if (prom !== null) own += Math.max(0, Math.min(7, (prom / 70) * 7));
    if (fii !== null) own += Math.max(0, Math.min(2.5, fii));
    if (dii !== null) own += Math.max(0, Math.min(2.5, dii));

    // Pillar 3: Live Technical Setup (raw max 15 — powered by NSE MCP)
    let techObj = live?.technical || offlineTechnical(sym) || { score: 0, max: 15, status: 'Not enriched', signals: [] };
    const tech = Math.max(0, Math.min(15, Number(techObj.score) || 0));

    // Pillar 4: Forensic Quality (raw max 25 — fixed from v3.0's 13)
    let forensic = 0;
    const cfo = num(firm.cfo_pat);
    const pledge = num(firm.pledge_pct);
    const dilution = num(firm.dilution_pct);
    const audRaw = String(firm.auditor_flag || '').trim();
    const rptRaw = String(firm.related_party_flag || '').trim();
    const shChg = num(firm.shareholder_change_pct);

    if (cfo !== null) forensic += Math.max(0, Math.min(8, (cfo / 1.2) * 8));
    if (pledge !== null) forensic += pledge <= 0 ? 5 : Math.max(0, 5 - pledge / 10);
    if (dilution !== null) forensic += dilution <= 0 ? 4 : Math.max(0, 4 - (dilution / 20) * 4);
    if (audRaw) forensic += /yes|true|qualified|adverse/i.test(audRaw) ? 0 : 4;
    if (rptRaw) forensic += /yes|true|high/i.test(rptRaw) ? 0 : 4;

    // Hard HOLD / INVESTIGATE Override Flags (strictly preserved from v3.0)
    const flags = [];
    if (pledge !== null && pledge > 20) flags.push('High pledge');
    if (cfo !== null && cfo < 0.5) flags.push('Weak cash conversion');
    if (dilution !== null && dilution > 20) flags.push('High dilution');
    if (/yes|true|qualified|adverse/i.test(audRaw)) flags.push('Auditor flag');
    if (/yes|true|high/i.test(rptRaw)) flags.push('Related-party flag');
    if (shChg !== null && shChg < -10) flags.push('Shareholder decline >10%');

    // Apply sandbox weights (auto-normalized to 100)
    const w = state.weights;
    const wSum = Math.max(1, w.growth + w.own + w.tech + w.forensic);
    const weighted =
      ((growth / 40) * w.growth +
        (own / 20) * w.own +
        (tech / 15) * w.tech +
        (forensic / 25) * w.forensic) * (100 / wSum);

    return {
      score: Math.round(Math.min(100, weighted)),
      pillars: {
        growth: Math.round(growth * 10) / 10,
        own: Math.round(own * 10) / 10,
        tech: Math.round(tech * 10) / 10,
        forensic: Math.round(forensic * 10) / 10,
      },
      flags,
      technical: techObj,
      live,
    };
  }

  function getUniverse(w) {
    return state.firms
      .filter((f) => {
        const m = num(f.market_cap_cr);
        return m !== null && (w === 'A' ? m >= 100 && m <= 500 : m > 500 && m <= 5000);
      })
      .map((f) => ({ ...f, ...computeScore(f) }));
  }

  function filterAndSortUniverse(w) {
    const flt = state.filters[w];
    const srt = state.sort[w];
    let rows = getUniverse(w);

    if (flt.search) {
      const q = flt.search.toLowerCase();
      rows = rows.filter((r) => (r.symbol || '').toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q));
    }
    if (flt.cleanOnly) rows = rows.filter((r) => r.flags.length === 0);
    if (flt.minScore > 0) rows = rows.filter((r) => r.score >= flt.minScore);
    if (flt.tech !== 'all') {
      rows = rows.filter((r) => {
        const st = (r.technical?.status || '').toLowerCase();
        const pos = r.live?.hi52?.position_in_range_pct;
        const spikes = r.live?.volume?.volume_spike_days || 0;
        if (flt.tech === 'stage2') return st.includes('stage 2');
        if (flt.tech === 'above50') return st.includes('above 50d') || st.includes('>50d');
        if (flt.tech === 'near52w') return typeof pos === 'number' && pos >= 75;
        if (flt.tech === 'volspike') return spikes >= 1;
        return true;
      });
    }

    rows.sort((a, b) => {
      const dir = srt.dir === 'asc' ? 1 : -1;
      const getVal = (r) => {
        switch (srt.col) {
          case 'symbol': return r.symbol || '';
          case 'market_cap_cr': return num(r.market_cap_cr) ?? -1;
          case 'ltp': return r.live?.ltp ?? -1;
          case 'chg1d': return r.live?.quote?.perChange ?? -999;
          case 'sales_growth_3y': return num(r.sales_growth_3y) ?? -999;
          case 'profit_growth_3y': return num(r.profit_growth_3y) ?? -999;
          case 'roce': return num(r.roce) ?? -999;
          case 'score': return r.score;
          default: return r.score;
        }
      };
      const va = getVal(a), vb = getVal(b);
      if (typeof va === 'string') return va.localeCompare(vb) * dir;
      return (va - vb) * dir;
    });
    return rows;
  }

  // --- Rendering: Universes & KPIs ---
  function renderUniverseTable(w) {
    const wrap = $(w === 'A' ? '#tableWrapA' : '#tableWrapB');
    const rows = filterAndSortUniverse(w).slice(0, 20);
    if (!rows.length) {
      wrap.innerHTML = `<div class="empty-state"><strong>No matching companies in Universe ${w}</strong>Import a Fundamentals CSV in Data Centre &amp; MCP, add a symbol manually, or click "Load Live NSE Watchlist" on Overview.</div>`;
      return;
    }

    const cols = [
      { key: 'symbol', label: 'Symbol' },
      { key: 'market_cap_cr', label: 'Mcap ₹Cr' },
      { key: 'ltp', label: 'Live LTP' },
      { key: 'chg1d', label: '1D %' },
      { key: 'sales_growth_3y', label: 'Sales 3Y' },
      { key: 'profit_growth_3y', label: 'PAT 3Y' },
      { key: 'roce', label: 'ROCE' },
      { key: 'score', label: 'Score / 100' },
    ];
    const srt = state.sort[w];
    let html = `<table><thead><tr>`;
    cols.forEach((c) => {
      const arrow = srt.col === c.key ? (srt.dir === 'asc' ? ' ▲' : ' ▼') : '';
      html += `<th class="sortable" data-sort-univ="${w}" data-sort-col="${c.key}">${c.label}${arrow}</th>`;
    });
    html += `<th>Live Technical</th><th>52W Pos</th><th>Forensic Status</th></tr></thead><tbody>`;

    rows.forEach((r) => {
      const live = r.live;
      const chg = live?.quote?.perChange;
      const pos52 = live?.hi52?.position_in_range_pct;
      const barCls = r.score >= 70 ? 'high' : r.score >= 45 ? 'mid' : 'low';
      const techLabel = r.technical?.status || 'Not enriched';
      const techTagCls = techLabel.includes('Stage 2') || techLabel.includes('Above 50D & 200D')
        ? 'tag-good'
        : techLabel.includes('Below')
          ? 'tag-bad'
          : 'tag';
      const caBadge = live?.hasSplitOrBonus ? ` <span class="tag tag-warn" title="Split/Bonus/Rights detected in last 2Y — verify adjusted returns">CA</span>` : '';
      const breakdownTitle = `Growth ${r.pillars.growth}/40 · Own ${r.pillars.own}/20 · Tech ${r.pillars.tech}/15 · Forensic ${r.pillars.forensic}/25`;

      html += `<tr class="clickable-row" data-open-sym="${esc(r.symbol)}">
        <td><div class="sym-cell"><span class="sym-link">${esc(r.symbol)}${caBadge}</span><span class="sym-sub">${esc(r.name || '—')}</span></div></td>
        <td class="mono">${fmtInt(r.market_cap_cr)}</td>
        <td class="mono">${live?.ltp != null ? '₹' + fmtNum(live.ltp) : '<span class="muted-sm">—</span>'}</td>
        <td class="mono ${pctClass(chg)}">${chg != null ? fmtPct(chg) : '—'}</td>
        <td class="mono">${num(r.sales_growth_3y) != null ? fmtPct(r.sales_growth_3y, false) : '—'}</td>
        <td class="mono">${num(r.profit_growth_3y) != null ? fmtPct(r.profit_growth_3y, false) : '—'}</td>
        <td class="mono">${num(r.roce) != null ? fmtPct(r.roce, false) : '—'}</td>
        <td title="${esc(breakdownTitle)}"><div class="score-pill"><strong class="mono">${r.score}</strong><div class="score-bar-track"><div class="score-bar-fill ${barCls}" style="width:${r.score}%"></div></div></div></td>
        <td><span class="tag ${techTagCls}">${esc(techLabel)}</span></td>
        <td class="mono">${typeof pos52 === 'number' ? pos52.toFixed(0) + '%' : '—'}</td>
        <td>${r.flags.length ? `<span class="tag tag-bad">HOLD: ${esc(r.flags.join(', '))}</span>` : `<span class="tag tag-good">Clean</span>`}</td>
      </tr>`;
    });

    html += `</tbody></table>`;
    wrap.innerHTML = html;

    $$('th[data-sort-univ]', wrap).forEach((th) => {
      th.onclick = () => {
        const col = th.dataset.sortCol;
        if (state.sort[w].col === col) {
          state.sort[w].dir = state.sort[w].dir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sort[w].col = col;
          state.sort[w].dir = col === 'symbol' ? 'asc' : 'desc';
        }
        renderUniverseTable(w);
      };
    });

    $$('tr[data-open-sym]', wrap).forEach((tr) => {
      tr.onclick = () => openResearchDrawer(tr.dataset.openSym);
    });
  }

  function refreshAllUniverses() {
    const uA = getUniverse('A');
    const uB = getUniverse('B');
    const enrichedCount = state.firms.filter((f) => state.liveCache[(f.symbol || '').toUpperCase()]?.found).length;
    const alertCount = state.firms.filter((f) => computeScore(f).flags.length > 0).length;

    $('#kpiTotalFirms').textContent = state.firms.length;
    $('#kpiEnrichedSub').textContent = `${enrichedCount} live-enriched via NSE MCP`;
    $('#kpiUnivA').textContent = uA.length;
    $('#kpiUnivB').textContent = uB.length;
    $('#kpiAlerts').textContent = alertCount;
    $('#tabCountA').textContent = uA.length;
    $('#tabCountB').textContent = uB.length;

    renderUniverseTable('A');
    renderUniverseTable('B');
  }

  // --- Market Pulse Loading ---
  async function loadMarketPulse() {
    const badge = $('#mcpStatusBadge');
    const badgeTxt = $('#mcpStatusText');
    try {
      const pulse = await api('/api/market/pulse');
      state.latestTradingDate = pulse.latestTradingDate;
      $('#latestDateLabel').textContent = pulse.latestTradingDate || '—';

      badge.className = 'conn-indicator online';
      badgeTxt.textContent = 'NSE MCP Live';

      // Ribbon tickers
      const mood = pulse.mood && !pulse.mood.error ? pulse.mood : null;
      const breadth = pulse.breadth && !pulse.breadth.error ? pulse.breadth : null;
      const wrap = pulse.wrap && !pulse.wrap.error ? pulse.wrap : null;
      const keyBench = wrap?.keyBenchmarks || [];

      const findIndex = (namePart) => {
        const list = pulse.broad_indices?.indices?.broad || [];
        return list.find((i) => i.indexName.toLowerCase() === namePart.toLowerCase());
      };

      const n50 = findIndex('NIFTY 50') || (wrap?.benchmark ? { last: wrap.benchmark.last, percChange: wrap.benchmark.percChange } : null);
      const mid150 = keyBench.find((b) => /midcap 150/i.test(b.name)) || findIndex('NIFTY MIDCAP 150');
      const sc250 = keyBench.find((b) => /smallcap 250/i.test(b.name)) || findIndex('NIFTY SMALLCAP 250');
      const vix = mood?.india_vix;

      const chip = (label, val, chg) => `
        <div class="ticker-chip">
          <span class="t-name">${label}</span>
          <span class="t-val mono">${val}</span>
          ${chg !== undefined && chg !== null ? `<span class="t-chg mono ${pctClass(chg)}">${fmtPct(chg)}</span>` : ''}
        </div>`;

      $('#ribbonTickers').innerHTML = [
        chip('NIFTY 50', n50 ? fmtNum(n50.last, 1) : '—', n50?.percChange),
        chip('MIDCAP 150', mid150 ? fmtNum(mid150.last, 1) : '—', mid150?.percChange),
        chip('SMALLCAP 250', sc250 ? fmtNum(sc250.last, 1) : '—', sc250?.percChange),
        chip('INDIA VIX', vix ? fmtNum(vix.level, 2) : '—', vix?.change_1d_pct),
        chip('A/D RATIO', breadth ? `${fmtNum(breadth.ad_ratio, 2)}` : '—', null),
      ].join('');

      // Live coverage KPI
      const seg = pulse.allstocks?.segmentCounts;
      if (seg) {
        $('#kpiNseCoverage').textContent = fmtInt(seg.EQUITY);
        $('#kpiNseCovSub').textContent = `${fmtInt(seg.EQUITY)} EQ · ${fmtInt(seg.SME)} SME · ${fmtInt(mood?.index_breadth?.equity_indices || 146)} Indices`;
      }

      // Market Mood & Valuation Panel
      renderMarketMood(mood, breadth, pulse.smallcap_val, pulse.nifty_val);

      // Market Wrap Panel
      renderMarketWrap(wrap, pulse.allstocks);

      // Overview Gainers & Losers
      const gainers = pulse.movers?.gainers || [];
      const losers = pulse.movers?.losers || [];
      $('#overviewGainersWrap').innerHTML = renderMiniMoversTable(gainers, true);
      $('#overviewLosersWrap').innerHTML = renderMiniMoversTable(losers, false);
      $$('tr[data-open-sym]', $('#tab-overview')).forEach((tr) => {
        tr.onclick = () => openResearchDrawer(tr.dataset.openSym);
      });
    } catch (err) {
      badge.className = 'conn-indicator error';
      badgeTxt.textContent = 'MCP Offline';
      toast(`Failed to reach NSE MCP: ${err.message}`, 'error');
    }
  }

  function renderMarketMood(mood, breadth, scVal, n50Val) {
    const tag = $('#moodReadingTag');
    const reading = mood?.stock_breadth?.reading || 'Unavailable';
    tag.textContent = reading;
    tag.className = `tag ${/advance|bull|rally/i.test(reading) ? 'tag-good' : /decline|bear|weak/i.test(reading) ? 'tag-bad' : 'tag-warn'}`;

    const adv = breadth?.advances ?? 0;
    const dec = breadth?.declines ?? 0;
    const total = Math.max(1, adv + dec);
    const advPct = (adv / total) * 100;
    const decPct = (dec / total) * 100;
    const vix = mood?.india_vix;
    const scPe = scVal?.pe;
    const nPe = n50Val?.pe;

    const fmtOrd = (v) => {
      const n = Math.round(v);
      const s = ['th', 'st', 'nd', 'rd'];
      const m = n % 100;
      return n + (s[(m - 20) % 10] || s[m] || s[0]);
    };

    $('#marketMoodPanel').innerHTML = `
      <div class="metric-row">
        <div class="mini-stat">
          <div class="ms-label">India VIX</div>
          <div class="ms-val mono">${vix ? fmtNum(vix.level, 2) : '—'}</div>
          <div class="ms-sub">${vix?.range ? `1Y ${fmtOrd(vix.range.percentile)} pct · ${vix.vs_1m_ago?.direction || ''}` : '—'}</div>
        </div>
        <div class="mini-stat">
          <div class="ms-label">Smallcap 100 P/E</div>
          <div class="ms-val mono">${scPe ? fmtNum(scPe.current, 1) + 'x' : '—'}</div>
          <div class="ms-sub">${scPe ? `Median ${scPe.median}x · ${fmtOrd(scPe.percentile)} pct` : '—'}</div>
        </div>
        <div class="mini-stat">
          <div class="ms-label">Nifty 50 P/E</div>
          <div class="ms-val mono">${nPe ? fmtNum(nPe.current, 1) + 'x' : '—'}</div>
          <div class="ms-sub">${nPe ? `Median ${nPe.median}x · ${fmtOrd(nPe.percentile)} pct` : '—'}</div>
        </div>
      </div>
      <div class="meter-block">
        <div class="meter-head">
          <span><strong>Stock Breadth</strong> (${fmtInt(breadth?.total_stocks)} traded)</span>
          <span class="mono"><span class="good-text">${fmtInt(adv)} Adv</span> · <span class="bad-text">${fmtInt(dec)} Dec</span> · A/D ${fmtNum(breadth?.ad_ratio, 2)}</span>
        </div>
        <div class="meter-track">
          <div class="meter-adv" style="width:${advPct.toFixed(1)}%"></div>
          <div class="meter-dec" style="width:${decPct.toFixed(1)}%"></div>
        </div>
      </div>
      <div class="meter-block">
        <div class="meter-head">
          <span><strong>Index Breadth</strong> (${mood?.index_breadth?.equity_indices || 0} NSE indices)</span>
          <span class="mono">${mood?.index_breadth?.up || 0} Up · ${mood?.index_breadth?.down || 0} Down (${mood?.index_breadth?.up_pct || 0}%)</span>
        </div>
        <div class="meter-track">
          <div class="meter-fill" style="width:${mood?.index_breadth?.up_pct || 0}%"></div>
        </div>
      </div>
    `;
  }

  function renderMarketWrap(wrap, allstocks) {
    if (!wrap) {
      $('#marketWrapPanel').innerHTML = '<p class="muted-sm">Market wrap unavailable.</p>';
      return;
    }
    $('#wrapTimestamp').textContent = `${wrap.date || ''} · ${wrap.time || ''} IST · Crawled via cm-market-mcp`;
    const losers = (wrap.sectoral?.losers || []).slice(0, 3);
    const gainers = (wrap.sectoral?.gainers || []).slice(0, 3);
    const secBadges = [
      ...gainers.map((s) => `<span class="tag tag-good">${esc(s.name)} ${fmtPct(s.percChange)}</span>`),
      ...losers.map((s) => `<span class="tag tag-bad">${esc(s.name)} ${fmtPct(s.percChange)}</span>`),
    ].join(' ');

    $('#marketWrapPanel').innerHTML = `
      <div class="metric-row">
        <div class="mini-stat">
          <div class="ms-label">Nifty 50</div>
          <div class="ms-val mono">${fmtNum(wrap.benchmark?.last, 1)}</div>
          <div class="ms-sub mono ${pctClass(wrap.benchmark?.percChange)}">${fmtPct(wrap.benchmark?.percChange)}</div>
        </div>
        <div class="mini-stat">
          <div class="ms-label">Midcap 150</div>
          <div class="ms-val mono">${fmtNum(wrap.keyBenchmarks?.[1]?.last, 1)}</div>
          <div class="ms-sub mono ${pctClass(wrap.keyBenchmarks?.[1]?.percChange)}">${fmtPct(wrap.keyBenchmarks?.[1]?.percChange)}</div>
        </div>
        <div class="mini-stat">
          <div class="ms-label">Smallcap 250</div>
          <div class="ms-val mono">${fmtNum(wrap.keyBenchmarks?.[2]?.last, 1)}</div>
          <div class="ms-sub mono ${pctClass(wrap.keyBenchmarks?.[2]?.percChange)}">${fmtPct(wrap.keyBenchmarks?.[2]?.percChange)}</div>
        </div>
      </div>
      <div>
        <div class="ms-label" style="margin-bottom:6px;font-size:11.5px;color:var(--muted);font-weight:600;">Sectoral Highlights</div>
        <div class="btn-row">${secBadges || '<span class="muted-sm">No sectoral highlights returned.</span>'}</div>
      </div>
      <div class="muted-sm">
        Live cache refreshed every ${allstocks?.crawlIntervalMinutes || 1} min · Total tracked instruments: <strong class="mono">${fmtInt(allstocks?.segmentCounts?.TOTAL)}</strong>.
      </div>
    `;
  }

  function renderMiniMoversTable(rows, isGain) {
    if (!rows.length) return '<div class="empty-state">No movers data returned.</div>';
    let h = `<table><thead><tr><th>Symbol</th><th>LTP</th><th>Change %</th><th>Volume</th><th>Turnover</th></tr></thead><tbody>`;
    rows.slice(0, 7).forEach((r) => {
      const chg = num(r.perChange ?? r.net_price);
      h += `<tr class="clickable-row" data-open-sym="${esc(r.symbol)}">
        <td><span class="sym-link">${esc(r.symbol)}</span></td>
        <td class="mono">₹${fmtNum(r.ltp)}</td>
        <td class="mono ${isGain ? 'good-text' : 'bad-text'}">${fmtPct(chg)}</td>
        <td class="mono">${esc(r.trade_quantity || '—')}</td>
        <td class="mono">${esc(r.turnover || '—')}</td>
      </tr>`;
    });
    return h + '</tbody></table>';
  }

  // --- Sector Rotation ---
  async function loadSectorRotation(period = '1M') {
    state.rotationPeriod = period;
    const panel = $('#sectorRotationPanel');
    panel.innerHTML = '<div class="skeleton-block"></div><div class="skeleton-block"></div>';
    try {
      const data = await api(`/api/market/rotation?period=${encodeURIComponent(period)}&n=8&scope=sectoral`);
      const gainers = data.gainers || [];
      const losers = data.losers || [];
      const maxAbs = Math.max(1, ...gainers.map((g) => Math.abs(g.return_pct || 0)), ...losers.map((l) => Math.abs(l.return_pct || 0)));

      const listHtml = (items, isUp) => `
        <div class="rot-list">
          <div class="ms-label" style="font-size:11.5px;font-weight:600;color:var(--muted);margin-bottom:2px;">${isUp ? `Leading Sectors (${period})` : `Lagging Sectors (${period})`}</div>
          ${items.map((it) => `
            <div class="rot-row">
              <span class="rot-name" title="${esc(it.index)}">${esc(it.index)}</span>
              <div class="rot-bar-track"><div class="rot-bar-fill ${isUp ? 'up' : 'down'}" style="width:${Math.min(100, (Math.abs(it.return_pct || 0) / maxAbs) * 100).toFixed(1)}%"></div></div>
              <span class="rot-val mono ${isUp ? 'good-text' : 'bad-text'}">${fmtPct(it.return_pct)}</span>
            </div>`).join('')}
        </div>`;
      panel.innerHTML = listHtml(gainers, true) + listHtml(losers, false);
    } catch (err) {
      panel.innerHTML = `<p class="bad-text">Failed to load sector rotation: ${esc(err.message)}</p>`;
    }
  }

  // --- Live NSE Discovery Tab ---
  async function loadDiscovery(mode = state.discoveryMode) {
    state.discoveryMode = mode;
    const wrap = $('#discoveryTableWrap');
    wrap.innerHTML = '<div class="skeleton-block"></div>';
    try {
      let rows = [], title = '', desc = '';
      if (mode === 'active') {
        const res = await api('/api/market/active?n=30&sortBy=value');
        rows = (res.stocks || []).map((s) => ({
          symbol: s.symbol, col2: `₹${fmtNum(s.close)}`, col3: s.pct_change, col4: fmtInt(s.volume), col5: `₹${fmtNum((s.traded_value || 0) / 1e7, 1)} Cr`, series: s.series,
        }));
        title = `Most Active Equities by Turnover (${res.date || ''})`;
        desc = 'Top 30 NSE equities ranked by traded value via bhavcopy MCP.';
      } else if (mode === 'gainers' || mode === 'losers') {
        const res = await api('/api/market/movers?indexName=allSec&limit=25');
        const src = mode === 'gainers' ? (res.gainers || []) : (res.losers || []);
        rows = src.map((s) => ({
          symbol: s.symbol, col2: `₹${fmtNum(s.ltp)}`, col3: s.perChange, col4: s.trade_quantity || '—', col5: s.turnover || '—', series: s.series,
        }));
        title = mode === 'gainers' ? 'Live Top Gainers (All NSE Segments)' : 'Live Top Losers (All NSE Segments)';
        desc = 'Refreshed from NSE cm-market-mcp live snapshots.';
      } else if (mode === 'sme') {
        const res = await api('/api/market/sme?limit=60');
        rows = (res.stocks || []).map((s) => ({
          symbol: s.symbol, col2: `₹${fmtNum(s.lastTradedPrice)}`, col3: s.perChange, col4: fmtInt(s.volume), col5: `52W: ${fmtNum(s.fiftyTwoWeekLow)}–${fmtNum(s.fiftyTwoWeekHigh)}`, series: s.series,
        }));
        title = 'NSE SME Segment (SM / ST Series)';
        desc = 'Live micro-cap SME feed from cm-market-mcp.';
      } else if (mode === 'indices') {
        const res = await api('/api/market/indices?group=all');
        const all = [];
        Object.entries(res.indices || {}).forEach(([grp, arr]) => {
          (arr || []).forEach((i) => all.push({ symbol: i.indexName, col2: fmtNum(i.last, 1), col3: i.percChange, col4: `${fmtNum(i.low, 0)}–${fmtNum(i.high, 0)}`, col5: grp, isIndex: true }));
        });
        rows = all;
        title = `All Live NSE Indices (${rows.length})`;
        desc = 'Broad, sectoral, thematic, strategy, and fixed-income live indices.';
      }
      state.discoveryRows = rows;
      $('#discoveryTableTitle').textContent = title;
      $('#discoveryTableDesc').textContent = desc;
      renderDiscoveryTable();
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state bad-text">Failed to load discovery feed: ${esc(err.message)}</div>`;
    }
  }

  function renderDiscoveryTable() {
    const q = ($('#discoveryFilterInput').value || '').trim().toLowerCase();
    const rows = state.discoveryRows.filter((r) => !q || String(r.symbol).toLowerCase().includes(q));
    const wrap = $('#discoveryTableWrap');
    if (!rows.length) {
      wrap.innerHTML = '<div class="empty-state">No matching records.</div>';
      return;
    }
    const isIdx = state.discoveryMode === 'indices';
    let h = `<table><thead><tr><th>${isIdx ? 'Index Name' : 'Symbol'}</th><th>${isIdx ? 'Last' : 'LTP'}</th><th>Change %</th><th>${isIdx ? 'Day Range' : 'Volume'}</th><th>${isIdx ? 'Group' : 'Turnover / Range'}</th>${isIdx ? '' : '<th>Action</th>'}</tr></thead><tbody>`;
    rows.forEach((r) => {
      h += `<tr class="${r.isIndex ? '' : 'clickable-row'}" ${r.isIndex ? '' : `data-open-sym="${esc(r.symbol)}"`}>
        <td><span class="${r.isIndex ? '' : 'sym-link'}">${esc(r.symbol)}</span> ${r.series ? `<span class="tag">${esc(r.series)}</span>` : ''}</td>
        <td class="mono">${esc(r.col2)}</td>
        <td class="mono ${pctClass(r.col3)}">${fmtPct(r.col3)}</td>
        <td class="mono">${esc(r.col4)}</td>
        <td class="mono">${esc(r.col5)}</td>
        ${r.isIndex ? '' : `<td><button class="btn btn-sm" data-quick-add="${esc(r.symbol)}">+ Watch</button></td>`}
      </tr>`;
    });
    wrap.innerHTML = h + '</tbody></table>';
    $$('tr[data-open-sym]', wrap).forEach((tr) => {
      tr.onclick = (e) => {
        if (e.target.closest('button')) return;
        openResearchDrawer(tr.dataset.openSym);
      };
    });
    $$('button[data-quick-add]', wrap).forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        quickAddSymbol(btn.dataset.quickAdd);
      };
    });
  }

  // --- Multi-Stock Comparison Chart ---
  const SERIES_COLORS = ['#0b5d6b', '#057a55', '#d97706', '#be123c', '#2563eb', '#475569'];

  async function runCompare() {
    const raw = $('#compareInput').value;
    const months = Number($('#compareMonths').value) || 6;
    const symbols = raw.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 6);
    const out = $('#compareResultWrap');
    if (symbols.length < 2) {
      toast('Enter at least 2 NSE symbols separated by commas.', 'error');
      return;
    }
    out.innerHTML = '<div class="skeleton-block"></div>';
    try {
      const data = await api('/api/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols, months }),
      });
      const stats = data.summary?.stocks || [];
      const series = data.series || {};

      let html = buildNormalizedSvgChart(series);
      if (stats.length) {
        html += `<div class="table-wrap space-top"><table><thead><tr><th>Symbol</th><th>Start</th><th>Latest</th><th>Return %</th><th>Max Drawdown</th><th>Trading Days</th></tr></thead><tbody>`;
        stats.forEach((s) => {
          html += `<tr class="clickable-row" data-open-sym="${esc(s.symbol)}">
            <td><span class="sym-link">${esc(s.symbol)}</span></td>
            <td class="mono">₹${fmtNum(s.start_price)}</td>
            <td class="mono">₹${fmtNum(s.end_price)}</td>
            <td class="mono ${pctClass(s.return_pct)}"><strong>${fmtPct(s.return_pct)}</strong></td>
            <td class="mono bad-text">-${fmtNum(s.max_drawdown)}%</td>
            <td class="mono">${fmtInt(s.trading_days)}</td>
          </tr>`;
        });
        html += `</tbody></table></div>`;
      }
      out.innerHTML = html;
      $$('tr[data-open-sym]', out).forEach((tr) => {
        tr.onclick = () => openResearchDrawer(tr.dataset.openSym);
      });
    } catch (err) {
      out.innerHTML = `<p class="bad-text">Comparison failed: ${esc(err.message)}</p>`;
    }
  }

  function buildNormalizedSvgChart(seriesMap) {
    const entries = Object.entries(seriesMap).filter(([, arr]) => arr.length >= 2);
    if (!entries.length) return '';
    const W = 820, H = 250, P = { l: 48, r: 16, t: 14, b: 26 };
    const allVals = entries.flatMap(([, arr]) => arr.map((p) => p.indexed));
    const minV = Math.min(95, ...allVals);
    const maxV = Math.max(105, ...allVals);
    const span = Math.max(1, maxV - minV);
    const maxLen = Math.max(...entries.map(([, arr]) => arr.length));
    const xOf = (i, len) => P.l + ((i / Math.max(1, len - 1)) * (W - P.l - P.r));
    const yOf = (v) => P.t + ((maxV - v) / span) * (H - P.t - P.b);

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const val = minV + (span * k) / 4;
      const y = yOf(val).toFixed(1);
      grid += `<line x1="${P.l}" y1="${y}" x2="${W - P.r}" y2="${y}" stroke="var(--border)" stroke-dasharray="${Math.abs(val - 100) < 2 ? '' : '3,3'}"/>`;
      grid += `<text x="${P.l - 6}" y="${Number(y) + 4}" text-anchor="end" font-size="10.5" fill="var(--muted)" font-family="var(--font-mono)">${val.toFixed(0)}</text>`;
    }

    const baseLineY = yOf(100).toFixed(1);
    grid += `<line x1="${P.l}" y1="${baseLineY}" x2="${W - P.r}" y2="${baseLineY}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4,4" opacity="0.6"/>`;

    const paths = entries.map(([sym, arr], idx) => {
      const color = SERIES_COLORS[idx % SERIES_COLORS.length];
      const d = arr.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i, arr.length).toFixed(1)},${yOf(p.indexed).toFixed(1)}`).join(' ');
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.1" stroke-linejoin="round"><title>${esc(sym)}: ${arr[arr.length - 1].indexed.toFixed(1)} (Base 100)</title></path>`;
    }).join('');

    const legend = entries.map(([sym, arr], idx) => {
      const color = SERIES_COLORS[idx % SERIES_COLORS.length];
      const lastRet = arr[arr.length - 1].indexed - 100;
      return `<span class="legend-item"><span class="legend-swatch" style="background:${color}"></span><strong class="mono">${esc(sym)}</strong> <span class="mono ${pctClass(lastRet)}">${fmtPct(lastRet)}</span></span>`;
    }).join('');

    const firstDate = entries[0][1][0]?.date || '';
    const lastDate = entries[0][1][entries[0][1].length - 1]?.date || '';

    return `<div class="chart-container">
      <div class="chart-legend">${legend}</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;max-height:260px;" role="img" aria-label="Normalized return comparison chart">
        ${grid}${paths}
        <text x="${P.l}" y="${H - 6}" font-size="10.5" fill="var(--muted)" font-family="var(--font-mono)">${esc(firstDate)} (Base = 100)</text>
        <text x="${W - P.r}" y="${H - 6}" text-anchor="end" font-size="10.5" fill="var(--muted)" font-family="var(--font-mono)">${esc(lastDate)} (${maxLen}d)</text>
      </svg>
    </div>`;
  }

  // --- Live Enrichment ---
  async function enrichUniverse(w) {
    const syms = getUniverse(w).map((f) => f.symbol).filter((s) => s && !String(s).startsWith('DEMO_'));
    if (!syms.length) {
      toast(`No real NSE symbols in Universe ${w} to enrich.`, 'info');
      return;
    }
    const btn = $(`[data-enrich-univ="${w}"]`);
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = `Enriching ${syms.length}…`;
    try {
      const res = await api('/api/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: syms, benchmark: 'Nifty 500' }),
      });
      Object.entries(res.results || {}).forEach(([k, v]) => {
        if (v && v.found) state.liveCache[k.toUpperCase()] = v;
      });
      saveState();
      refreshAllUniverses();
      toast(`Enriched ${Object.values(res.results || {}).filter((x) => x.found).length}/${syms.length} Universe ${w} stocks live via NSE MCP.`, 'success');
    } catch (err) {
      toast(`Enrichment error: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }

  // --- Deep-Dive Stock Research Drawer ---
  async function openResearchDrawer(symbol) {
    const sym = String(symbol || '').trim().toUpperCase();
    if (!sym) return;
    state.activeDrawerSymbol = sym;
    $('#drawerSymbol').textContent = sym;
    const firm = state.firms.find((f) => (f.symbol || '').toUpperCase() === sym);
    $('#drawerCompanyName').textContent = firm?.name || 'Official NSE MCP Live Dossier';
    $('#drawerSeriesTag').textContent = 'EQ';
    const utag = $('#drawerUniverseTag');
    if (firm) {
      const m = num(firm.market_cap_cr);
      utag.hidden = false;
      utag.textContent = m >= 100 && m <= 500 ? 'Universe A' : m > 500 && m <= 5000 ? 'Universe B' : `₹${fmtInt(m)} Cr`;
      utag.className = 'tag tag-accent';
    } else {
      utag.hidden = true;
    }
    $('#drawerAddBtn').textContent = firm ? 'In Screener ✓' : '+ Add to Screener';
    $('#drawerBackdrop').hidden = false;
    $('#researchDrawer').hidden = false;
    $('#drawerBody').innerHTML = '<div class="skeleton-block"></div><div class="skeleton-block"></div>';

    if (sym.startsWith('DEMO_')) {
      renderDrawerBody(sym, null, null, firm);
      return;
    }

    try {
      const [detail, hist] = await Promise.all([
        api(`/api/stock/${encodeURIComponent(sym)}?benchmark=Nifty%20500`),
        api(`/api/stock/${encodeURIComponent(sym)}/history?months=${state.drawerHistoryMonths}`),
      ]);
      if (detail.found) {
        state.liveCache[sym] = detail;
        saveState();
        refreshAllUniverses();
      }
      if (detail.quote?.series) $('#drawerSeriesTag').textContent = detail.quote.series;
      renderDrawerBody(sym, detail, hist, firm);
    } catch (err) {
      $('#drawerBody').innerHTML = `<div class="drawer-section bad-text">Failed to load live NSE data for <strong>${esc(sym)}</strong>: ${esc(err.message)}</div>`;
    }
  }

  function closeResearchDrawer() {
    $('#drawerBackdrop').hidden = true;
    $('#researchDrawer').hidden = true;
    state.activeDrawerSymbol = null;
  }

  function buildPriceChartSvg(rows, sma50, sma200) {
    if (!rows || rows.length < 2) return '<p class="muted-sm">Insufficient historical bars.</p>';
    const W = 680, H = 220, P = { l: 54, r: 12, t: 12, b: 22 };
    const closes = rows.map((r) => Number(r.close));
    const vols = rows.map((r) => Number(r.volume) || 0);
    const allPrices = [...closes];
    if (sma50) allPrices.push(sma50);
    if (sma200) allPrices.push(sma200);
    const minP = Math.min(...allPrices) * 0.98;
    const maxP = Math.max(...allPrices) * 1.02;
    const span = Math.max(0.01, maxP - minP);
    const maxV = Math.max(1, ...vols);

    const xOf = (i) => P.l + (i / (rows.length - 1)) * (W - P.l - P.r);
    const yOf = (v) => P.t + ((maxP - v) / span) * (H - P.t - P.b - 36);
    const volBase = H - P.b;
    const barW = Math.max(1.5, ((W - P.l - P.r) / rows.length) * 0.65);

    const lineD = closes.map((c, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(c).toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${xOf(closes.length - 1).toFixed(1)},${(H - P.b - 36).toFixed(1)} L${P.l},${(H - P.b - 36).toFixed(1)} Z`;

    const volBars = vols.map((v, i) => {
      const vh = (v / maxV) * 30;
      const isUp = i === 0 || closes[i] >= closes[i - 1];
      return `<rect x="${(xOf(i) - barW / 2).toFixed(1)}" y="${(volBase - vh).toFixed(1)}" width="${barW.toFixed(1)}" height="${vh.toFixed(1)}" fill="${isUp ? 'var(--good)' : 'var(--bad)'}" opacity="0.35"/>`;
    }).join('');

    const smaLine = (val, color, label) => {
      if (!val) return '';
      const y = yOf(val).toFixed(1);
      return `<line x1="${P.l}" y1="${y}" x2="${W - P.r}" y2="${y}" stroke="${color}" stroke-dasharray="4,3" stroke-width="1.2"/><text x="${W - P.r - 2}" y="${Number(y) - 3}" text-anchor="end" font-size="9.5" fill="${color}" font-family="var(--font-mono)">${label} ${fmtNum(val, 1)}</text>`;
    };

    const grid = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const v = minP + span * t;
      const y = yOf(v).toFixed(1);
      return `<line x1="${P.l}" y1="${y}" x2="${W - P.r}" y2="${y}" stroke="var(--border)" stroke-width="0.8"/><text x="${P.l - 6}" y="${Number(y) + 3.5}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">₹${v >= 1000 ? v.toFixed(0) : v.toFixed(1)}</text>`;
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;" role="img" aria-label="Daily closing price and volume chart">
      ${grid}
      ${volBars}
      <path d="${areaD}" fill="var(--accent)" opacity="0.09"/>
      <path d="${lineD}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
      ${smaLine(sma50, '#d97706', '50D')}
      ${smaLine(sma200, '#be123c', '200D')}
      <text x="${P.l}" y="${H - 5}" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${esc(rows[0].date)}</text>
      <text x="${W - P.r}" y="${H - 5}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${esc(rows[rows.length - 1].date)}</text>
    </svg>`;
  }

  function renderDrawerBody(sym, detail, hist, firm) {
    const parts = [];
    if (detail && detail.found) {
      const q = detail.quote || {};
      const h52 = detail.hi52 || {};
      const tech = detail.technical || {};
      const vol = detail.volume || {};
      const volat = detail.volatility || {};
      const vs = detail.vsIndex;
      const perf = detail.performance || {};
      const actions = detail.corporateActions || [];
      const pos = typeof h52.position_in_range_pct === 'number' ? Math.max(0, Math.min(100, h52.position_in_range_pct)) : 50;

      // Quote + 52W Range Gauge
      parts.push(`<div class="drawer-section">
        <div class="quote-hero">
          <span class="quote-ltp mono">₹${fmtNum(detail.ltp)}</span>
          <span class="quote-chg mono ${pctClass(q.perChange)}">${q.change > 0 ? '+' : ''}${fmtNum(q.change)} (${fmtPct(q.perChange)})</span>
          <span class="tag ${tech.score >= 10 ? 'tag-good' : tech.score >= 5 ? 'tag-accent' : 'tag-warn'}">Tech ${tech.score}/15 · ${esc(tech.status)}</span>
        </div>
        <div class="metric-row space-top">
          <div class="mini-stat"><div class="ms-label">Open / Prev Close</div><div class="ms-val mono" style="font-size:13.5px;">₹${fmtNum(q.openPrice, 1)} / ₹${fmtNum(q.preClosePrice, 1)}</div></div>
          <div class="mini-stat"><div class="ms-label">Day Range</div><div class="ms-val mono" style="font-size:13.5px;">₹${fmtNum(q.lowPrice, 1)} – ₹${fmtNum(q.highPrice, 1)}</div></div>
          <div class="mini-stat"><div class="ms-label">Vol / Turnover</div><div class="ms-val mono" style="font-size:13.5px;">${fmtInt(q.volume)} · ₹${fmtNum(q.value, 1)}Cr</div></div>
        </div>
        <div class="range-gauge">
          <div class="range-gauge-track"><div class="range-gauge-pin" style="left:${pos}%"></div></div>
          <div class="range-gauge-labels mono">
            <span>52W Low ₹${fmtNum(h52['52w_low'], 1)} (${esc(h52['52w_low_date'] || '')})</span>
            <span>Pos: <strong>${pos.toFixed(0)}%</strong></span>
            <span>52W High ₹${fmtNum(h52['52w_high'], 1)} (${esc(h52['52w_high_date'] || '')})</span>
          </div>
        </div>
      </div>`);

      // Interactive History Chart
      parts.push(`<div class="drawer-section">
        <h3>Price History &amp; Moving Averages
          <span class="segmented" id="drawerHorizonCtrl">
            ${[1, 3, 6, 12, 24].map((m) => `<button data-m="${m}" class="${state.drawerHistoryMonths === m ? 'active' : ''}">${m === 12 ? '1Y' : m === 24 ? '2Y' : m + 'M'}</button>`).join('')}
          </span>
        </h3>
        ${buildPriceChartSvg(hist?.data || [], detail.sma50, detail.sma200)}
        <div class="metric-row space-top">
          <div class="mini-stat"><div class="ms-label">20D SMA</div><div class="ms-val mono" style="font-size:14px;">₹${fmtNum(detail.sma20)}</div></div>
          <div class="mini-stat"><div class="ms-label">50D SMA</div><div class="ms-val mono" style="font-size:14px;">₹${fmtNum(detail.sma50)}</div></div>
          <div class="mini-stat"><div class="ms-label">200D SMA</div><div class="ms-val mono" style="font-size:14px;">₹${fmtNum(detail.sma200)}</div></div>
        </div>
      </div>`);

      // Returns & Relative Strength
      parts.push(`<div class="drawer-section">
        <h3>Multi-Period Performance &amp; Volatility</h3>
        <div class="returns-grid">
          ${['1W', '1M', '3M', '6M', '1Y'].map((k) => {
            const rv = perf[k]?.return_pct;
            return `<div class="ret-box"><div class="rb-lbl">${k}</div><div class="rb-val mono ${pctClass(rv)}">${fmtPct(rv)}</div></div>`;
          }).join('')}
        </div>
        <div class="metric-row space-top">
          <div class="mini-stat"><div class="ms-label">vs Nifty 500 (6M)</div><div class="ms-val mono ${pctClass(vs?.outperformance_pct_points)}" style="font-size:14px;">${vs ? fmtPct(vs.outperformance_pct_points).replace('%', ' pp') : '—'}</div><div class="ms-sub mono">Beta ${vs?.beta ?? '—'} · r=${vs?.correlation ?? '—'}</div></div>
          <div class="mini-stat"><div class="ms-label">Volume vs 20D Avg</div><div class="ms-val mono ${pctClass(vol.last_vs_avg_pct)}" style="font-size:14px;">${vol.last_vs_avg_pct != null ? fmtPct(vol.last_vs_avg_pct) : '—'}</div><div class="ms-sub">${vol.volume_spike_days ?? 0} spike days (&gt;2×)</div></div>
          <div class="mini-stat"><div class="ms-label">60D Ann. Volatility</div><div class="ms-val mono" style="font-size:14px;">${volat.annualized_volatility_pct != null ? volat.annualized_volatility_pct.toFixed(1) + '%' : '—'}</div><div class="ms-sub">${esc(volat.interpretation || '—')}</div></div>
        </div>
      </div>`);

      // Corporate Actions
      parts.push(`<div class="drawer-section">
        <h3>Corporate Actions (Last 2 Years) ${detail.hasSplitOrBonus ? '<span class="tag tag-warn">Split/Bonus Detected</span>' : ''}</h3>
        ${actions.length
          ? `<div class="ca-list">${actions.map((a) => `<div class="ca-row"><span class="mono">${esc(a.exDate)}</span><span class="tag">${esc(a.actionType)}</span><span style="flex:1;text-align:right;">${esc(a.purpose)}</span></div>`).join('')}</div>`
          : '<p class="muted-sm">No corporate actions returned by NSE MCP in the last 2 years.</p>'}
      </div>`);
    } else if (sym.startsWith('DEMO_')) {
      parts.push(`<div class="drawer-section"><span class="tag tag-warn">Fictional v3.0 Demo Record</span><p class="muted-sm space-top">Not a real listed NSE ticker. Use the Live NSE Discovery tab or search real symbols like <code>KPITTECH</code>, <code>CDSL</code>, or <code>KAYNES</code> to inspect live market feeds.</p></div>`);
    }

    // Editable Fundamental & Forensic Scorecard
    const f = firm || { symbol: sym };
    const sc = firm ? computeScore(firm) : null;
    parts.push(`<div class="drawer-section">
      <h3>Fundamentals &amp; Forensic Scorecard ${sc ? `<span class="tag tag-accent mono">Score: ${sc.score}/100</span>` : ''}</h3>
      ${sc && sc.flags.length ? `<div class="override-box" style="margin-bottom:10px;"><strong>HOLD / INVESTIGATE:</strong> ${esc(sc.flags.join(' · '))}</div>` : ''}
      <form id="drawerFundForm" class="form-grid">
        <label>Market Cap (₹ Cr)<input class="input mono" name="market_cap_cr" type="number" step="0.1" value="${esc(f.market_cap_cr ?? '')}"></label>
        <label>Sales 3Y CAGR %<input class="input mono" name="sales_growth_3y" type="number" step="0.1" value="${esc(f.sales_growth_3y ?? '')}"></label>
        <label>Profit 3Y CAGR %<input class="input mono" name="profit_growth_3y" type="number" step="0.1" value="${esc(f.profit_growth_3y ?? '')}"></label>
        <label>ROCE %<input class="input mono" name="roce" type="number" step="0.1" value="${esc(f.roce ?? '')}"></label>
        <label>Debt / Equity<input class="input mono" name="debt_equity" type="number" step="0.01" value="${esc(f.debt_equity ?? '')}"></label>
        <label>Promoter %<input class="input mono" name="promoter_pct" type="number" step="0.1" value="${esc(f.promoter_pct ?? '')}"></label>
        <label>Pledge %<input class="input mono" name="pledge_pct" type="number" step="0.1" value="${esc(f.pledge_pct ?? '')}"></label>
        <label>CFO / PAT<input class="input mono" name="cfo_pat" type="number" step="0.01" value="${esc(f.cfo_pat ?? '')}"></label>
        <label>Dilution %<input class="input mono" name="dilution_pct" type="number" step="0.1" value="${esc(f.dilution_pct ?? '')}"></label>
        <label>Auditor Flag<select class="select" name="auditor_flag">
          <option value="" ${!f.auditor_flag ? 'selected' : ''}>Unknown</option>
          <option value="no" ${/^no|clean|false$/i.test(f.auditor_flag || '') ? 'selected' : ''}>Clean (No)</option>
          <option value="yes" ${/yes|true|qualified|adverse/i.test(f.auditor_flag || '') ? 'selected' : ''}>Flagged (Yes)</option>
        </select></label>
        <label>Related-Party Flag<select class="select" name="related_party_flag">
          <option value="" ${!f.related_party_flag ? 'selected' : ''}>Unknown</option>
          <option value="no" ${/^no|low|false$/i.test(f.related_party_flag || '') ? 'selected' : ''}>Clean (No)</option>
          <option value="high" ${/yes|true|high/i.test(f.related_party_flag || '') ? 'selected' : ''}>Flagged (High)</option>
        </select></label>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-sm">Save &amp; Rescore</button>
        </div>
      </form>
    </div>`);

    $('#drawerBody').innerHTML = parts.join('');

    // Wire horizon toggle inside drawer
    const hCtrl = $('#drawerHorizonCtrl');
    if (hCtrl) {
      $$('button', hCtrl).forEach((btn) => {
        btn.onclick = async () => {
          state.drawerHistoryMonths = Number(btn.dataset.m);
          openResearchDrawer(sym);
        };
      });
    }

    // Wire save form inside drawer
    $('#drawerFundForm').onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const updated = Object.fromEntries(fd.entries());
      upsertFirm({ symbol: sym, name: firm?.name || sym, ...updated });
      toast(`Saved fundamentals for ${sym} and rescored.`, 'success');
      openResearchDrawer(sym);
    };
  }

  function upsertFirm(record) {
    const sym = String(record.symbol || '').trim().toUpperCase();
    if (!sym) return;
    const idx = state.firms.findIndex((f) => (f.symbol || '').toUpperCase() === sym);
    if (idx >= 0) state.firms[idx] = { ...state.firms[idx], ...record, symbol: sym };
    else state.firms.push({ ...record, symbol: sym });
    saveState();
    refreshAllUniverses();
  }

  function quickAddSymbol(symbol) {
    const sym = String(symbol || '').trim().toUpperCase();
    if (!sym) return;
    const existing = state.firms.find((f) => (f.symbol || '').toUpperCase() === sym);
    if (existing) {
      toast(`${sym} is already in your screener.`, 'info');
      return;
    }
    const mcap = prompt(`Enter estimated Market Cap (₹ Cr) for ${sym} to place in Universe A (100–500) or B (500–5000):`, '1200');
    if (mcap === null) return;
    upsertFirm({ symbol: sym, name: sym, market_cap_cr: num(mcap) ?? 1200 });
    toast(`Added ${sym} to screener. Open its drawer to enrich live & add fundamentals.`, 'success');
  }

  // --- MCP Health & Interactive Tool Console ---
  async function loadMcpHub() {
    try {
      const [health, tools] = await Promise.all([api('/api/health'), api('/api/mcp/tools')]);
      state.mcpTools = tools;
      $('#mcpToolTotalTag').textContent = `${health.toolCounts?.total || 0} Official Tools Live`;
      const bc = health.bhavcopyCache || {};
      $('#mcpHealthStrip').innerHTML = `
        <span><strong>Endpoints:</strong> <code>cmmkt/mcp</code> (${health.toolCounts?.cmmkt || 0}) · <code>bhavcopy/cm/mcp</code> (${health.toolCounts?.bhavcopy || 0})</span>
        <span><strong>History:</strong> ${esc(bc.cache_from || '—')} → ${esc(bc.cache_to || '—')} (${fmtInt(bc.total_symbols)} symbols)</span>
        <span><strong>Live DB:</strong> ${fmtInt(bc.total_records)} OHLCV rows · ${bc.hit_rate_pct ?? '—'}% cache hit</span>
      `;
      populateToolSelect();
    } catch (err) {
      $('#mcpHealthStrip').innerHTML = `<span class="bad-text">MCP health check failed: ${esc(err.message)}</span>`;
    }
  }

  function populateToolSelect() {
    const srv = $('#mcpServerSelect').value;
    const list = state.mcpTools[srv] || [];
    const sel = $('#mcpToolSelect');
    sel.innerHTML = list.map((t) => `<option value="${esc(t.name)}">${esc(t.name)}</option>`).join('');
    updateToolMeta();
  }

  function updateToolMeta() {
    const srv = $('#mcpServerSelect').value;
    const name = $('#mcpToolSelect').value;
    const tool = (state.mcpTools[srv] || []).find((t) => t.name === name);
    $('#mcpToolDesc').textContent = tool?.description ? tool.description.slice(0, 220) : '';
    const sample = {};
    const props = tool?.inputSchema?.properties || {};
    const req = tool?.inputSchema?.required || [];
    req.forEach((k) => {
      if (k === 'symbol') sample[k] = 'RELIANCE';
      else if (k === 'symbols') sample[k] = ['KPITTECH', 'CDSL'];
      else if (k === 'indexName') sample[k] = 'NIFTY 50';
      else if (k === 'limit' || k === 'n') sample[k] = 5;
      else if (k === 'date') sample[k] = state.latestTradingDate || '2026-12-24';
      else if (k === 'days') sample[k] = 50;
      else if (k === 'months') sample[k] = 3;
      else if (k === 'query') sample[k] = 'KAYNES';
      else if (k === 'sortBy') sample[k] = 'value';
      else if (k === 'direction') sample[k] = 'gainers';
      else sample[k] = props[k]?.type === 'integer' ? 1 : '';
    });
    $('#mcpArgsInput').value = JSON.stringify(sample, null, 2);
  }

  // --- Exports & Templates ---
  function downloadBlob(content, filename, mime = 'text/csv') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function exportTopCsv(w) {
    const rows = filterAndSortUniverse(w).slice(0, 20);
    if (!rows.length) { toast(`No Universe ${w} rows to export.`, 'error'); return; }
    const cols = ['symbol', 'name', 'market_cap_cr', 'live_ltp', 'chg_1d_pct', 'sales_growth_3y', 'profit_growth_3y', 'roce', 'debt_equity', 'promoter_pct', 'score', 'tech_status', 'pos_52w_pct', 'flags'];
    const lines = [cols.join(',')];
    rows.forEach((r) => {
      const vals = [
        r.symbol, r.name || '', r.market_cap_cr, r.live?.ltp ?? '', r.live?.quote?.perChange ?? '',
        r.sales_growth_3y ?? '', r.profit_growth_3y ?? '', r.roce ?? '', r.debt_equity ?? '', r.promoter_pct ?? '',
        r.score, r.technical?.status || '', r.live?.hi52?.position_in_range_pct ?? '', r.flags.join('; '),
      ];
      lines.push(vals.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','));
    });
    downloadBlob(lines.join('\n'), `universe_${w}_top20_v4_live.csv`);
    toast(`Exported Universe ${w} Top 20 CSV.`, 'success');
  }

  // --- Event Wiring ---
  function bindEvents() {
    // Tabs
    $$('.tab-btn').forEach((btn) => {
      btn.onclick = () => {
        $$('.tab-btn').forEach((b) => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
        $$('.panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        $(`#tab-${btn.dataset.tab}`).classList.add('active');
        if (btn.dataset.tab === 'discovery' && !state.discoveryRows.length) {
          loadDiscovery('active');
          runCompare();
        }
        if (btn.dataset.tab === 'data' && !state.mcpTools.cmmkt.length) {
          loadMcpHub();
        }
      };
    });

    // Theme & Refresh
    $('#themeToggleBtn').onclick = () => {
      applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
      saveState();
    };
    $('#refreshAllBtn').onclick = () => {
      loadMarketPulse();
      loadSectorRotation(state.rotationPeriod);
      toast('Refreshing live NSE MCP market data…');
    };

    // Sector rotation period toggle
    $$('#rotationPeriodCtrl button').forEach((btn) => {
      btn.onclick = () => {
        $$('#rotationPeriodCtrl button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        loadSectorRotation(btn.dataset.period);
      };
    });

    // Universe buttons & filters
    $$('[data-enrich-univ]').forEach((b) => { b.onclick = () => enrichUniverse(b.dataset.enrichUniv); });
    $$('[data-export-univ]').forEach((b) => { b.onclick = () => exportTopCsv(b.dataset.exportUniv); });
    ['A', 'B'].forEach((w) => {
      $(`[data-filter-search="${w}"]`).oninput = (e) => { state.filters[w].search = e.target.value; renderUniverseTable(w); };
      $(`[data-filter-tech="${w}"]`).onchange = (e) => { state.filters[w].tech = e.target.value; renderUniverseTable(w); };
      $(`[data-filter-clean="${w}"]`).onchange = (e) => { state.filters[w].cleanOnly = e.target.checked; renderUniverseTable(w); };
      $(`[data-filter-score="${w}"]`).oninput = (e) => {
        state.filters[w].minScore = Number(e.target.value);
        $(`#minScoreVal${w}`).textContent = e.target.value;
        renderUniverseTable(w);
      };
    });

    // Discovery controls
    $$('#discoveryModeCtrl button').forEach((btn) => {
      btn.onclick = () => {
        $$('#discoveryModeCtrl button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        loadDiscovery(btn.dataset.mode);
      };
    });
    $('#discoveryFilterInput').oninput = renderDiscoveryTable;
    $('#runCompareBtn').onclick = runCompare;

    // Global Search
    let searchTimer = null;
    const sInput = $('#globalSearchInput');
    const sDrop = $('#globalSearchResults');
    sInput.oninput = () => {
      clearTimeout(searchTimer);
      const q = sInput.value.trim();
      if (q.length < 2) { sDrop.hidden = true; return; }
      searchTimer = setTimeout(async () => {
        try {
          const res = await api(`/api/search?q=${encodeURIComponent(q)}`);
          const items = (res.results || []).slice(0, 8);
          if (!items.length) {
            sDrop.innerHTML = '<div class="search-item muted-sm">No matching NSE symbols found</div>';
          } else {
            sDrop.innerHTML = items.map((it) => `
              <div class="search-item" data-pick="${esc(it.symbol)}">
                <strong class="mono">${esc(it.symbol)}</strong>
                <span class="mono">₹${fmtNum(it.last_close)} <span class="${pctClass(it.pct_change)}">${fmtPct(it.pct_change)}</span></span>
              </div>`).join('');
            $$('[data-pick]', sDrop).forEach((el) => {
              el.onclick = () => {
                sDrop.hidden = true;
                sInput.value = '';
                openResearchDrawer(el.dataset.pick);
              };
            });
          }
          sDrop.hidden = false;
        } catch (_) {}
      }, 240);
    };
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.header-search')) sDrop.hidden = true;
    });

    // Data Centre actions
    const loadBasket = async () => {
      state.firms = LIVE_WATCHLIST_SEEDS.map((x) => ({ ...x }));
      saveState();
      refreshAllUniverses();
      $('#importStatusLine').textContent = `Loaded ${state.firms.length} real NSE symbols (fundamentals left blank for integrity). Fetching live MCP metrics…`;
      toast('Loaded Live NSE Watchlist — enriching prices & technicals…', 'success');
      await Promise.all([enrichUniverse('A'), enrichUniverse('B')]);
      const enriched = state.firms.filter((f) => state.liveCache[(f.symbol || '').toUpperCase()]?.found).length;
      $('#importStatusLine').textContent = `Loaded ${state.firms.length} real NSE symbols (fundamentals left blank for integrity). Live-enriched ${enriched}/${state.firms.length} via NSE MCP.`;
    };
    $('#loadRealBasketBtn').onclick = loadBasket;
    $('#quickLoadBasketBtn').onclick = () => {
      loadBasket();
      $('[data-tab="universe-b"]').click();
    };
    $('#loadFictionalDemoBtn').onclick = () => {
      state.firms = FICTIONAL_DEMO.map((x) => ({ ...x }));
      saveState();
      refreshAllUniverses();
      $('#importStatusLine').textContent = 'Loaded 4 fictional v3.0 demo rows (not real listed companies).';
      toast('Fictional v3.0 demo data loaded.', 'info');
    };
    $('#clearAllDataBtn').onclick = () => {
      state.firms = [];
      state.prices = [];
      state.liveCache = {};
      saveState();
      refreshAllUniverses();
      $('#importStatusLine').textContent = 'All saved records cleared.';
      toast('Cleared saved watchlist and cache.');
    };
    $('#downloadTemplateBtn').onclick = () => {
      const csv = [
        'symbol,name,market_cap_cr,sales_growth_3y,profit_growth_3y,roce,debt_equity,promoter_pct,pledge_pct,cfo_pat,sales_growth,pat_growth,shareholder_change_pct,fii_change_pct,dii_change_pct,dilution_pct,auditor_flag,related_party_flag',
        'KPITTECH,KPIT Technologies Ltd,4200,25,35,28,0.1,39,0,1.0,20,25,5,0.5,0.5,0,no,no',
      ].join('\n');
      downloadBlob(csv, 'multibagger_v4_fundamentals_template.csv');
    };

    const handleFundFile = async (file) => {
      if (!file) return;
      const rows = parseCsv(await file.text());
      state.firms = rows.filter((r) => r.symbol);
      saveState();
      refreshAllUniverses();
      $('#importStatusLine').textContent = `Imported ${state.firms.length} rows from ${file.name}. Click "Live Enrich via NSE MCP" in Universe A or B.`;
      toast(`Imported ${state.firms.length} fundamentals rows.`, 'success');
    };
    $('#fundamentalsFileInput').onchange = (e) => handleFundFile(e.target.files[0]);
    const dz = $('#fundDropzone');
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('dragover'); };
    dz.ondragleave = () => dz.classList.remove('dragover');
    dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('dragover'); handleFundFile(e.dataTransfer.files[0]); };

    $('#pricesFileInput').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      state.prices = parseCsv(await file.text());
      refreshAllUniverses();
      $('#importStatusLine').textContent = `Imported ${state.prices.length} offline price rows from ${file.name}.`;
      toast(`Imported ${state.prices.length} offline price rows.`, 'success');
    };

    $('#manualAddForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const rec = Object.fromEntries(fd.entries());
      rec.symbol = String(rec.symbol).trim().toUpperCase();
      rec.name = rec.symbol;
      upsertFirm(rec);
      e.target.reset();
      toast(`Added ${rec.symbol}. Fetching live NSE MCP metrics…`, 'success');
      try {
        const detail = await api(`/api/stock/${encodeURIComponent(rec.symbol)}`);
        if (detail.found) {
          state.liveCache[rec.symbol] = detail;
          saveState();
          refreshAllUniverses();
        }
      } catch (_) {}
    };

    $('#exportJsonBtn').onclick = () => {
      downloadBlob(JSON.stringify({ exportedAt: new Date().toISOString(), weights: state.weights, firms: state.firms, liveCache: state.liveCache }, null, 2), 'multibagger_v4_research_pack.json', 'application/json');
    };
    $('#clearMcpCacheBtn').onclick = async () => {
      const res = await api('/api/cache/clear', { method: 'POST' });
      toast(`Cleared ${res.cleared} cached MCP server entries.`, 'success');
    };

    // MCP Console
    $('#mcpServerSelect').onchange = populateToolSelect;
    $('#mcpToolSelect').onchange = updateToolMeta;
    $('#mcpRunToolBtn').onclick = async () => {
      const server = $('#mcpServerSelect').value;
      const tool = $('#mcpToolSelect').value;
      let args = {};
      try { args = JSON.parse($('#mcpArgsInput').value || '{}'); }
      catch (_) { toast('Invalid JSON arguments.', 'error'); return; }
      $('#mcpToolOutput').textContent = 'Calling official NSE MCP endpoint…';
      const t0 = performance.now();
      try {
        const res = await api('/api/mcp/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ server, tool, arguments: args }),
        });
        const ms = Math.round(performance.now() - t0);
        $('#mcpLatencyLabel').textContent = `${ms} ms`;
        $('#mcpToolOutput').textContent = JSON.stringify(res.result, null, 2);
      } catch (err) {
        $('#mcpLatencyLabel').textContent = 'Error';
        $('#mcpToolOutput').textContent = `ERROR: ${err.message}`;
      }
    };

    // Scoring Sandbox Sliders
    const syncWeights = () => {
      const w = state.weights;
      $('#wGrowthVal').textContent = `${w.growth}%`;
      $('#wOwnVal').textContent = `${w.own}%`;
      $('#wTechVal').textContent = `${w.tech}%`;
      $('#wForensicVal').textContent = `${w.forensic}%`;
      $('#wTotalVal').textContent = `${w.growth + w.own + w.tech + w.forensic}%`;
      saveState();
      refreshAllUniverses();
    };
    [['wGrowth', 'growth'], ['wOwn', 'own'], ['wTech', 'tech'], ['wForensic', 'forensic']].forEach(([id, key]) => {
      $(`#${id}`).oninput = (e) => { state.weights[key] = Number(e.target.value); syncWeights(); };
    });
    $('#resetWeightsBtn').onclick = () => {
      state.weights = { growth: 40, own: 20, tech: 15, forensic: 25 };
      $('#wGrowth').value = 40; $('#wOwn').value = 20; $('#wTech').value = 15; $('#wForensic').value = 25;
      syncWeights();
      toast('Reset to canonical v4.0 weights.');
    };

    // Drawer controls
    $('#drawerCloseBtn').onclick = closeResearchDrawer;
    $('#drawerBackdrop').onclick = closeResearchDrawer;
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.activeDrawerSymbol) closeResearchDrawer(); });
    $('#drawerAddBtn').onclick = () => {
      if (state.activeDrawerSymbol) quickAddSymbol(state.activeDrawerSymbol);
    };
    $('#drawerCopyPromptBtn').onclick = () => {
      const sym = state.activeDrawerSymbol;
      const d = state.liveCache[sym];
      const f = state.firms.find((x) => (x.symbol || '').toUpperCase() === sym);
      const promptTxt = [
        `Conduct a deep forensic & multibagger research check on NSE:${sym}.`,
        d ? `Live NSE MCP snapshot (${d.latestTradingDate}): LTP ₹${d.ltp}, 50D SMA ₹${d.sma50}, 200D SMA ₹${d.sma200}, 52W Pos ${d.hi52?.position_in_range_pct}%, 6M vs Nifty 500: ${d.vsIndex?.outperformance_pct_points} pp, Tech Score: ${d.technical?.score}/15 (${d.technical?.status}).` : '',
        f ? `Supplied fundamentals: Mcap ₹${f.market_cap_cr}Cr, Sales 3Y ${f.sales_growth_3y}%, PAT 3Y ${f.profit_growth_3y}%, ROCE ${f.roce}%, D/E ${f.debt_equity}, Promoter ${f.promoter_pct}%, CFO/PAT ${f.cfo_pat}, Pledge ${f.pledge_pct}%.` : '',
        'Verify: (1) Latest quarterly results & order book/guidance, (2) Auditor qualifications & related-party transactions, (3) Working capital & cash conversion trend, (4) Key downside catalysts and valuation comfort.',
      ].filter(Boolean).join('\n');
      navigator.clipboard?.writeText(promptTxt).then(() => toast('Copied AI research prompt to clipboard.', 'success'));
    };
  }

  // --- Bootstrap ---
  function init() {
    loadState();
    $('#wGrowth').value = state.weights.growth;
    $('#wOwn').value = state.weights.own;
    $('#wTech').value = state.weights.tech;
    $('#wForensic').value = state.weights.forensic;
    $('#wGrowthVal').textContent = `${state.weights.growth}%`;
    $('#wOwnVal').textContent = `${state.weights.own}%`;
    $('#wTechVal').textContent = `${state.weights.tech}%`;
    $('#wForensicVal').textContent = `${state.weights.forensic}%`;
    $('#wTotalVal').textContent = `${state.weights.growth + state.weights.own + state.weights.tech + state.weights.forensic}%`;

    bindEvents();
    refreshAllUniverses();
    loadMarketPulse();
    loadSectorRotation('1M');
    loadMcpHub();
  }

  init();
})();

// lib/nseDaily.js — day-to-day NSE index figures for /indices.
//
// The monthly NSE Index Dashboard PDF (lib/indicesData.js) gives Total
// Return Index (TRI) returns, risk stats and ratios as of each month end.
// This module adds the daily layer from NSE's official MCP server
// (lib/nseMcp.js), which reads NSE's own daily indices file:
//
//   - get_index_snapshot   -> one call: end-of-day close, % change, P/E,
//                             P/B, dividend yield for ~170 NSE indices
//   - get_index_performance -> one call per index: close-to-close returns
//                             over 1W/1M/3M/6M/1Y. PRICE basis (dividends
//                             excluded) — NOT comparable to the PDF's TRI
//                             returns, so they're kept in a separate field.
//
// The sync runs from a daily Vercel cron (app/api/cron/nse-daily) and
// writes R2 `nse-daily/latest.json` (+ a dated copy). Page renders only
// read that file. If it's missing, getNseDaily() falls back to a single
// live snapshot call so the page still gets daily close and ratios.
//
// NSE describes the MCP data as for informational and educational use.

import { callNseMcpTool } from './nseMcp.js';
import { r2Get, r2Put } from './r2.js';
import { hasHistoryDb, upsertDailyRows } from './nseHistoryStore.js';
import { normIndexName } from './nseNames.js';

const LATEST_KEY = 'nse-daily/latest.json';
const READ_TTL_MS = 60 * 60 * 1000; // 1h, same as indicesData.js
const PERF_CONCURRENCY = 2;
const PERF_TIME_BUDGET_MS = 230 * 1000; // stay well inside the route's 300s

let _readCache = { value: null, ts: 0 };

// ── name matching ───────────────────────────────────────────────────────────
// The PDF and NSE's daily file don't always spell names the same way
// ("Nifty Healthcare Index" vs "NIFTY HEALTHCARE"). Compare on a normalised
// key: lower case, the word "index" dropped, punctuation and spaces removed.
export { normIndexName } from './nseNames.js';

// ── defensive response parsing ─────────────────────────────────────────────
// The MCP returns JSON text; field names below cover the spellings seen in
// get_index_valuation's output plus common alternatives. Anything we can't
// read stays null rather than being guessed.
const num = (v) => {
  if (v === null || v === undefined || v === '' || v === '-') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

function pick(obj, keys) {
  if (!obj || typeof obj !== 'object') return null;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return null;
}

const NAME_KEYS = ['indexName', 'index', 'index_name', 'name', 'Index Name', 'IndexName'];

function findRowArray(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  for (const k of ['indices', 'data', 'rows', 'results', 'items', 'snapshot']) {
    if (Array.isArray(data[k])) return data[k];
  }
  // Last resort: first array of objects that carry an index name.
  for (const v of Object.values(data)) {
    if (Array.isArray(v) && v.length && typeof v[0] === 'object' && pick(v[0], NAME_KEYS)) return v;
  }
  return [];
}

function parseSnapshot(data) {
  const date = pick(data, ['date', 'trade_date', 'as_of', 'asOf']);
  const rows = findRowArray(data).map((r) => {
    const name = pick(r, NAME_KEYS);
    if (!name) return null;
    return {
      name: String(name),
      date: pick(r, ['date']) ? String(pick(r, ['date'])).slice(0, 10) : null,
      open: num(pick(r, ['open'])),
      high: num(pick(r, ['high'])),
      low: num(pick(r, ['low'])),
      close: num(pick(r, ['close', 'closing_value', 'closingValue', 'Closing Index Value', 'last'])),
      chg: num(pick(r, ['pointsChange', 'change', 'points_change', 'change_points', 'Points Change'])),
      chgPct: num(pick(r, ['pctChange', 'pct_change', 'percent_change', 'change_pct', 'pChange', 'changePct', 'Change(%)'])),
      pe: num(pick(r, ['pe', 'P/E', 'pe_ratio'])),
      pb: num(pick(r, ['pb', 'P/B', 'pb_ratio'])),
      dy: num(pick(r, ['divYield', 'div_yield', 'dividend_yield', 'div_yield_pct', 'dy', 'Div Yield'])),
    };
  }).filter(Boolean);
  return { date: date ? String(date).slice(0, 10) : null, rows };
}

// get_index_performance: returns per period, each close-to-close with a
// base date. Accept either { returns: { '1M': {...} } } or a list.
const PERIOD_KEYS = { r1w: ['1W', '1w', 'week_1', '1_week'], r1m: ['1M', '1m', 'month_1', '1_month'], r3m: ['3M', '3m', 'month_3', '3_months'], r6m: ['6M', '6m', 'month_6', '6_months'], r1y: ['1Y', '1y', 'year_1', '1_year'] };

function periodValue(entry) {
  if (entry === null || entry === undefined) return null;
  if (typeof entry !== 'object') return num(entry);
  return num(pick(entry, ['return_pct', 'pct', 'return', 'change_pct', 'pct_change', 'value']));
}

function parsePerformance(data) {
  if (!data || typeof data !== 'object') return null;
  let periods = pick(data, ['returns', 'periods', 'performance']) || data;
  if (Array.isArray(periods)) {
    const byKey = {};
    for (const p of periods) {
      const k = pick(p, ['period', 'label', 'name']);
      if (k) byKey[String(k)] = p;
    }
    periods = byKey;
  }
  const out = {};
  for (const [field, keys] of Object.entries(PERIOD_KEYS)) {
    out[field] = periodValue(pick(periods, keys));
  }
  const hl = pick(data, ['high_low_52w', 'week52', '52w']);
  out.high52 = num(pick(hl, ['high', 'high_52w']));
  out.low52 = num(pick(hl, ['low', 'low_52w']));
  out.date = pick(data, ['date', 'as_of', 'asOf']) ? String(pick(data, ['date', 'as_of', 'asOf'])).slice(0, 10) : null;
  return Object.values(out).some((v) => v !== null) ? out : null;
}

async function mapLimit(items, limit, fn, deadline) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length && Date.now() < deadline) {
      const i = next++;
      results[i] = await fn(items[i]).catch(() => null);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Pull today's NSE daily file via the MCP and save it to R2.
 * `wantedNames` = the NSE index names shown on /indices (from the monthly
 * dashboard), so per-index return calls are limited to what we display.
 * Returns a summary for the cron route's response/logs.
 */
export async function syncNseDaily({ wantedNames = [], withReturns = true, debug = false } = {}) {
  const started = Date.now();
  const rawSnapshot = await callNseMcpTool('get_index_snapshot', { date: 'today', filter: '' });
  const snap = parseSnapshot(rawSnapshot);
  if (!snap.rows.length) {
    throw new Error(`get_index_snapshot gave no readable rows: ${JSON.stringify(rawSnapshot).slice(0, 300)}`);
  }

  const byNorm = new Map(snap.rows.map((r) => [normIndexName(r.name), r]));
  const wanted = wantedNames.length ? wantedNames : snap.rows.map((r) => r.name);
  const matched = [];
  const unmatched = [];
  for (const name of wanted) {
    const row = byNorm.get(normIndexName(name));
    if (row) matched.push({ name, mcpName: row.name });
    else unmatched.push(name);
  }

  let perfByNorm = {};
  let perfDone = 0;
  let rawPerformanceSample = null;
  const perfErrors = [];
  if (withReturns && matched.length) {
    const deadline = started + PERF_TIME_BUDGET_MS;
    const perf = await mapLimit(matched, PERF_CONCURRENCY, async (m) => {
      let raw;
      try {
        raw = await callNseMcpTool('get_index_performance', { date: 'today', indexName: m.mcpName });
      } catch (err) {
        perfErrors.push(`${m.mcpName}: ${err.message}`.slice(0, 200));
        return null;
      }
      if (debug && !rawPerformanceSample) rawPerformanceSample = raw;
      return parsePerformance(raw);
    }, deadline);
    matched.forEach((m, i) => {
      if (perf[i]) {
        perfByNorm[normIndexName(m.mcpName)] = perf[i];
        perfDone++;
      }
    });
  }

  const indices = {};
  for (const r of snap.rows) {
    const key = normIndexName(r.name);
    const p = perfByNorm[key];
    indices[key] = {
      name: r.name,
      close: r.close,
      chg: r.chg,
      chgPct: r.chgPct,
      pe: r.pe,
      pb: r.pb,
      dy: r.dy,
      priceReturns: p ? { r1w: p.r1w, r1m: p.r1m, r3m: p.r3m, r6m: p.r6m, r1y: p.r1y } : null,
      high52: p?.high52 ?? null,
      low52: p?.low52 ?? null,
    };
  }

  const payload = {
    asOf: snap.date,
    syncedAt: new Date().toISOString(),
    source: 'NSE daily indices file via NSE MCP (mcp.nseindia.in)',
    returnsBasis: 'price',
    count: snap.rows.length,
    indices,
  };

  // Append today's rows to the NSE daily history table (lib/nseHistoryStore.js).
  let historyRowsWritten = null;
  let historyError = null;
  if (hasHistoryDb()) {
    try {
      historyRowsWritten = await upsertDailyRows(snap.rows.map((r) => ({ ...r, date: r.date || snap.date })));
    } catch (err) {
      historyError = err.message;
      console.warn('[nseDaily] history append failed:', err.message);
    }
  }

  let saveError = null;
  try {
    await r2Put(LATEST_KEY, JSON.stringify(payload));
    if (snap.date) await r2Put(`nse-daily/${snap.date}.json`, JSON.stringify(payload)).catch(() => {});
  } catch (err) {
    saveError = err.message;
    if (!debug) throw err;
  }
  _readCache = { value: payload, ts: Date.now() };

  const summary = {
    asOf: snap.date,
    snapshotRows: snap.rows.length,
    wanted: wanted.length,
    matched: matched.length,
    unmatched,
    returnsFetched: perfDone,
    returnErrors: perfErrors.length,
    returnErrorSample: perfErrors.slice(0, 5),
    ms: Date.now() - started,
    ...(saveError ? { saveError } : {}),
    historyRowsWritten,
    ...(historyError ? { historyError } : {}),
  };
  if (debug) {
    // Raw text, cut short, so field names can be checked against the parser.
    summary.rawSnapshotSample = JSON.stringify(rawSnapshot).slice(0, 4000);
    summary.rawPerformanceSample = JSON.stringify(rawPerformanceSample).slice(0, 4000);
    summary.parsedFirstRows = snap.rows.slice(0, 3);
    summary.allSnapshotNames = snap.rows.map((r) => r.name);
  }
  return summary;
}

/**
 * Read the saved daily data (R2, 1h memory cache). If nothing is saved
 * yet, try one live snapshot so close and ratios still show.
 */
export async function getNseDaily() {
  if (_readCache.value && Date.now() - _readCache.ts < READ_TTL_MS) return _readCache.value;
  let value = null;
  try {
    value = await r2Get(LATEST_KEY);
  } catch (err) {
    console.warn('[nseDaily] R2 read failed:', err.message);
  }
  if (!value?.indices) {
    try {
      const snap = parseSnapshot(await callNseMcpTool('get_index_snapshot', { date: 'today', filter: '' }));
      if (snap.rows.length) {
        const indices = {};
        for (const r of snap.rows) indices[normIndexName(r.name)] = { ...r, priceReturns: null, high52: null, low52: null };
        value = { asOf: snap.date, syncedAt: new Date().toISOString(), returnsBasis: 'price', count: snap.rows.length, indices, live: true };
      }
    } catch (err) {
      console.warn('[nseDaily] live snapshot failed:', err.message);
    }
  }
  _readCache = { value, ts: Date.now() };
  return value;
}

/** Daily record for one index name, or null. */
export function findDaily(daily, name) {
  return daily?.indices?.[normIndexName(name)] || null;
}

/**
 * Diagnostic only: how far back get_index_history goes for one index.
 * Chains 12-month chunks via next_end_date, up to maxChunks.
 */
export async function probeIndexHistory(indexName, maxChunks = 25) {
  const chunks = [];
  let endDate = 'today';
  for (let i = 0; i < maxChunks; i++) {
    let raw;
    try {
      raw = await callNseMcpTool('get_index_history', { indexName, months: 12, endDate });
    } catch (err) {
      chunks.push({ endDate, error: err.message.slice(0, 300) });
      break;
    }
    const rows = findRowArray(raw);
    const dates = rows.map((r) => pick(r, ['date', 'trade_date'])).filter(Boolean).sort();
    const next = pick(raw, ['next_end_date', 'nextEndDate']);
    chunks.push({
      endDate,
      rows: rows.length,
      first: dates[0] || null,
      last: dates[dates.length - 1] || null,
      next_end_date: next || null,
      ...(i === 0 ? { sample: JSON.stringify(raw).slice(0, 1500) } : {}),
      ...(rows.length ? {} : { raw: JSON.stringify(raw).slice(0, 600) }),
    });
    if (!next || !rows.length || next === endDate) break;
    endDate = next;
  }
  const withRows = chunks.filter((c) => c.rows);
  return {
    indexName,
    earliest: withRows.length ? withRows[withRows.length - 1].first : null,
    latest: withRows.length ? withRows[0].last : null,
    totalRows: withRows.reduce((n, c) => n + c.rows, 0),
    chunks,
  };
}

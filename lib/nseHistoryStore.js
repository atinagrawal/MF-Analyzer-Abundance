/**
 * lib/nseHistoryStore.js — NSE index history in the same Turso database as
 * mf_nav_history (TURSO_NAV_HISTORY_URL / TURSO_NAV_HISTORY_TOKEN), so the
 * fund-vs-benchmark tools can join fund NAVs against NSE benchmarks.
 *
 * Two tables, kept apart on purpose because their bases differ:
 *
 *   nse_index_monthly_tri — month-end TOTAL RETURN figures from NSE's monthly
 *     Index Dashboard PDFs, Jan 2015 onward. tri_level is built by chaining
 *     each month's 1M TRI return (checked: 12 chained months match the PDF's
 *     own 1Y figure within 0.02 points). A gap in an index's months starts a
 *     new run (run_start); only compare levels with the same run_start.
 *
 *   nse_index_daily — daily PRICE figures (OHLC, P/E, P/B, dividend yield)
 *     from NSE's daily indices file via the NSE MCP, Oct 7 2024 onward.
 *     Dividends excluded: never splice these into the TRI series.
 *
 * index_key = normIndexName(name), so "NIFTY 50" and "Nifty 50" are one index.
 */

import { createClient } from '@tursodatabase/serverless/compat';
import { normIndexName } from './nseNames.js';

let _client = null;
function db() {
  if (!_client) {
    const url = process.env.TURSO_NAV_HISTORY_URL;
    const authToken = process.env.TURSO_NAV_HISTORY_TOKEN;
    if (!url || !authToken) throw new Error('TURSO_NAV_HISTORY_URL / TURSO_NAV_HISTORY_TOKEN required');
    _client = createClient({ url, authToken });
  }
  return _client;
}

export function hasHistoryDb() {
  return !!(process.env.TURSO_NAV_HISTORY_URL && process.env.TURSO_NAV_HISTORY_TOKEN);
}

let _ready = null;
export function ensureNseTables() {
  if (_ready) return _ready;
  _ready = (async () => {
    await db().execute(`
      CREATE TABLE IF NOT EXISTS nse_index_monthly_tri (
        index_key  TEXT NOT NULL,
        index_name TEXT NOT NULL,
        month_end  TEXT NOT NULL,
        r1m        REAL,
        tri_level  REAL,
        run_start  TEXT,
        pe         REAL,
        pb         REAL,
        dy         REAL,
        PRIMARY KEY (index_key, month_end)
      )`);
    await db().execute(`
      CREATE TABLE IF NOT EXISTS nse_index_daily (
        index_key  TEXT NOT NULL,
        index_name TEXT NOT NULL,
        trade_date TEXT NOT NULL,
        open       REAL,
        high       REAL,
        low        REAL,
        close      REAL NOT NULL,
        pe         REAL,
        pb         REAL,
        dy         REAL,
        PRIMARY KEY (index_key, trade_date)
      )`);
  })().catch((err) => {
    _ready = null;
    throw err;
  });
  return _ready;
}

const n = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

async function upsertChunks(sql, cols, rows, toVals) {
  const CHUNK = Math.floor(900 / cols);
  let count = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    const vals = [];
    const ph = slice
      .map((r) => {
        vals.push(...toVals(r));
        return `(${Array(cols).fill('?').join(',')})`;
      })
      .join(',');
    await db().execute(sql.replace('%VALUES%', ph), vals);
    count += slice.length;
  }
  return count;
}

/** rows: [{ name, monthEnd, r1m, pe, pb, dy }] — tri_level is set by rechainMonthly(). */
export async function upsertMonthlyRows(rows) {
  if (!rows?.length) return 0;
  await ensureNseTables();
  return upsertChunks(
    `INSERT INTO nse_index_monthly_tri (index_key, index_name, month_end, r1m, pe, pb, dy) VALUES %VALUES%
     ON CONFLICT (index_key, month_end) DO UPDATE SET
       index_name = excluded.index_name, r1m = excluded.r1m, pe = excluded.pe, pb = excluded.pb, dy = excluded.dy`,
    7,
    rows,
    (r) => [normIndexName(r.name), r.name, r.monthEnd, n(r.r1m), n(r.pe), n(r.pb), n(r.dy)]
  );
}

/** rows: [{ name, date, open, high, low, close, pe, pb, dy }] */
export async function upsertDailyRows(rows) {
  const good = (rows || []).filter((r) => r.name && r.date && n(r.close) != null);
  if (!good.length) return 0;
  await ensureNseTables();
  return upsertChunks(
    `INSERT INTO nse_index_daily (index_key, index_name, trade_date, open, high, low, close, pe, pb, dy) VALUES %VALUES%
     ON CONFLICT (index_key, trade_date) DO UPDATE SET
       index_name = excluded.index_name, open = excluded.open, high = excluded.high, low = excluded.low,
       close = excluded.close, pe = excluded.pe, pb = excluded.pb, dy = excluded.dy`,
    10,
    good,
    (r) => [normIndexName(r.name), r.name, String(r.date).slice(0, 10), n(r.open), n(r.high), n(r.low), n(r.close), n(r.pe), n(r.pb), n(r.dy)]
  );
}

function monthIndex(ym) {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + (m - 1);
}

/**
 * Rebuild tri_level for every index from its stored 1M TRI returns.
 * Level = 1000 at the start of each contiguous run of months, so the first
 * stored month's level is 1000 * (1 + r1m). A missing month (or a null r1m)
 * ends the run; the next month starts a new run.
 */
export async function rechainMonthly() {
  await ensureNseTables();
  const { rows } = await db().execute(
    `SELECT index_key, month_end, r1m FROM nse_index_monthly_tri ORDER BY index_key, month_end`
  );
  const updates = [];
  const runsPerIndex = {};
  let prevKey = null, prevIdx = null, level = null, runStart = null;
  for (const r of rows) {
    const key = r.index_key;
    const mi = monthIndex(String(r.month_end).slice(0, 7));
    const r1m = r.r1m == null ? null : Number(r.r1m);
    const continues = key === prevKey && prevIdx != null && mi === prevIdx + 1 && level != null;
    if (r1m == null) {
      level = null;
      runStart = null;
      updates.push({ key, monthEnd: r.month_end, level: null, runStart: null });
    } else {
      if (!continues) {
        level = 1000;
        runStart = r.month_end;
        runsPerIndex[key] = (runsPerIndex[key] || 0) + 1;
      }
      level = level * (1 + r1m / 100);
      updates.push({ key, monthEnd: r.month_end, level: +level.toFixed(6), runStart });
    }
    prevKey = key;
    prevIdx = mi;
  }
  // Batched UPDATE via upsert on the primary key (other columns untouched).
  await upsertChunks(
    `INSERT INTO nse_index_monthly_tri (index_key, index_name, month_end, tri_level, run_start) VALUES %VALUES%
     ON CONFLICT (index_key, month_end) DO UPDATE SET tri_level = excluded.tri_level, run_start = excluded.run_start`,
    5,
    updates,
    (u) => [u.key, '', u.monthEnd, u.level, u.runStart]
  );
  const multiRun = Object.entries(runsPerIndex).filter(([, c]) => c > 1).map(([k, c]) => `${k}:${c}`);
  return { rows: rows.length, indices: Object.keys(runsPerIndex).length, indicesWithGaps: multiRun };
}

export async function getNseHistoryStatus() {
  await ensureNseTables();
  const m = await db().execute(
    `SELECT COUNT(*) AS rows, COUNT(DISTINCT index_key) AS indices, MIN(month_end) AS first, MAX(month_end) AS last,
            SUM(CASE WHEN tri_level IS NULL THEN 1 ELSE 0 END) AS unchained FROM nse_index_monthly_tri`
  );
  const d = await db().execute(
    `SELECT COUNT(*) AS rows, COUNT(DISTINCT index_key) AS indices, MIN(trade_date) AS first, MAX(trade_date) AS last FROM nse_index_daily`
  );
  return { monthly: m.rows[0], daily: d.rows[0] };
}

export async function getLatestMonthEnd() {
  await ensureNseTables();
  const { rows } = await db().execute(`SELECT MAX(month_end) AS last FROM nse_index_monthly_tri`);
  return rows[0]?.last || null;
}

/** Monthly TRI series for one index name (latest run only unless allRuns). */
export async function getMonthlyTriSeries(name, { allRuns = false } = {}) {
  await ensureNseTables();
  const { rows } = await db().execute(
    `SELECT month_end, tri_level, r1m, run_start FROM nse_index_monthly_tri WHERE index_key = ? AND tri_level IS NOT NULL ORDER BY month_end`,
    [normIndexName(name)]
  );
  if (allRuns || !rows.length) return rows;
  const last = rows[rows.length - 1].run_start;
  return rows.filter((r) => r.run_start === last);
}

/** Daily price series for one index name. */
export async function getDailySeries(name, fromDate = null) {
  await ensureNseTables();
  const { rows } = await db().execute(
    `SELECT trade_date, close, pe, pb, dy FROM nse_index_daily WHERE index_key = ? ${fromDate ? 'AND trade_date >= ?' : ''} ORDER BY trade_date`,
    fromDate ? [normIndexName(name), fromDate] : [normIndexName(name)]
  );
  return rows;
}

/**
 * Check the stored chain against one month's PDF: 1Y simple and 3Y/5Y CAGR
 * from tri_level vs NSE's own published figures. pdfRows from parsePdfText.
 */
export async function verifyAgainstPdf(monthEnd, pdfRows) {
  await ensureNseTables();
  const ym = String(monthEnd).slice(0, 7);
  const back = (k) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 - k, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const out = [];
  for (const r of pdfRows) {
    const { rows } = await db().execute(
      `SELECT substr(month_end,1,7) AS ym, tri_level, run_start FROM nse_index_monthly_tri WHERE index_key = ? AND tri_level IS NOT NULL`,
      [normIndexName(r.name)]
    );
    const by = Object.fromEntries(rows.map((x) => [x.ym, x]));
    const now = by[ym];
    if (!now) continue;
    const calc = (k, years) => {
      const then = by[back(k)];
      if (!then || then.run_start !== now.run_start) return null;
      const g = now.tri_level / then.tri_level;
      return +(((years === 1 ? g : Math.pow(g, 1 / years)) - 1) * 100).toFixed(2);
    };
    out.push({ name: r.name, c1y: calc(12, 1), p1y: r.returns?.r1y ?? null, c3y: calc(36, 3), p3y: r.returns?.r3y ?? null, c5y: calc(60, 5), p5y: r.returns?.r5y ?? null });
  }
  const diffs = (a, b) => out.filter((o) => o[a] != null && o[b] != null).map((o) => Math.abs(o[a] - o[b]));
  const stat = (arr) => (arr.length ? { n: arr.length, maxAbsDiff: +Math.max(...arr).toFixed(2), within0_1: arr.filter((x) => x <= 0.1).length } : { n: 0 });
  return { monthEnd, y1: stat(diffs('c1y', 'p1y')), y3: stat(diffs('c3y', 'p3y')), y5: stat(diffs('c5y', 'p5y')), worst: out.filter((o) => o.c5y != null && Math.abs(o.c5y - o.p5y) > 0.1).slice(0, 10), benchmarks: out.filter((o) => /^(nifty 50|nifty midcap 150|nifty smallcap 250|nifty 500|nifty bank)$/i.test(o.name)) };
}

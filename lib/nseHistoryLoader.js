// lib/nseHistoryLoader.js — fills lib/nseHistoryStore.js's tables.
//
//   loadMonthlyYear(year)      NSE monthly Index Dashboard PDFs -> monthly TRI
//   loadDailyBatch(off, lim)   NSE MCP get_index_history -> daily price rows
//   appendLatestMonth()        add the newest month if its PDF is out
//
// Backfills run in slices (a year of PDFs, or ~25 indices) so each call
// stays inside a function's time limit; all writes are idempotent upserts.

import { fetchPdfText } from './riskometer.js';
import { getPdfUrls, parsePdfText, getCurrentPdfUrl, MONTH_FULL } from './indicesData.js';
import { callNseMcpTool } from './nseMcp.js';
import { upsertMonthlyRows, upsertDailyRows, rechainMonthly, getLatestMonthEnd, verifyAgainstPdf } from './nseHistoryStore.js';

const MONTH_RE = new RegExp(`Index Dashboard\\s*\\n\\s*(${MONTH_FULL.join('|')})\\s+(\\d{1,2}),\\s*(\\d{4})`);

function monthEndFromText(text, year, month) {
  const m = MONTH_RE.exec(text || '');
  if (m) {
    const mi = MONTH_FULL.indexOf(m[1]);
    if (mi === month && Number(m[3]) === year) {
      return `${year}-${String(month + 1).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
    }
  }
  const last = new Date(year, month + 1, 0).getDate();
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

async function fetchMonth(year, month) {
  for (const url of getPdfUrls(year, month)) {
    const { status, text } = await fetchPdfText(url).catch(() => ({ status: 0, text: null }));
    if (status === 200 && text) {
      const parsed = parsePdfText(text);
      if (parsed.length) return { monthEnd: monthEndFromText(text, year, month), rows: parsed };
    }
  }
  return null;
}

/** Load every available month of one calendar year. Does not rechain. */
export async function loadMonthlyYear(year) {
  const latest = getCurrentPdfUrl(); // newest month NSE should have published
  const months = [];
  for (let m = 0; m < 12; m++) {
    if (year > latest.year || (year === latest.year && m > latest.month)) break;
    months.push(m);
  }
  const results = [];
  for (let i = 0; i < months.length; i += 3) {
    const batch = await Promise.all(months.slice(i, i + 3).map(async (m) => {
      const got = await fetchMonth(year, m);
      if (!got) return { month: m + 1, rows: 0, missing: true };
      const rows = got.rows.map((r) => ({ name: r.name, monthEnd: got.monthEnd, r1m: r.returns?.r1m, pe: r.val?.pe, pb: r.val?.pb, dy: r.val?.dy }));
      const written = await upsertMonthlyRows(rows);
      return { month: m + 1, monthEnd: got.monthEnd, rows: written };
    }));
    results.push(...batch);
  }
  return { year, months: results, totalRows: results.reduce((s, r) => s + (r.rows || 0), 0) };
}

/** Add the newest month if its PDF is out and the table doesn't have it. */
export async function appendLatestMonth() {
  const latest = getCurrentPdfUrl();
  const have = await getLatestMonthEnd();
  const tag = `${latest.year}-${String(latest.month + 1).padStart(2, '0')}`;
  if (have && String(have).slice(0, 7) >= tag) return { skipped: true, have };
  const got = await fetchMonth(latest.year, latest.month);
  if (!got) return { skipped: true, reason: `no PDF yet for ${tag}`, have };
  const rows = got.rows.map((r) => ({ name: r.name, monthEnd: got.monthEnd, r1m: r.returns?.r1m, pe: r.val?.pe, pb: r.val?.pb, dy: r.val?.dy }));
  const written = await upsertMonthlyRows(rows);
  const chain = await rechainMonthly();
  return { added: got.monthEnd, rows: written, chain };
}

function historyRows(raw) {
  const data = Array.isArray(raw?.data) ? raw.data : [];
  return data.map((r) => ({
    name: r.indexName, date: r.date, open: r.open, high: r.high, low: r.low, close: r.close, pe: r.pe, pb: r.pb, dy: r.divYield,
  }));
}

/** Every daily row NSE's service holds for one index (12-month chunks). */
async function fetchIndexHistory(indexName, maxChunks = 10) {
  const all = [];
  let endDate = 'today';
  for (let i = 0; i < maxChunks; i++) {
    const raw = await callNseMcpTool('get_index_history', { indexName, months: 12, endDate });
    const rows = historyRows(raw);
    if (!rows.length) break; // "No data ..." once past the start of NSE's file
    all.push(...rows);
    const next = raw?.next_end_date;
    if (!next || next === endDate) break;
    endDate = next;
  }
  return all;
}

/** Backfill daily rows for a slice of NSE index names (from today's snapshot). */
export async function loadDailyBatch(offset = 0, limit = 25) {
  const snap = await callNseMcpTool('get_index_snapshot', { date: 'today', filter: '' });
  const names = (snap?.indices || []).map((r) => r.indexName).filter(Boolean);
  const slice = names.slice(offset, offset + limit);
  const out = [];
  for (let i = 0; i < slice.length; i += 2) {
    const batch = await Promise.all(slice.slice(i, i + 2).map(async (name) => {
      try {
        const rows = await fetchIndexHistory(name);
        const written = await upsertDailyRows(rows);
        const dates = rows.map((r) => r.date).sort();
        return { name, rows: written, first: dates[0] || null, last: dates[dates.length - 1] || null };
      } catch (err) {
        return { name, error: err.message.slice(0, 200) };
      }
    }));
    out.push(...batch);
  }
  return { totalIndices: names.length, offset, limit, nextOffset: offset + limit < names.length ? offset + limit : null, results: out };
}

/** Compare stored chain with a month's PDF 1Y/3Y/5Y (default: newest month). */
export async function verifyMonth(year, month) {
  const t = year != null ? { year, month } : getCurrentPdfUrl();
  const got = await fetchMonth(t.year, t.month);
  if (!got) return { error: 'PDF not available' };
  return verifyAgainstPdf(got.monthEnd, got.rows);
}

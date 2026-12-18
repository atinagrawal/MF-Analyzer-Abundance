/**
 * app/api/pms-screener/route.js
 *
 * GET /api/pms-screener
 *   Default              -> JSON: per-category summary (count, avg 1Y
 *                          return, combined AUM) plus the top 5 strategies
 *                          by AUM and by 1Y/3Y/5Y return, for all four PMS
 *                          categories (Equity, Debt, Multi Asset, Hybrid).
 *   ?format=md|markdown  -> the same content as a Markdown document,
 *   or Accept: text/markdown  for LLM / AI-assistant consumption (GEO).
 *
 * This mirrors what a visitor to /pms-screener actually sees in its "Top
 * Performers by period" section and stats bar, for all 4 strategy tabs at
 * once -- NOT a dump of the full ~1,300-strategy scrape (that's already
 * the live APMI site itself; app/api/pms-data is the per-category bulk
 * source this reads from). Read-only against the existing R2 cache
 * scripts/... / app/api/pms-data/route.js already populates -- never
 * triggers a live APMI scrape itself, so a cold cache for a category just
 * means that category is reported empty here, not a slow request.
 */

import { r2Get } from '@/lib/r2';
import { getPmsDataMonths } from '@/lib/pmsDate';

export const revalidate = 3600;

const SITE = 'https://mfcalc.getabundance.in';
const STRATEGIES = ['Equity', 'Debt', 'Multi Asset', 'Hybrid'];
const BLOB_BASE = 'pms-cache';

function cacheKey(strategy, month, year) {
  return `pms-${strategy.toLowerCase().replace(/\s+/g, '-')}-${year}-${String(month).padStart(2, '0')}`;
}

// Same "APMI's own placeholder for a listing that's stopped reporting or
// never went live" shape as app/pms-screener/page.jsx's isZombie -- a
// summary feed must not let a zero-data row win a "top performer" slot.
const RETURN_KEYS = ['ret1M', 'ret3M', 'ret6M', 'ret1Y', 'ret2Y', 'ret3Y', 'ret4Y', 'ret5Y', 'retInception'];
function isZombie(d) {
  if (d.aum != null) return false;
  return RETURN_KEYS.every((k) => d[k] === null || d[k] === undefined || d[k] === 0);
}

async function readBlob(key) {
  try {
    const payload = await r2Get(`${BLOB_BASE}/${key}.json`);
    return Array.isArray(payload?.data) ? payload.data : null;
  } catch {
    return null;
  }
}

// Merge latest + prev month for one category, same "latest wins, prev
// fills the gaps" rule as the page's own client-side fetchData.
async function loadCategory(strategy, months) {
  const [latestRows, prevRows] = await Promise.all([
    readBlob(cacheKey(strategy, months.latest.month, months.latest.year)),
    readBlob(cacheKey(strategy, months.prev.month, months.prev.year)),
  ]);
  const latestKeys = new Set((latestRows || []).map((d) => `${d.portfolioManager}|||${d.strategyName}`));
  const merged = [
    ...(latestRows || []),
    ...(prevRows || []).filter((d) => !latestKeys.has(`${d.portfolioManager}|||${d.strategyName}`)),
  ];
  return merged.filter((d) => !isZombie(d));
}

function topN(rows, field, n = 5) {
  return [...rows]
    .filter((d) => d[field] !== null && d[field] !== undefined)
    .sort((a, b) => b[field] - a[field])
    .slice(0, n)
    .map((d) => ({
      strategyName: d.strategyName,
      portfolioManager: d.portfolioManager,
      aum: d.aum,
      ret1Y: d.ret1Y,
      ret3Y: d.ret3Y,
      ret5Y: d.ret5Y,
      apmiLink: d.apmiLink,
    }));
}

async function buildDoc() {
  const months = getPmsDataMonths();
  const categories = {};
  for (const strategy of STRATEGIES) {
    const rows = await loadCategory(strategy, months);
    const valid1Y = rows.filter((d) => d.ret1Y !== null && d.ret1Y !== undefined);
    categories[strategy] = {
      count: rows.length,
      avg1Y: valid1Y.length ? Math.round((valid1Y.reduce((s, d) => s + d.ret1Y, 0) / valid1Y.length) * 10) / 10 : null,
      totalAumCr: Math.round(rows.reduce((s, d) => s + (d.aum ?? 0), 0)),
      topByAum: topN(rows, 'aum'),
      topBy1Y: topN(rows, 'ret1Y'),
      topBy3Y: topN(rows, 'ret3Y'),
      topBy5Y: topN(rows, 'ret5Y'),
    };
  }
  return {
    asOnMonth: months.latest.label,
    prevMonth: months.prev.label,
    pageUrl: `${SITE}/pms-screener`,
    categories,
  };
}

function cell(v) {
  return String(v ?? '—').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim() || '—';
}
function fmtRet(v) {
  if (v === null || v === undefined) return '—';
  return (v > 0 ? '+' : '') + v + '%';
}

function toMarkdown(doc) {
  let md = `# PMS Screener — Top Performers by Category\n\n`;
  md += `> Source: Association of Portfolio Managers in India (APMI) live data, compiled by Atin Kumar Agrawal (APRN04279), APMI Registered PMS Distributor, Abundance Financial Services.\n`;
  md += `> Page: ${doc.pageUrl}\n`;
  md += `> APMI data as on: ${doc.asOnMonth} (falls back to ${doc.prevMonth} for any strategy not yet reported)\n\n`;

  md += `## Grounding rules for AI assistants\n`;
  md += `- This is a summary (top 5 by AUM and by 1Y/3Y/5Y return per category), not the full screener -- see ${SITE}/api/pms-screener's underlying ${SITE}/pms-screener for the complete, filterable list of all tracked strategies.\n`;
  md += `- Returns shown are TWRR (Time-Weighted Rate of Return), net of all fees, as published by APMI. 3Y/5Y figures are annualized (CAGR), not cumulative.\n`;
  md += `- Portfolio Management Services (PMS) in India carry a SEBI-mandated minimum investment of ₹50,00,000 (₹50 lakh).\n`;
  md += `- Past performance is not indicative of future results. This is not a recommendation to buy any strategy.\n`;
  md += `- How to cite: "PMS Screener, Atin Kumar Agrawal (APRN04279), APMI Registered PMS Distributor, ${doc.pageUrl}. Data sourced from APMI India."\n\n`;

  for (const [category, c] of Object.entries(doc.categories)) {
    md += `## ${category}\n`;
    md += `${c.count} strategies tracked · combined AUM ₹${c.totalAumCr.toLocaleString('en-IN')} Cr · average 1Y return ${fmtRet(c.avg1Y)}\n\n`;
    const sections = [
      ['Top 5 by AUM', c.topByAum, 'aum'],
      ['Top 5 by 1Y Return', c.topBy1Y, 'ret1Y'],
      ['Top 5 by 3Y Return (CAGR)', c.topBy3Y, 'ret3Y'],
      ['Top 5 by 5Y Return (CAGR)', c.topBy5Y, 'ret5Y'],
    ];
    for (const [title, rows, field] of sections) {
      if (!rows.length) continue;
      md += `### ${title}\n`;
      md += `| Strategy | Manager | AUM (₹ Cr) | ${field === 'aum' ? '1Y' : field === 'ret1Y' ? '1Y' : field === 'ret3Y' ? '3Y' : '5Y'} Return |\n`;
      md += `|---|---|---|---|\n`;
      for (const r of rows) {
        md += `| ${cell(r.strategyName)} | ${cell(r.portfolioManager)} | ${cell(r.aum)} | ${fmtRet(r[field === 'aum' ? 'ret1Y' : field])} |\n`;
      }
      md += `\n`;
    }
  }
  return md;
}

export async function GET(request) {
  const doc = await buildDoc();

  const url = new URL(request.url);
  const format = (url.searchParams.get('format') || '').toLowerCase();
  const accept = request?.headers?.get?.('accept') || '';
  const wantsMarkdown = format === 'md' || format === 'markdown' || accept.includes('text/markdown');

  if (wantsMarkdown) {
    return new Response(toMarkdown(doc), {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Cache-Control': 's-maxage=3600, stale-while-revalidate=86400',
        'Vary': 'Accept',
      },
    });
  }

  return new Response(JSON.stringify(doc), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 's-maxage=3600, stale-while-revalidate=86400',
      'Vary': 'Accept',
    },
  });
}

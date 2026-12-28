/**
 * /api/amfi-industry — Node.js runtime
 * Parses AMFI Monthly Report PDF using zlib + TJ operator parsing.
 *
 * Future-proofing: any category row found in the PDF that is NOT in
 * CAT_DEFS is still counted under its section's fund type, and is also
 * listed in `unknownCategories`, so new SEBI categories surface without
 * breaking the totals. Totals come from the report's own Grand Total row.
 *
 * Query: ?month=feb&year=2026  (defaults to latest available)
 */

import zlib from 'zlib';

export const config = { runtime: 'nodejs' };

const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];

/** Returns up to 3 candidate months to try, most recent first */
function candidateMonths() {
  const now = new Date();
  const mon = now.getUTCMonth() + 1; // 1-based
  const year = now.getUTCFullYear();
  const out = [];
  for (let offset = 1; offset <= 4; offset++) {
    let m = mon - offset, y = year;
    while (m <= 0) { m += 12; y--; }
    out.push({ mon: MONTHS[m - 1], year: y });
  }
  return out;
}

/** Parse '01-feb-2026' date string used by statewise API */
function parseDateParam(date) {
  if (!date) return null;
  // format: 01-MMM-YYYY  e.g. 01-feb-2026
  const parts = date.split('-');
  if (parts.length >= 3) {
    const mon = parts[1].toLowerCase().slice(0, 3);
    const year = parseInt(parts[2]);
    if (MONTHS.includes(mon) && year > 2000) return { mon, year };
  }
  return null;
}

/*
 * Category map. AMFI changed the report layout from the Aug 2026 report:
 * SEBI's new category names, Value/Contra and Sectoral/Thematic split,
 * Life Cycle funds added, and Index Funds / ETFs split into sub-rows.
 * Both the old and the new labels are listed here. Labels are matched after
 * normalize(). A "section:label" entry wins over a plain "label" entry, for
 * labels that AMFI uses in more than one section (e.g. "Sectoral Fund").
 *
 * Any row that is not listed is still counted (keyed by its section) and is
 * also reported in `unknownCategories`, so totals stay right if AMFI renames
 * a category again.
 */
const CAT_DEFS = [
  // ── Debt: old names, then new names ──
  ['Overnight Fund',                                   'overnightFund',      'debt'],
  ['Liquid Fund',                                      'liquidFund',         'debt'],
  ['Ultra Short Duration Fund',                        'ultraShortDuration', 'debt'],
  ['Low Duration Fund',                                'lowDuration',        'debt'],
  ['Money Market Fund',                                'moneyMarket',        'debt'],
  ['Short Duration Fund',                              'shortDuration',      'debt'],
  ['Medium Duration Fund',                             'mediumDuration',     'debt'],
  ['Medium to Long Duration Fund',                     'mediumToLong',       'debt'],
  ['Long Duration Fund',                               'longDuration',       'debt'],
  ['Dynamic Bond Fund',                                'dynamicBond',        'debt'],
  ['Corporate Bond Fund',                              'corporateBond',      'debt'],
  ['Credit Risk Fund',                                 'creditRisk',         'debt'],
  ['Banking and PSU Fund',                             'bankingPSU',         'debt'],
  ['Gilt Fund',                                        'gilt',               'debt'],
  ['Gilt Fund with 10 year constant duration',         'gilt10yr',           'debt'],
  ['Floater Fund',                                     'floater',            'debt'],
  ['Ultra Short Term Fund',                            'ultraShortTerm',     'debt'],
  ['Ultra Short to Short Term Fund',                   'ultraShortToShortTerm', 'debt'],
  ['Short Term Fund',                                  'shortTerm',          'debt'],
  ['Medium Term Fund',                                 'mediumTerm',         'debt'],
  ['Medium to Long Term Fund',                         'mediumToLongTerm',   'debt'],
  ['Long Term Fund',                                   'longTerm',           'debt'],
  ['Dynamic Term Fund',                                'dynamicTerm',        'debt'],
  ['Banking and PSU Debt Fund',                        'bankingPSU',         'debt'],
  ['10-year Constant Maturity Gilt Fund',              'gilt10yr',           'debt'],
  ['Floating Interest Rates Fund',                     'floater',            'debt'],
  ['debt:Sectoral Fund',                               'debtSectoral',       'debt'],
  // ── Equity ──
  ['Multi Cap Fund',                                   'multiCap',           'equity'],
  ['Large Cap Fund',                                   'largeCap',           'equity'],
  ['Large & Mid Cap Fund',                             'largeMidCap',        'equity'],
  ['Mid Cap Fund',                                     'midCap',             'equity'],
  ['Small Cap Fund',                                   'smallCap',           'equity'],
  ['Dividend Yield Fund',                              'dividendYield',      'equity'],
  ['Value Fund/Contra Fund',                           'valueContra',        'equity'],
  ['Value Fund',                                       'valueFund',          'equity'],
  ['Contra Fund',                                      'contraFund',         'equity'],
  ['Focused Fund',                                     'focusedFund',        'equity'],
  ['Sectoral/Thematic Funds',                          'sectoralThematic',   'equity'],
  ['equity:Sectoral Fund',                             'sectoralFund',       'equity'],
  ['Thematic Fund',                                    'thematicFund',       'equity'],
  ['ELSS',                                             'elss',               'equity'],
  ['ELSS- Tax Saver Fund',                             'elss',               'equity'],
  ['Flexi Cap Fund',                                   'flexiCap',           'equity'],
  // ── Hybrid ──
  ['Conservative Hybrid Fund',                         'conservativeHybrid', 'hybrid'],
  ['Balanced Hybrid Fund/Aggressive Hybrid Fund',      'aggressiveHybrid',   'hybrid'],
  ['Balanced Hybrid Fund',                             'balancedHybrid',     'hybrid'],
  ['Aggressive Hybrid Fund',                           'aggressiveHybrid',   'hybrid'],
  ['Dynamic Asset Allocation/Balanced Advantage Fund', 'balancedAdvantage',  'hybrid'],
  ['Balanced Advantage Fund/ Dynamic Asset Allocation','balancedAdvantage',  'hybrid'],
  ['Multi Asset Allocation Fund',                      'multiAsset',         'hybrid'],
  ['Arbitrage Fund',                                   'arbitrage',          'hybrid'],
  ['Equity Savings Fund',                              'equitySavings',      'hybrid'],
  // ── Solution oriented / Life cycle ──
  ['Retirement Fund',                                  'retirementFund',     'solution'],
  ['Childrens Fund',                                   'childrensFund',      'solution'],
  ["Childrens' Fund",                                  'childrensFund',      'solution'],
  ['Life Cycle Fund with Maturity of 5 Years',         'lifeCycle5y',        'solution'],
  ['Life Cycle Fund with Maturity of 10 Years',        'lifeCycle10y',       'solution'],
  ['Life Cycle Fund with Maturity of 15 Years',        'lifeCycle15y',       'solution'],
  ['Life Cycle Fund with Maturity of 20 Years',        'lifeCycle20y',       'solution'],
  ['Life Cycle Fund with Maturity of 25 Years',        'lifeCycle25y',       'solution'],
  ['Life Cycle Fund with Maturity of 30 Years',        'lifeCycle30y',       'solution'],
  // ── Passive: old "Other Schemes" rows, then new Index / ETF / FoF rows ──
  ['Index Funds',                                      'indexFunds',         'passive'],
  ['GOLD ETF',                                         'goldETF',            'passive'],
  ['Other ETFs',                                       'otherETFs',          'passive'],
  ['Fund of funds investing overseas',                 'fofOverseas',        'passive'],
  ['index:Equity Funds',                               'indexEquity',        'passive'],
  ['index:Debt Funds',                                 'indexDebt',          'passive'],
  ['index:Hybrid Fund',                                'indexHybrid',        'passive'],
  ['Equity ETF',                                       'equityETF',          'passive'],
  ['Debt ETF',                                         'debtETF',            'passive'],
  ['Hybrid ETF',                                       'hybridETF',          'passive'],
  ['Silver ETF',                                       'silverETF',          'passive'],
  ['Other ETF',                                        'otherETFs',          'passive'],
  ['ETFs investing overseas',                          'etfOverseas',        'passive'],
];

function normalize(label) {
  return String(label).toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();
}

const CAT_MAP = new Map(CAT_DEFS.map(([label, key, type]) => {
  const i = label.indexOf(':');
  const norm = i > 0 && /^(debt|equity|index)$/.test(label.slice(0, i))
    ? label.slice(0, i) + ':' + normalize(label.slice(i + 1))
    : normalize(label);
  return [norm, { key, type }];
}));

/* Section headers (text rows with no figures) → section id and fund type */
function detectSection(label) {
  const n = normalize(label);
  if (/^close ended/.test(n))                          return 'closed';
  if (/^interval/.test(n))                             return 'interval';
  if (/fund of funds scheme domestic/.test(n))         return 'fofDomestic';
  if (/^(income )?debt( oriented)? schemes/.test(n))   return 'debt';
  if (/^(growth )?(equity|growth)( oriented)? schemes/.test(n)) return 'equity';
  if (/^hybrid schemes/.test(n))                       return 'hybrid';
  if (/^life cycle funds?$/.test(n))                   return 'lifecycle';
  if (/^solution oriented schemes/.test(n))            return 'solution';
  if (/^index funds$/.test(n))                         return 'index';
  if (/^exchange traded funds/.test(n))                return 'etf';
  if (/^overseas fund of funds/.test(n))               return 'fof';
  if (/^other schemes/.test(n))                        return 'other';
  return null;
}
const SECTION_TYPE = {
  debt: 'debt', equity: 'equity', hybrid: 'hybrid',
  lifecycle: 'solution', solution: 'solution',
  index: 'passive', etf: 'passive', fof: 'passive', other: 'passive',
};

function parseNum(str) {
  if (!str || /^-+$/.test(str)) return 0;
  return parseFloat(str.replace(/,/g, '')) || 0;
}
function isNumToken(str) {
  return /^-+$/.test(str) || /^-?[\d,]*\.?\d+$/.test(str);
}
// Row numbers and subtotal notes: "iv", "(i+ii+iii)", or a note split
// across chunks such as "(i+ii+...+xv+" then "xvi)"
function isRomanRef(str) {
  const t = str.trim();
  if (/^[ivxlcdm]+$/i.test(t)) return true;
  return /[+()]/.test(t) && /^[\s()+ivxlcdm]+$/i.test(t);
}
function toRow(vals) {
  return {
    schemes:    parseNum(vals[0]),
    folios:     parseNum(vals[1]),
    inflow:     parseNum(vals[2]),
    redemption: parseNum(vals[3]),
    netFlow:    parseNum(vals[4]),
    aum:        parseNum(vals[5]),
    avgAum:     parseNum(vals[6] || '0'),
  };
}
function camel(label) {
  return normalize(label).split(' ').map((w, i) => i ? w[0].toUpperCase() + w.slice(1) : w).join('');
}

function extractPdfChunks(pdfBinaryStr) {
  const chunks = [];
  let pos = 0;

  while (true) {
    const fdIdx = pdfBinaryStr.indexOf('FlateDecode', pos);
    if (fdIdx === -1) break;

    let streamStart = -1;
    const crnl = pdfBinaryStr.indexOf('stream\r\n', fdIdx);
    const nl   = pdfBinaryStr.indexOf('stream\n',  fdIdx);
    if (crnl !== -1 && (nl === -1 || crnl < nl)) streamStart = crnl + 8;
    else if (nl !== -1) streamStart = nl + 7;

    if (streamStart === -1 || streamStart > fdIdx + 500) { pos = fdIdx + 1; continue; }

    const streamEnd = pdfBinaryStr.indexOf('\nendstream', streamStart);
    if (streamEnd === -1) { pos = fdIdx + 1; continue; }

    const compressed = Buffer.from(pdfBinaryStr.slice(streamStart, streamEnd), 'binary');
    let decompressed;
    try       { decompressed = zlib.inflateSync(compressed).toString('latin1'); }
    catch (_) { try { decompressed = zlib.inflateRawSync(compressed).toString('latin1'); } catch (_2) { pos = fdIdx + 1; continue; } }

    const tjRe = /\[([^\]]*)\]\s*TJ/g;
    let tjMatch;
    while ((tjMatch = tjRe.exec(decompressed)) !== null) {
      let text = '';
      const strRe = /\(([^)\\]*(?:\\.[^)\\]*)*)\)/g;
      let strMatch;
      while ((strMatch = strRe.exec(tjMatch[1])) !== null) {
        let inner = strMatch[1];
        inner = inner.replace(/\\(\d{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
        inner = inner.replace(/\\\(/g, '(').replace(/\\\)/g, ')');
        text += inner;
      }
      if (text.trim()) chunks.push(text.trim());
    }

    pos = fdIdx + 1;
  }

  return chunks;
}

/**
 * Walks the text chunks of the report. A row is a text label followed by
 * at least 6 figures (a "-" counts as a figure). Any other text label may be
 * a section header, which sets the fund type for the rows under it.
 */
function parseCategories(chunks) {
  const categories = {};
  const unknownCategories = [];
  const subTotals = [];
  let grandTotal = null;
  let openEndedTotal = null;
  let section = null;
  let openEnded = true; // categories are taken from the open-ended block only

  let idx = 0;
  while (idx < chunks.length) {
    const label = chunks[idx];
    if (!/[a-z]/i.test(label) || isRomanRef(label)) { idx++; continue; }

    const vals = [];
    let j = idx + 1;
    // Older reports print a subtotal's label and its "(i+ii+...)" note as two chunks
    while (j < chunks.length && isRomanRef(chunks[j])) j++;
    while (vals.length < 7 && j < chunks.length && isNumToken(chunks[j])) vals.push(chunks[j++]);

    if (vals.length < 6) {
      const sec = detectSection(label);
      if (sec) {
        section = sec;
        if (sec === 'closed' || sec === 'interval' || sec === 'fofDomestic') openEnded = false;
      }
      idx++;
      continue;
    }

    const row = toRow(vals);
    const n = normalize(label);
    idx = j;

    if (n === 'grand total') { grandTotal = row; break; } // domestic FoF rows after it are info only
    if (/^total a/.test(n))   { openEndedTotal = row; openEnded = false; continue; }
    if (/^(sub )?total/.test(n)) { if (openEnded) subTotals.push({ section, label, ...row }); continue; }
    if (!openEnded) continue;
    if (/fund of funds scheme domestic/.test(n)) continue; // info only, already counted in its underlying schemes

    const def = CAT_MAP.get(`${section}:${n}`) || CAT_MAP.get(n);
    const type = def?.type || SECTION_TYPE[section];
    if (!type) continue; // a figure row outside any known section: not a fund category
    const key = def?.key || `${section}_${camel(label)}`;
    if (categories[key]) {
      // same key seen twice in one report (should not happen): keep both by suffixing
      categories[`${key}_${Object.keys(categories).length}`] = { label, type, ...row };
    } else {
      categories[key] = { label, type, ...row };
    }
    if (!def) unknownCategories.push({ key, label, section, ...row });
  }

  return { categories, grandTotal, openEndedTotal, subTotals, unknownCategories };
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    let mon  = url.searchParams.get('month');
    let year = url.searchParams.get('year');
    const dateParam = url.searchParams.get('date');

    // Support '01-feb-2026' date format used by report page / statewise API
    if ((!mon || !year) && dateParam) {
      const parsed = parseDateParam(dateParam);
      if (parsed) { mon = parsed.mon; year = parsed.year; }
    }

    // If specific month/year requested, try it directly
    if (mon && year) {
      mon  = mon.toLowerCase().slice(0, 3);
      year = parseInt(year);
      const pdfUrl = `https://portal.amfiindia.com/spages/am${mon}${year}repo.pdf`;

      const pdfRes = await fetch(pdfUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AbundanceMFCalc/1.0)' },
      });

      if (!pdfRes.ok) {
        res.status(404).json({ error: `AMFI report not available for ${mon} ${year}`, pdfUrl, httpStatus: pdfRes.status });
        return;
      }

      const pdfBuf = Buffer.from(await pdfRes.arrayBuffer()).toString('binary');
      const chunks = extractPdfChunks(pdfBuf);
      const parsed = parseCategories(chunks);
      const catCount = Object.keys(parsed.categories).length;

      if (catCount < 10) {
        res.status(422).json({
          error: 'Too few categories parsed — PDF format may have changed',
          catCount, chunksFound: chunks.length, sample: chunks.slice(50, 80),
        });
        return;
      }

      return sendSuccess(res, mon, year, parsed);
    }

    // No specific month: auto-resolve by trying candidates (month-1, month-2, ...)
    for (const candidate of candidateMonths()) {
      const { mon: cMon, year: cYear } = candidate;
      const pdfUrl2 = `https://portal.amfiindia.com/spages/am${cMon}${cYear}repo.pdf`;
      try {
        const pdfRes2 = await fetch(pdfUrl2, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AbundanceMFCalc/1.0)' },
        });
        if (!pdfRes2.ok) continue;
        const pdfBuf2 = Buffer.from(await pdfRes2.arrayBuffer()).toString('binary');
        const chunks2 = extractPdfChunks(pdfBuf2);
        const parsed2 = parseCategories(chunks2);
        if (Object.keys(parsed2.categories).length < 10) continue;
        return sendSuccess(res, cMon, cYear, parsed2);
      } catch (_) { continue; }
    }

    res.status(503).json({ error: 'AMFI report temporarily unavailable. Please try again later.' });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

function sendSuccess(res, mon, year, parsed) {
  const { categories, grandTotal, openEndedTotal, subTotals, unknownCategories } = parsed;
  const catCount = Object.keys(categories).length;
  const all = Object.values(categories);
  const byType = (t) => all.filter(c => c.type === t);
  const sum = (arr, f) => arr.reduce((s, c) => s + (c[f] || 0), 0);
  const round2 = (v) => Math.round(v * 100) / 100;

  // Headline figures come from the report's Grand Total row (open-ended +
  // close-ended + interval), the figure AMFI itself quotes. If that row is
  // missing, fall back to the open-ended total, then to the sum of rows.
  const totalsRow = grandTotal || openEndedTotal;
  const summary = {
    totalAum:     totalsRow?.aum     || round2(sum(all, 'aum')),
    totalAvgAum:  totalsRow?.avgAum  || round2(sum(all, 'avgAum')),
    totalFolios:  totalsRow?.folios  || sum(all, 'folios'),
    totalNetFlow: totalsRow ? totalsRow.netFlow : round2(sum(all, 'netFlow')),
    openEndedAum: openEndedTotal?.aum || round2(sum(all, 'aum')),
    equityAum:    round2(sum(byType('equity'), 'aum')),
    debtAum:      round2(sum(byType('debt'), 'aum')),
    hybridAum:    round2(sum(byType('hybrid'), 'aum')),
    passiveAum:   round2(sum(byType('passive'), 'aum')),
    solutionAum:  round2(sum(byType('solution'), 'aum')),
    totalsSource: grandTotal ? 'grandTotal' : openEndedTotal ? 'openEndedTotal' : 'sumOfCategories',
  };

  // Self-check: the rows we kept should add up to the report's open-ended total.
  const checks = openEndedTotal ? {
    openEndedAumReported: openEndedTotal.aum,
    openEndedAumParsed:   round2(sum(all, 'aum')),
    matches: Math.abs(openEndedTotal.aum - sum(all, 'aum')) < 1,
  } : null;

  res.setHeader('Content-Type', 'application/json');
  // Historical months never change — AMFI doesn't update past PDFs
  const now = new Date();
  const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const reqDate = new Date(year, MONTHS.indexOf(mon), 1);
  const cutoff  = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const isHistorical = reqDate < cutoff;
  const cacheHeader = isHistorical
    ? 's-maxage=31536000, stale-while-revalidate=31536000, immutable'
    : 's-maxage=21600, stale-while-revalidate=86400';
  res.setHeader('Cache-Control', cacheHeader);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(200).json({
    month: mon, year, reportDate: `${mon} ${year}`,
    grandTotal, openEndedTotal, summary, categories, subTotals,
    parsedCategories: catCount,
    ...(checks && { checks }),
    ...(unknownCategories.length > 0 && { unknownCategories }),
    parsedAt: new Date().toISOString(),
  });
}

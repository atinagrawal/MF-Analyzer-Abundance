// lib/nseMonthlyProbe.js — diagnostic only (preview ?debug=pdfs).
// Answers: how far back NSE's monthly Index Dashboard PDFs exist, whether
// MFCalc already has parsed copies in R2, and whether old PDFs still parse
// with parsePdfText(). Nothing here writes anywhere.

import https from 'node:https';
import { r2Get } from './r2.js';
import { fetchPdfText } from './riskometer.js';
import { getPdfUrls, parsePdfText, MONTH_NAMES } from './indicesData.js';

function headPdf(url) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/120.0.0.0 Safari/537.36' } }, (res) => {
      const type = res.headers['content-type'] || '';
      resolve({ status: res.statusCode, pdf: res.statusCode === 200 && /pdf|octet-stream/.test(type), size: Number(res.headers['content-length']) || null });
      res.destroy();
    });
    req.on('error', (e) => resolve({ status: 0, pdf: false, error: e.message }));
    req.setTimeout(15000, () => { req.destroy(); resolve({ status: 0, pdf: false, error: 'timeout' }); });
  });
}

export async function probeMonthlyDashboards({ fromYear = 2015, sampleMonths = [] } = {}) {
  const now = new Date();
  const months = [];
  for (let y = fromYear; y <= now.getFullYear(); y++) {
    for (let m = 0; m < 12; m++) {
      if (y === now.getFullYear() && m >= now.getMonth()) break;
      months.push({ y, m });
    }
  }
  const out = [];
  // small batches to stay polite
  for (let i = 0; i < months.length; i += 6) {
    const batch = months.slice(i, i + 6);
    const res = await Promise.all(batch.map(async ({ y, m }) => {
      const [u1, u2] = getPdfUrls(y, m);
      const [a, b] = await Promise.all([headPdf(u1), headPdf(u2)]);
      const key = `idx-dashboard2-${y}-${String(m + 1).padStart(2, '0')}.json`;
      const cached = await r2Get(key).catch(() => null);
      return {
        month: `${y}-${String(m + 1).padStart(2, '0')}`,
        underscore: a.pdf ? 'pdf' : a.status,
        space: b.pdf ? 'pdf' : b.status,
        r2: cached?.indices?.length || 0,
      };
    }));
    out.push(...res);
  }

  const samples = [];
  for (const tag of sampleMonths) {
    const [y, mm] = tag.split('-').map(Number);
    let parsed = null;
    for (const url of getPdfUrls(y, mm - 1)) {
      const { status, text } = await fetchPdfText(url).catch(() => ({ status: 0 }));
      if (status === 200 && text) {
        const rows = parsePdfText(text);
        const n50 = rows.find((r) => r.name.toLowerCase() === 'nifty 50');
        parsed = { url: url.split('/').pop(), rows: rows.length, nifty50: n50 || null, header: text.slice(0, 400) };
        break;
      }
    }
    samples.push({ month: tag, parsed });
  }

  const available = out.filter((r) => r.underscore === 'pdf' || r.space === 'pdf' || r.r2);
  return {
    earliestAvailable: available[0]?.month || null,
    monthsChecked: out.length,
    monthsAvailable: available.length,
    gaps: out.filter((r) => !(r.underscore === 'pdf' || r.space === 'pdf' || r.r2)).map((r) => r.month),
    months: out,
    samples,
    note: `Names tried: Index_Dashboard_${MONTH_NAMES[0]}YYYY.pdf and Index%20Dashboard_${MONTH_NAMES[0]}YYYY.pdf`,
  };
}

/**
 * Accuracy check: compound 12 monthly 1M TRI returns for the given indices
 * across one calendar year and compare with that December PDF's own 1Y.
 */
export async function probeMonthlyChain(year, names = ['nifty 50', 'nifty midcap 150', 'nifty smallcap 250']) {
  const r1m = {}; // name -> [12]
  let dec = null;
  for (let m = 0; m < 12; m++) {
    let rows = null;
    for (const url of getPdfUrls(year, m)) {
      const { status, text } = await fetchPdfText(url).catch(() => ({ status: 0 }));
      if (status === 200 && text) { rows = parsePdfText(text); break; }
    }
    for (const n of names) {
      const row = rows?.find((r) => r.name.toLowerCase() === n);
      (r1m[n] ||= [])[m] = row?.returns?.r1m ?? null;
      if (m === 11) (dec ||= {})[n] = row?.returns?.r1y ?? null;
    }
  }
  return names.map((n) => {
    const arr = r1m[n];
    const complete = arr.every((v) => v != null);
    const chained = complete ? (arr.reduce((acc, v) => acc * (1 + v / 100), 1) - 1) * 100 : null;
    return { index: n, year, monthly1M: arr, chained1Y: chained != null ? Number(chained.toFixed(2)) : null, pdf1Y: dec?.[n] ?? null };
  });
}

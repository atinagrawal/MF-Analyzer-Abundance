// GET /api/cron/nse-daily — saves NSE's daily index figures to R2.
//
// Run by the Vercel cron in vercel.json on weekday evenings (IST), after
// NSE publishes its daily indices file. See lib/nseDaily.js.
//
// Auth: when CRON_SECRET is set, Vercel sends it as a Bearer token and we
// require it. Without CRON_SECRET we accept Vercel's cron user agent only.
// Either way a run within the last hour is skipped, so the route can't be
// used to hammer NSE's server.
//
// ?debug=1 (with the secret) returns cut-down raw MCP responses, to check
// the parser's field names against what NSE actually sends.

import { syncNseDaily, getNseDaily, probeIndexHistory } from '@/lib/nseDaily';
import { getNseIndexData } from '@/lib/indicesData';
import { probeMonthlyDashboards, probeMonthlyChain } from '@/lib/nseMonthlyProbe';
import { hasHistoryDb, rechainMonthly, getNseHistoryStatus } from '@/lib/nseHistoryStore';
import { loadMonthlyYear, loadDailyBatch, appendLatestMonth, verifyMonth } from '@/lib/nseHistoryLoader';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MIN_GAP_MS = 60 * 60 * 1000;

function authorized(request) {
  // Preview deployments (behind Vercel's own deployment protection) allow
  // ?debug=1 without the secret, so the parser can be checked there before
  // anything reaches production. It only reads NSE's public data.
  const sp = new URL(request.url).searchParams;
  if (process.env.VERCEL_ENV === 'preview' && (sp.get('debug') || sp.get('task'))) return true;
  const secret = process.env.CRON_SECRET;
  if (secret) return request.headers.get('authorization') === `Bearer ${secret}`;
  return (request.headers.get('user-agent') || '').startsWith('vercel-cron/');
}

export async function GET(request) {
  if (!authorized(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const url = new URL(request.url);
  const debug = url.searchParams.get('debug') === '1';
  const force = url.searchParams.get('force') === '1';

  // History tasks (backfill in slices; all writes are idempotent upserts):
  //   ?task=status | monthly&year=2015 | rechain | daily&offset=0&limit=25
  const task = url.searchParams.get('task');
  if (task) {
    if (!hasHistoryDb()) return Response.json({ ok: false, error: 'history database env vars not set on this deployment' }, { status: 503 });
    try {
      if (task === 'status') return Response.json({ ok: true, ...(await getNseHistoryStatus()) });
      if (task === 'monthly') return Response.json({ ok: true, ...(await loadMonthlyYear(Number(url.searchParams.get('year')))) });
      if (task === 'verify') {
        const ym = url.searchParams.get('month'); // e.g. 2026-11
        const [y, m] = ym ? ym.split('-').map(Number) : [null, null];
        return Response.json({ ok: true, ...(await verifyMonth(y, m != null ? m - 1 : null)) });
      }
      if (task === 'rechain') return Response.json({ ok: true, ...(await rechainMonthly()) });
      if (task === 'daily') {
        const offset = Number(url.searchParams.get('offset')) || 0;
        const limit = Math.min(Number(url.searchParams.get('limit')) || 25, 40);
        return Response.json({ ok: true, ...(await loadDailyBatch(offset, limit)) });
      }
      return Response.json({ ok: false, error: `unknown task ${task}` }, { status: 400 });
    } catch (err) {
      return Response.json({ ok: false, error: err.message }, { status: 502 });
    }
  }

  // ?debug=pdfs&from=2015&samples=2019-03|2022-06 — monthly PDF coverage.
  if (url.searchParams.get('debug') === 'pdfs') {
    const fromYear = Number(url.searchParams.get('from')) || 2015;
    const sampleMonths = (url.searchParams.get('samples') || '').split('|').filter(Boolean).slice(0, 4);
    return Response.json({ ok: true, ...(await probeMonthlyDashboards({ fromYear, sampleMonths })) });
  }

  // ?debug=chain&year=2024 — chained 1M TRI vs the PDF's own 1Y.
  if (url.searchParams.get('debug') === 'chain') {
    const years = (url.searchParams.get('year') || '2024').split('|').slice(0, 2).map(Number);
    const out = [];
    for (const y of years) out.push(...(await probeMonthlyChain(y)));
    return Response.json({ ok: true, chain: out });
  }

  // ?debug=history&index=Nifty%2050 — how much daily history NSE holds.
  if (url.searchParams.get('debug') === 'history') {
    const names = (url.searchParams.get('index') || 'Nifty 50').split('|').slice(0, 4);
    const out = [];
    for (const n of names) out.push(await probeIndexHistory(n));
    return Response.json({ ok: true, history: out });
  }

  try {
    const existing = await getNseDaily().catch(() => null);
    const lastSync = existing && !existing.live ? Date.parse(existing.syncedAt) : 0;
    if (!force && !debug && lastSync && Date.now() - lastSync < MIN_GAP_MS) {
      return Response.json({ skipped: true, reason: 'synced within the last hour', asOf: existing.asOf });
    }

    // Only fetch per-index returns for the NSE equity indices /indices shows
    // (hybrid indices aren't in NSE's daily equity file).
    const monthly = await getNseIndexData().catch(() => null);
    const wantedNames = (monthly?.indices || [])
      .filter((r) => r.cat !== 'hybrid')
      .map((r) => r.name);

    const summary = await syncNseDaily({ wantedNames, debug });
    if (hasHistoryDb() && !debug) {
      summary.monthly = await appendLatestMonth().catch((err) => ({ error: err.message }));
    }
    console.log('[cron/nse-daily]', JSON.stringify({ ...summary, rawSnapshotSample: undefined, rawPerformanceSample: undefined }));
    return Response.json({ ok: true, ...summary });
  } catch (err) {
    console.error('[cron/nse-daily] failed:', err.message);
    return Response.json({ ok: false, error: err.message }, { status: 502 });
  }
}

/**
 * app/api/pms-screener-spotlight/route.js
 *
 * GET /api/pms-screener-spotlight?strategy=Equity
 *
 * Pro-gated: the "most consistently Top-Quartile" strategy pick for the
 * given category, read from scripts/compute_preferred_pms.js's
 * insights.byCategory (see that file's groupInsightsByCategory). Same
 * isPro pattern as app/api/pms-detail/[id]/route.js -- a genuinely smaller
 * payload for non-Pro callers (no `spotlight` key at all), not
 * client-side-hidden data.
 */

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getUserPlan } from '@/lib/plan';
import { getPreferredStrategies } from '@/lib/pmsPreferredCache';

export const dynamic = 'force-dynamic';

const STRATEGIES = ['Equity', 'Debt', 'Multi Asset', 'Hybrid'];

// Same fallback order as app/pms-preferred/page.jsx's resolveSpotlight:
// most-consistent Top-Quartile record first, then best disclosed Sharpe,
// then best 1-year alpha -- only reached when a category has qualifying
// strategies but none with usable quartile history yet.
function resolveSpotlight(strategies, categoryInsights) {
  if (!categoryInsights) return null;
  const byConsistency = categoryInsights.mostConsistent;
  const bySharpe = categoryInsights.bestSharpe;
  const byAlpha = categoryInsights.bestAlpha;
  const pick = byConsistency || bySharpe || byAlpha;
  if (!pick?.iaid) return null;
  const strategy = strategies.find((s) => s.iaid === pick.iaid);
  if (!strategy) return null;
  const metric = byConsistency ? 'consistency' : bySharpe ? 'sharpe' : 'alpha';
  return { strategy, metric, pick };
}

export async function GET(request) {
  const url = new URL(request.url);
  const strategyParam = url.searchParams.get('strategy') || 'Equity';
  const category = STRATEGIES.includes(strategyParam) ? strategyParam : 'Equity';

  const session = await auth();
  const isPro = Boolean(
    session?.user?.role === 'admin' ||
    session?.user?.plan === 'pro' ||
    session?.user?.plan === 'pro_lifetime' ||
    session?.user?.plan === 'lifetime' ||
    session?.user?.isPro ||
    (session?.user?.id && (await getUserPlan(session.user.id)) === 'pro')
  );

  if (!isPro) {
    return NextResponse.json(
      { isPro: false, category },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const doc = await getPreferredStrategies().catch(() => null);
  const strategies = doc?.strategies || [];
  const categoryInsights = doc?.insights?.byCategory?.[category] || null;
  const spotlight = resolveSpotlight(strategies, categoryInsights);

  return NextResponse.json(
    { isPro: true, category, asOnMonth: doc?.asOnMonth || null, spotlight },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

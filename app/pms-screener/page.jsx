'use client';
/**
 * app/pms-screener/page.jsx
 *
 * Changes from original:
 *  1. URL state — strategy and search query are reflected in URL params
 *     (?strategy=Debt, ?q=mirae). Enables the SearchAction schema, shareable
 *     filtered links, and browser back/forward support.
 *
 *  2. Dynamic data month — uses getLatestPmsDataDate() instead of hardcoded
 *     "2026-2-28". Today is April 13 → March 2026 data is fetched correctly.
 *
 *  3. FAQ section — rendered HTML matching the FAQPage JSON-LD in layout.jsx.
 *     Collapsible accordion. Google needs matching HTML to award rich snippets.
 *
 *  NOTE: useSearchParams requires this page to be wrapped in <Suspense>.
 *  The existing loading.jsx acts as the fallback. If Next.js build warns about
 *  static rendering, wrap the export in <Suspense fallback={<Loading />}>.
 */

import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useSession, signIn } from 'next-auth/react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { PMSCompareBar, PMSCompareModal } from './PMSCompare';
import { getPmsDataMonths } from '@/lib/pmsDate';
import { PMS_FAQ } from '@/lib/pmsFaq';
import ProviderAvatar from '@/components/ProviderAvatar';
import { getPMSLogo } from '@/lib/providerLogos';
import { startCheckout } from '@/lib/checkoutClient';
import './pms-screener.css';

// ── Constants ─────────────────────────────────────────────────────────────
const PAGE_SIZE_OPTIONS = [15, 25, 50];
const AUM_THRESHOLD = { Equity: 50, Debt: 10, 'Multi Asset': 10, Hybrid: 10 };
const STRATEGIES = ['Equity', 'Debt', 'Multi Asset', 'Hybrid'];
const MAX_COMPARE = 3;

// Return-period columns in display order. AUM/1M/3M/6M/1Y/3Y are always
// visible; the rest are opt-in via checkboxes in the advanced filters panel.
const RETURN_COLUMNS = [
    { key: 'ret1M',        label: '1M',        optional: false },
    { key: 'ret3M',        label: '3M',        optional: false },
    { key: 'ret6M',        label: '6M',        optional: false },
    { key: 'ret1Y',        label: '1Y',        optional: false },
    { key: 'ret2Y',        label: '2Y',        optional: true },
    { key: 'ret3Y',        label: '3Y',        optional: false },
    { key: 'ret4Y',        label: '4Y',        optional: true },
    { key: 'ret5Y',        label: '5Y',        optional: true },
    { key: 'retInception', label: 'Inception', optional: true },
];
const OPTIONAL_RETURN_COLUMNS = RETURN_COLUMNS.filter(c => c.optional);

// Wealth Creation Simulation's three "stops" — 1Y/3Y/5Y are already on every
// fund via the bulk /api/pms-data scrape, so this needs no extra fetch.
const WEALTH_STOPS = [
    { key: 'ret1Y', label: '1Y', years: 1 },
    { key: 'ret3Y', label: '3Y', years: 3 },
    { key: 'ret5Y', label: '5Y', years: 5 },
];

// Broad-market TRI benchmarks shown for reference (live from /api/index-dashboard).
// APMI doesn't attribute one "correct" benchmark per PMS category, so these are
// shown as general reference points rather than a pass/fail comparison.
const BENCHMARK_NAMES = ['NIFTY 50', 'Nifty 500', 'Nifty Smallcap 250', 'Nifty Midcap 150'];

// PMS_FAQ is imported from lib/pmsFaq.js — single source of truth for HTML accordion + JSON-LD.

// ── Helpers ───────────────────────────────────────────────────────────────
function getReturnClass(v) {
    if (v === null || v === undefined) return 'ret-neu';
    if (v >= 30) return 'ret-fire';
    if (v >= 15) return 'ret-pos';
    if (v >= 0) return 'ret-neu';
    if (v >= -5) return 'ret-warn';
    return 'ret-neg';
}
function fmtRet(v) {
    if (v === null || v === undefined) return '—';
    return (v > 0 ? '+' : '') + v + '%';
}
function fmtAum(v) {
    // Undisclosed AUM is a different fact than "no data for this period"
    // (fmtRet's '—') -- worth its own label so a null-AUM row next to real
    // AUM peers doesn't just look like broken data.
    if (v === null || v === undefined) return 'AUM N/D';
    if (v >= 10000) return '₹' + (v / 1000).toFixed(1) + 'K Cr';
    return '₹' + v.toLocaleString('en-IN') + ' Cr';
}

// All return periods (1M..Inception) null-or-zero, AND no disclosed AUM --
// APMI's own placeholder shape for a listing that's stopped reporting or
// never went live (a real strategy cannot compound to exactly 0.00% from
// inception). Verified live against real APMI data before writing this --
// see docs/superpowers/specs -- this is not a guess.
const RETURN_KEYS = ['ret1M', 'ret3M', 'ret6M', 'ret1Y', 'ret2Y', 'ret3Y', 'ret4Y', 'ret5Y', 'retInception'];
function isZombie(d) {
    if (d.aum != null) return false;
    return RETURN_KEYS.every(k => d[k] === null || d[k] === undefined || d[k] === 0);
}

// Strips a trailing version-ish marker ("V2", "Series II", a lone trailing
// number, "2.0"...) so near-duplicate strategy names from the same manager
// (e.g. "India Opportunity Portfolio Strategy" / "...Strategy - V2") group
// together. Used only to FLAG possible superseded/duplicate listings for a
// human to judge -- never to auto-hide (some "clusters" are genuinely
// distinct bespoke portfolios that happen to share a numbering convention,
// e.g. a manager's "Customised Portfolio Approach 12/13/14/15/16").
function stripVersionSuffix(name) {
    return (name || '').replace(/\s*-?\s*(V\d+|Series\s*[IVX0-9]+|II|III|IV|V\d|2\.0|\d+)\s*$/i, '').trim();
}
// `ret` is an ANNUALIZED (CAGR) rate — APMI's TWRR for periods beyond 1 year
// is per-year, not a one-time total — so growth must compound over `years`,
// not just apply the percentage once. (For years=1 this is identical to a
// flat multiply, which is why a 1-year-only bug here would look "correct.")
function fmtWealth(ret, years = 1) {
    if (ret === null || ret === undefined) return { value: '—', gain: '—', isPos: true };
    const val = 5000000 * Math.pow(1 + ret / 100, years);
    const gain = val - 5000000;
    return {
        value: '₹' + Math.round(val).toLocaleString('en-IN'),
        gain: (gain >= 0 ? '+' : '') + '₹' + Math.abs(Math.round(gain)).toLocaleString('en-IN'),
        isPos: gain >= 0,
    };
}
function initials(name) {
    return (name || '').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

// ── Collapsible FAQ item ──────────────────────────────────────────────────
function PMSFaqItem({ question, answer }) {
    const [open, setOpen] = useState(false);
    return (
        <div
            className={`pms-faq-item${open ? ' open' : ''}`}
        >
            <button
                className="pms-faq-q"
                onClick={() => setOpen(o => !o)}
                aria-expanded={open}
            >
                {question}
                <span className="pms-faq-icon" aria-hidden="true">{open ? '−' : '+'}</span>
            </button>
            <div
                className="pms-faq-a"
                hidden={!open}
            >
                <p>{answer}</p>
            </div>
        </div>
    );
}

// ── Sort header — defined outside the component so React doesn't treat
// it as a new component type on every render (which causes re-mounts).
function ThSort({ col, label, left, highlight, sortCol, sortDir, onSort }) {
    return (
        <th
            onClick={() => onSort(col)}
            className={sortCol === col ? 'col-active' : ''}
            style={{ ...(left ? { textAlign: 'left' } : {}), ...(highlight ? { color: 'var(--g2)' } : {}) }}
        >
            {label} <span className="sort-icon">{sortCol === col ? (sortDir === -1 ? '▼' : '▲') : '⇅'}</span>
        </th>
    );
}

// ── Inner component — uses useSearchParams so it must sit inside <Suspense> ──
function PMSScreenerInner() {
    // ── URL state (SEO: strategy + search reflected in URL) ──────────────
    const searchParams = useSearchParams();
    const router = useRouter();
    const { data: session } = useSession();

    // Compute both data months once — latest (may be partial) and prev (settled)
    const dataMonths = useMemo(() => getPmsDataMonths(), []);

    // Read strategy from URL (?strategy=Debt); validate against known list
    const urlStrategy = searchParams.get('strategy');
    const [strategy, setStrategyState] = useState(
        () => STRATEGIES.includes(urlStrategy) ? urlStrategy : 'Equity'
    );

    // Read search from URL (?q=mirae)
    const [search, setSearch] = useState(() => searchParams.get('q') || '');

    /** Update strategy + URL param; reset search when switching category */
    function setStrategy(s) {
        setStrategyState(s);
        setSearch('');
        const params = new URLSearchParams(searchParams.toString());
        s === 'Equity' ? params.delete('strategy') : params.set('strategy', s);
        params.delete('q');
        // params.size is not supported in all browsers; use params.toString() instead
        router.replace(`/pms-screener${params.toString() ? '?' + params : ''}`, { scroll: false });
    }

    /** Update search + URL param */
    function handleSearchChange(q) {
        setSearch(q);
        const params = new URLSearchParams(searchParams.toString());
        q ? params.set('q', q) : params.delete('q');
        router.replace(`/pms-screener${params.toString() ? '?' + params : ''}`, { scroll: false });
    }

    // ── Local UI state ────────────────────────────────────────────────────
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [selected, setSelected] = useState(null);
    const [providerFilter, setProviderFilter] = useState('');
    const [viewMode, setViewMode] = useState('table');
    const [sortCol, setSortCol] = useState('ret1Y');
    const [sortDir, setSortDir] = useState(-1);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(15);
    const [showSmallAum, setShowSmallAum] = useState(false);
    const [compareList, setCompareList] = useState([]);
    const [showCompare, setShowCompare] = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [extraCols, setExtraCols] = useState(() => new Set());
    const [benchmarks, setBenchmarks] = useState(null);
    const [drawerBenchmark, setDrawerBenchmark] = useState({ loading: false, value: null });
    const [drawerQuartile, setDrawerQuartile] = useState({ loading: false, ret7Y: null, ret10Y: null });
    const [toast, setToast] = useState('');
    const [spotlight, setSpotlight] = useState({ loading: true, isPro: false, data: null });
    const [upgradeLoading, setUpgradeLoading] = useState(false);
    const [upgradeErr, setUpgradeErr] = useState('');

    async function handleUpgrade() {
        if (!session?.user) { signIn(); return; }
        setUpgradeLoading(true);
        setUpgradeErr('');
        try {
            await startCheckout({
                plan: 'annual',
                session,
                onSuccess() { window.location.reload(); },
                onDismiss() { setUpgradeLoading(false); },
            });
        } catch (e) {
            setUpgradeErr(e.message);
            setUpgradeLoading(false);
        }
    }

    function flashToast(msg) {
        setToast(msg);
        setTimeout(() => setToast(''), 2400);
    }

    /** Copies the current filtered view's URL (strategy + search already sync to it). */
    async function handleCopyLink() {
        const url = window.location.href;
        // navigator.clipboard.writeText can hang indefinitely rather than
        // reject -- e.g. a permission prompt that never resolves, or some
        // browser/extension policies -- which would otherwise leave the
        // button looking completely unresponsive forever. Race it against a
        // timeout so the user always gets feedback either way.
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000));
        try {
            await Promise.race([navigator.clipboard.writeText(url), timeout]);
            flashToast('Link copied to clipboard');
        } catch {
            flashToast('Copy failed — select the address bar manually');
        }
    }

    /** Exports the currently filtered (not just the current page) rows as CSV. */
    function handleExportCsv() {
        if (!filtered.length) return;
        const cols = [
            { key: 'strategyName', label: 'Strategy' },
            { key: 'portfolioManager', label: 'Manager' },
            { key: 'aum', label: 'AUM (Cr)' },
            ...RETURN_COLUMNS.map(c => ({ key: c.key, label: c.label })),
        ];
        const esc = v => {
            const s = v === null || v === undefined ? '' : String(v);
            return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        };
        const lines = [
            cols.map(c => esc(c.label)).join(','),
            ...filtered.map(d => cols.map(c => esc(d[c.key])).join(',')),
        ];
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pms-screener-${strategy.toLowerCase().replace(/\s+/g, '-')}-${dataMonths.latest.isoYearMonth}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        flashToast(`Exported ${filtered.length} strategies`);
    }

    function toggleExtraCol(key) {
        setExtraCols(prev => {
            const next = new Set(prev);
            next.has(key) ? next.delete(key) : next.add(key);
            return next;
        });
    }

    // Advanced filter state
    const [aumTier, setAumTier] = useState('all');
    const [minAumFilter, setMinAumFilter] = useState('');
    const [maxAumFilter, setMaxAumFilter] = useState('');
    const [minRet, setMinRet] = useState('');
    const [retPeriod, setRetPeriod] = useState('ret1Y');

    // ── Compare helpers ───────────────────────────────────────────────────
    const toggleCompare = useCallback((fund, e) => {
        e.stopPropagation();
        setCompareList(prev => {
            const already = prev.find(f => f.id === fund.id);
            if (already) return prev.filter(f => f.id !== fund.id);
            if (prev.length >= MAX_COMPARE) return prev;
            return [...prev, fund];
        });
    }, []);
    const isComparing = useCallback(id => compareList.some(f => f.id === id), [compareList]);
    const removeFromCompare = useCallback(id => setCompareList(prev => prev.filter(f => f.id !== id)), []);
    const clearCompare = useCallback(() => setCompareList([]), []);

    // ── Data fetch ────────────────────────────────────────────────────────
    // Fetches both months in parallel, then merges: each strategy uses its
    // most recently available data. Strategies missing from the latest month
    // fall back to the previous month and are tagged dataMonth='prev'.
    const fetchData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const post = (m, isPartial) => fetch('/api/pms-data', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    strategy,
                    month   : String(m.month),
                    year    : String(m.year),
                    asOnDate: m.asOnDate,
                    isReportingWindow: isPartial,
                }),
            });

            const [latestRes, prevRes] = await Promise.all([
                post(dataMonths.latest, true),  // latest month — short cache, data still coming in
                post(dataMonths.prev,   false), // prev month   — settled, 30-day cache
            ]);

            const [latestJson, prevJson] = await Promise.all([
                latestRes.json(), prevRes.json(),
            ]);

            if (latestJson.status !== 'success') throw new Error(latestJson.message || 'API error');
            if (prevJson.status   !== 'success') throw new Error(prevJson.message   || 'API error');

            // Build lookup of strategies already present in latest month
            const latestKeys = new Set(
                latestJson.data.map(d => `${d.portfolioManager}|||${d.strategyName}`)
            );

            // Merge: latest-month rows first, then prev-month rows not yet in latest
            const merged = [
                ...latestJson.data.map(d => ({ ...d, dataMonth: 'latest' })),
                ...prevJson.data
                    .filter(d => !latestKeys.has(`${d.portfolioManager}|||${d.strategyName}`))
                    .map(d => ({ ...d, dataMonth: 'prev' })),
            ];

            setData(merged);
        } catch (e) {
            setError(e.message);
        }
        setLoading(false);
    }, [strategy, dataMonths]);

    // ── Effects ───────────────────────────────────────────────────────────
    useEffect(() => {
        setPage(1);
        setProviderFilter('');
        fetchData();
    }, [fetchData]);

    useEffect(() => {
        setPage(1);
    }, [search, providerFilter, sortCol, sortDir, showSmallAum, aumTier, minAumFilter, maxAumFilter, minRet, retPeriod]);

    // Auto-toggle showSmallAum when advanced filters are active
    useEffect(() => {
        const hasAdvanced = aumTier !== 'all' || minAumFilter !== '' || maxAumFilter !== '' || minRet !== '';
        setShowSmallAum(hasAdvanced);
    }, [aumTier, minAumFilter, maxAumFilter, minRet]);

    // ── Spotlight — Pro-gated "most consistent Top-Quartile" pick for the
    // active category, re-fetched whenever the strategy tab changes. The
    // route itself decides isPro (session + plan, server-side) and omits
    // `spotlight` entirely for non-Pro callers -- never fetched then hidden.
    useEffect(() => {
        let cancelled = false;
        setSpotlight(s => ({ ...s, loading: true }));
        fetch(`/api/pms-screener-spotlight?strategy=${encodeURIComponent(strategy)}`)
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                setSpotlight({ loading: false, isPro: !!json.isPro, data: json });
            })
            .catch(() => {
                if (cancelled) return;
                setSpotlight({ loading: false, isPro: false, data: null });
            });
        return () => { cancelled = true; };
    }, [strategy]);

    // ── Benchmark data — live TRI returns, fetched once (not per-strategy) ──
    useEffect(() => {
        fetch('/api/index-dashboard')
            .then(r => r.json())
            .then(json => {
                if (!json?.indices) return;
                const found = BENCHMARK_NAMES
                    .map(name => {
                        const idx = json.indices.find(i => i.name.toLowerCase() === name.toLowerCase());
                        return idx ? { name, r1y: idx.returns.r1y, r3y: idx.returns.r3y, r5y: idx.returns.r5y } : null;
                    })
                    .filter(Boolean);
                setBenchmarks(found.length ? found : null);
            })
            .catch(() => setBenchmarks(null));
    }, []);

    // ── Drawer: per-strategy benchmark — lazy-fetched only when the drawer
    // opens for that strategy (each one is a separate APMI request, unlike
    // the bulk /api/pms-data table, so we don't fetch these upfront). Cached
    // server-side per IAID, so re-opening the same strategy is instant.
    useEffect(() => {
        if (!selected?.apmiLink) {
            setDrawerBenchmark({ loading: false, value: null });
            return;
        }
        let iaid;
        try {
            iaid = new URL(selected.apmiLink).searchParams.get('IAID');
        } catch {
            iaid = null;
        }
        if (!iaid) {
            setDrawerBenchmark({ loading: false, value: null });
            return;
        }
        let cancelled = false;
        setDrawerBenchmark({ loading: true, value: null });
        fetch(`/api/pms-benchmark?iaid=${encodeURIComponent(iaid)}`)
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                setDrawerBenchmark({ loading: false, value: json.status === 'success' ? json.benchmark : null });
            })
            .catch(() => { if (!cancelled) setDrawerBenchmark({ loading: false, value: null }); });
        return () => { cancelled = true; };
    }, [selected]);

    // 7Y/10Y aren't on `selected` (the bulk /api/pms-data scrape only goes to
    // 5Y + Inception) — fetch them from the same quartile endpoint the
    // Compare modal uses, lazily, only when a fund's drawer is open. Mirrors
    // the drawerBenchmark effect above: fetch-on-select, not fetch-for-every-row.
    useEffect(() => {
        if (!selected?.apmiLink || !selected?.portfolioManager) {
            setDrawerQuartile({ loading: false, ret7Y: null, ret10Y: null });
            return;
        }
        let iaid;
        try {
            iaid = new URL(selected.apmiLink).searchParams.get('IAID');
        } catch {
            iaid = null;
        }
        if (!iaid) {
            setDrawerQuartile({ loading: false, ret7Y: null, ret10Y: null });
            return;
        }
        let cancelled = false;
        setDrawerQuartile({ loading: true, ret7Y: null, ret10Y: null });
        const monthInfo = selected.dataMonth === 'prev' ? dataMonths.prev : dataMonths.latest;
        const params = new URLSearchParams({
            iaid,
            provider: selected.portfolioManager,
            strategy,
            year: String(monthInfo.year),
            month: String(monthInfo.month),
        });
        fetch(`/api/pms-quartile?${params}`)
            .then(r => r.json())
            .then(json => {
                if (cancelled) return;
                const rows = json.status === 'success' ? json.data : null;
                const find = (period) => rows?.find(r => r.period === period)?.iaTwrr ?? null;
                setDrawerQuartile({ loading: false, ret7Y: find('7Y'), ret10Y: find('10Y') });
            })
            .catch(() => { if (!cancelled) setDrawerQuartile({ loading: false, ret7Y: null, ret10Y: null }); });
        return () => { cancelled = true; };
    }, [selected, dataMonths, strategy]);

    // ── Sort ──────────────────────────────────────────────────────────────
    function handleSort(col) {
        if (sortCol === col) setSortDir(d => d * -1);
        else { setSortCol(col); setSortDir(-1); }
    }

    // ── AUM provider filter ───────────────────────────────────────────────
    const smallAumProviders = useMemo(() => {
        const threshold = AUM_THRESHOLD[strategy] ?? 50;
        const providerMap = {};
        data.forEach(d => {
            if (!providerMap[d.portfolioManager]) providerMap[d.portfolioManager] = [];
            providerMap[d.portfolioManager].push(d.aum ?? 0);
        });
        const small = new Set();
        Object.entries(providerMap).forEach(([mgr, aums]) => {
            if (aums.every(a => a < threshold)) small.add(mgr);
        });
        return small;
    }, [data, strategy]);

    const providers = useMemo(() => {
        const visible = showSmallAum ? data : data.filter(d => !smallAumProviders.has(d.portfolioManager) && !isZombie(d));
        return [...new Set(visible.map(d => d.portfolioManager))].sort();
    }, [data, smallAumProviders, showSmallAum]);

    // ── Near-duplicate / versioned strategy names from the same manager ────
    // Informational only -- NEVER used to hide anything (see stripVersionSuffix's
    // comment: some clusters are genuinely distinct bespoke portfolios, not
    // superseded versions of one strategy, and we can't always tell which).
    // Computed from the full raw `data` (not `filtered`) so a hidden zombie
    // sibling still counts toward flagging its visible sibling as the
    // probable current version.
    const versionClusters = useMemo(() => {
        const groups = new Map(); // "manager|||strippedBase" -> rows
        data.forEach(d => {
            const key = d.portfolioManager + '|||' + stripVersionSuffix(d.strategyName);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(d);
        });
        const byKey = new Map(); // "manager|||strategyName" -> { siblings, possiblySuperseded }
        groups.forEach(rows => {
            if (rows.length < 2) return;
            const maxNonNullPeriods = Math.max(...rows.map(r => RETURN_KEYS.filter(k => r[k] != null).length));
            const hasLatestSibling = rows.some(r => r.dataMonth === 'latest');
            rows.forEach(r => {
                const ownNonNullPeriods = RETURN_KEYS.filter(k => r[k] != null).length;
                // A cluster member reads as probably-superseded when it's a
                // zombie itself, stuck on last month's data while a sibling
                // already has this month's, or reports fewer horizons than
                // its most-complete sibling -- all signs of a listing that
                // stopped updating once a successor took over.
                const possiblySuperseded = isZombie(r)
                    || (hasLatestSibling && r.dataMonth === 'prev')
                    || ownNonNullPeriods < maxNonNullPeriods;
                byKey.set(r.portfolioManager + '|||' + r.strategyName, {
                    siblings: rows.filter(x => x !== r),
                    possiblySuperseded,
                });
            });
        });
        return byKey;
    }, [data]);
    const clusterFor = fund => versionClusters.get(fund.portfolioManager + '|||' + fund.strategyName) || null;

    // ── Filtered + sorted data ────────────────────────────────────────────
    const filtered = useMemo(() => {
        let arr = [...data];

        // "Filtered" (default) view hides two different kinds of noise under
        // one toggle, same as before: whole providers too small to matter
        // (smallAumProviders), and individual zombie listings -- a strategy
        // with no real performance data at all, regardless of how big its
        // provider is (see isZombie's comment for why this is a data-shape
        // fact, not a threshold guess).
        if (!showSmallAum) arr = arr.filter(d => !smallAumProviders.has(d.portfolioManager) && !isZombie(d));
        if (providerFilter) arr = arr.filter(d => d.portfolioManager === providerFilter);

        if (search.trim()) {
            const q = search.toLowerCase();
            arr = arr.filter(d =>
                (d.strategyName || '').toLowerCase().includes(q) ||
                (d.portfolioManager || '').toLowerCase().includes(q)
            );
        }

        if (aumTier !== 'all') {
            // Undisclosed AUM (null) is "unknown", not "confirmed zero" -- a
            // ?? 0 fallback here used to silently pull every undisclosed-AUM
            // row into whichever tier includes 0 (e.g. "<100Cr"), regardless
            // of whether that's actually true. Exclude them from AUM-tier
            // filtering entirely instead of guessing.
            arr = arr.filter(d => d.aum != null);
            const aum = d => d.aum;
            if (aumTier === '<100') arr = arr.filter(d => aum(d) < 100);
            else if (aumTier === '100-500') arr = arr.filter(d => aum(d) >= 100 && aum(d) < 500);
            else if (aumTier === '500-2000') arr = arr.filter(d => aum(d) >= 500 && aum(d) < 2000);
            else if (aumTier === '>2000') arr = arr.filter(d => aum(d) >= 2000);
            else if (aumTier === 'custom') {
                const min = parseFloat(minAumFilter) || 0;
                const max = parseFloat(maxAumFilter) || Infinity;
                arr = arr.filter(d => aum(d) >= min && aum(d) <= max);
            }
        }

        if (minRet !== '') {
            const threshold = parseFloat(minRet);
            if (!isNaN(threshold)) arr = arr.filter(d => (d[retPeriod] ?? -Infinity) >= threshold);
        }

        arr.sort((a, b) => {
            const av = a[sortCol];
            const bv = b[sortCol];
            // Missing values always sort last, regardless of direction — a -Infinity/0
            // fallback would flip which end they land on depending on sortDir, making
            // no-data funds look like top performers in the default (▼) view.
            const aMissing = av === null || av === undefined || av === '';
            const bMissing = bv === null || bv === undefined || bv === '';
            if (aMissing && bMissing) return 0;
            if (aMissing) return 1;
            if (bMissing) return -1;
            return typeof av === 'string' ? sortDir * av.localeCompare(bv) : sortDir * (av - bv);
        });

        return arr;
    }, [data, search, providerFilter, sortCol, sortDir, showSmallAum, smallAumProviders, strategy, aumTier, minAumFilter, maxAumFilter, minRet, retPeriod]);

    const totalPages = Math.ceil(filtered.length / pageSize);
    const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

    // ── Stats strip ───────────────────────────────────────────────────────
    const stats = useMemo(() => {
        if (!data.length) return null;
        const visible = showSmallAum ? data : data.filter(d => !smallAumProviders.has(d.portfolioManager) && !isZombie(d));
        const valid1Y = visible.filter(d => d.ret1Y !== null);
        const avg1Y = valid1Y.length ? (valid1Y.reduce((s, d) => s + d.ret1Y, 0) / valid1Y.length).toFixed(1) : null;
        const totalAum = visible.reduce((s, d) => s + (d.aum ?? 0), 0);
        const latestCount = visible.filter(d => d.dataMonth === 'latest').length;
        return {
            count: visible.length,
            total: data.length,
            avg1Y,
            totalAum,
            hiddenCount: data.length - visible.length,
            latestCount,
            prevCount: visible.length - latestCount,
        };
    }, [data, showSmallAum, smallAumProviders]);

    const topByPeriod = useMemo(() => {
        const rank = field => [...filtered].filter(d => d[field] !== null).sort((a, b) => b[field] - a[field]).slice(0, 3);
        return { ret1Y: rank('ret1Y'), ret3Y: rank('ret3Y'), ret5Y: rank('ret5Y') };
    }, [filtered]);

    const maxAum = useMemo(() => Math.max(...filtered.map(d => d.aum ?? 0), 1), [filtered]);

    // ── Table column visibility ──────────────────────────────────────────
    const visibleReturnCols = useMemo(() =>
        RETURN_COLUMNS.filter(c => !c.optional || extraCols.has(c.key)),
        [extraCols]
    );

    // ── Drawer ret periods ────────────────────────────────────────────────
    const retPeriods = selected ? [
        { label: '1M', val: selected.ret1M },
        { label: '3M', val: selected.ret3M },
        { label: '6M', val: selected.ret6M },
        { label: '1 Year', val: selected.ret1Y },
        { label: '2 Years', val: selected.ret2Y },
        { label: '3 Years', val: selected.ret3Y },
        { label: '5 Years', val: selected.ret5Y },
        { label: '7 Years', val: drawerQuartile.ret7Y },
        { label: '10 Years', val: drawerQuartile.ret10Y },
        { label: 'Inception', val: selected.retInception },
    // Use != null (loose) to also exclude undefined coming from missing API fields
    ].filter(r => r.val != null) : [];

    const maxAbsRet = retPeriods.length ? Math.max(...retPeriods.map(r => Math.abs(r.val)), 1) : 1;

    // ── Pagination ────────────────────────────────────────────────────────
    function getPageNums() {
        const nums = []; const delta = 2;
        for (let i = Math.max(1, page - delta); i <= Math.min(totalPages, page + delta); i++) nums.push(i);
        return nums;
    }

    // ThSort is now defined outside this component (above) to prevent re-mounts.

    // ── Render ────────────────────────────────────────────────────────────
    return (
        <>
            <main
                className="container"
                id="pms-screener-main"
                aria-label="PMS Screener — Portfolio Management Services Analytics"
            >
                <Navbar activePage="pms-screener" />

                {/* ── Page Header ── */}
                <div className="page-header">
                    <div className="page-eyebrow">
                        <div className="live-dot"></div>
                        <span className="page-eyebrow-text">APMI Official Data · {dataMonths.latest.shortLabel} / {dataMonths.prev.shortLabel} · Per strategy</span>
                    </div>
                    <h1 className="page-title">PMS <span>Screener</span></h1>
                    <p className="page-subtitle">
                        Institutional-grade analytics for Portfolio Management Services — compare {strategy} strategies
                        across all time horizons, assess manager track records, and shortlist portfolios for wealth allocation.
                        {' '}See our <a href="/pms-preferred">Abundance Preferred PMS</a> list — strategies that are Top Quartile
                        vs APMI peers, with extracted holdings and cross-strategy insights.
                    </p>
                </div>

                {/* ── Strategy Tabs (URL-backed) ── */}
                <nav className="controls-bar" style={{ marginBottom: '20px' }} aria-label="PMS Strategy Category Filter">
                    {STRATEGIES.map(s => (
                        <button
                            key={s}
                            onClick={() => setStrategy(s)}
                            className={`cat-btn ${strategy === s ? 'active' : ''}`}
                            aria-pressed={strategy === s}
                        >
                            {s}
                        </button>
                    ))}
                </nav>

                {/* ── Summary Stats ── */}
                {!loading && !error && stats && (
                    <div className="pms-stat-bar">
                        <div className="pms-stat-seg">
                            <div className="pss-label">Strategies Shown</div>
                            <div className="pss-val">{stats.count}</div>
                            <div className="pss-sub">of {stats.total} total · {strategy}</div>
                        </div>
                        <div className="pms-stat-seg">
                            <div className="pss-label">Avg 1Y Return</div>
                            <div className="pss-val" style={{ color: parseFloat(stats.avg1Y) >= 0 ? 'var(--g1)' : 'var(--neg)' }}>
                                {stats.avg1Y ? `${stats.avg1Y}%` : '—'}
                            </div>
                            <div className="pss-sub">Across visible strategies</div>
                        </div>
                        <div className="pms-stat-seg">
                            <div className="pss-label">Combined AUM</div>
                            <div className="pss-val">{fmtAum(stats.totalAum)}</div>
                            <div className="pss-sub">Under management</div>
                        </div>
                        <div className="pms-stat-seg">
                            <div className="pss-label">Data Coverage</div>
                            <div className="pss-val">
                                {stats.latestCount} <span style={{ fontSize: '.65rem', color: 'var(--pms-muted)', fontWeight: 400 }}>/ {stats.prevCount}</span>
                            </div>
                            <div className="pss-sub">{dataMonths.latest.shortLabel} / {dataMonths.prev.shortLabel} reporting</div>
                        </div>
                    </div>
                )}

                {/* ── Mixed reporting-month note ── */}
                {!loading && !error && stats?.prevCount > 0 && (
                    <div className="pms-month-note">
                        ⓘ {stats.prevCount} of {stats.count} visible strategies haven't reported {dataMonths.latest.shortLabel} yet and are shown with their {dataMonths.prev.shortLabel} figures instead (marked <span className="pms-month-badge" style={{ position: 'static', display: 'inline-flex' }}>{dataMonths.prev.shortLabel}</span>) — comparisons across a mixed month aren't fully apples-to-apples until reporting catches up.
                    </div>
                )}

                {/* ── Benchmark reference panel — live TRI data, no pass/fail framing ── */}
                {!loading && !error && benchmarks && (
                    <div style={{ marginBottom: '20px' }}>
                        <div className="pms-bench-head">Broad Market TRI · 3Y &amp; 5Y are CAGR</div>
                        <div className="pms-bench-grid">
                            {benchmarks.map(b => (
                                <div key={b.name} className="pms-bench-card">
                                    <div className="pms-bench-name">{b.name}</div>
                                    <div className="pms-bench-rets">
                                        <div className="pms-bench-row"><span className="pms-bench-p">1Y</span><span className={`pms-bench-v ${(b.r1y ?? 0) >= 0 ? 'g' : 'r'}`}>{fmtRet(b.r1y)}</span></div>
                                        <div className="pms-bench-row"><span className="pms-bench-p">3Y</span><span className={`pms-bench-v ${(b.r3y ?? 0) >= 0 ? 'g' : 'r'}`}>{fmtRet(b.r3y)}</span></div>
                                        <div className="pms-bench-row"><span className="pms-bench-p">5Y</span><span className={`pms-bench-v ${(b.r5y ?? 0) >= 0 ? 'g' : 'r'}`}>{fmtRet(b.r5y)}</span></div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── Top Performers by period ── */}
                {!loading && !error && (topByPeriod.ret1Y.length > 0 || topByPeriod.ret3Y.length > 0 || topByPeriod.ret5Y.length > 0) && (
                    <div style={{ marginBottom: '28px' }}>
                        <div className="section-head">
                            <span className="section-title">🏆 Top Performers · By Period</span>
                            <span className="section-badge">CLICK TO DEEP DIVE</span>
                        </div>
                        <div className="pms-mini-grid">
                            {[
                                { period: 'ret1Y', title: '1 Year',  list: topByPeriod.ret1Y },
                                { period: 'ret3Y', title: '3 Years', list: topByPeriod.ret3Y },
                                { period: 'ret5Y', title: '5 Years', list: topByPeriod.ret5Y },
                            ].map(col => (
                                <div key={col.period} className="pms-mini-col">
                                    <div className="pms-mini-title">{col.title}</div>
                                    {col.list.length === 0 && <div className="pms-mini-empty">No data</div>}
                                    {col.list.map((fund, i) => (
                                        <div key={fund.id} className="pms-mini-item" onClick={() => setSelected(fund)}>
                                            <span>
                                                <span className="pms-mini-name"><span className="pms-mini-rank">{i + 1}.</span>{fund.strategyName}</span>
                                                <span className="pms-mini-mgr">{fund.portfolioManager}</span>
                                            </span>
                                            <span className="pms-mini-ret">{fmtRet(fund[col.period])}</span>
                                        </div>
                                    ))}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── Spotlight — Pro-gated most-consistent Top-Quartile pick ── */}
                {!spotlight.loading && (
                    <div className="pms-spotlight" style={{ marginBottom: '28px' }}>
                        {!spotlight.isPro && (
                            <div className="pms-spotlight-gate">
                                <div className="pms-spotlight-gate-crown">👑 Abundance Pro Feature</div>
                                <div className="pms-spotlight-gate-title">See the {strategy} Spotlight Pick</div>
                                <div className="pms-spotlight-gate-sub">
                                    The {strategy} strategy with the most consistently Top-Quartile track record against its APMI peer group — across every period APMI has real peer data for, not just one good year.
                                </div>
                                <div className="pms-spotlight-gate-actions">
                                    {!session?.user && (
                                        <button className="pms-spotlight-gate-btn secondary" onClick={() => signIn()}>Sign In</button>
                                    )}
                                    <button className="pms-spotlight-gate-btn primary" onClick={handleUpgrade} disabled={upgradeLoading}>
                                        {upgradeLoading ? 'Opening checkout…' : 'Upgrade to Pro — ₹499/year →'}
                                    </button>
                                </div>
                                {upgradeErr && <div className="pms-spotlight-gate-err">{upgradeErr}</div>}
                            </div>
                        )}
                        {spotlight.isPro && spotlight.data?.spotlight && (() => {
                            const { strategy: s, pick, metric } = spotlight.data.spotlight;
                            return (
                                <div className="pms-spotlight-card">
                                    <div className="pms-spotlight-tag">👑 {strategy} Spotlight · Most Consistent Top-Quartile</div>
                                    <div className="pms-spotlight-head">
                                        <ProviderAvatar name={s.providerName} logoPath={getPMSLogo(s.providerName)} size={34} radius={8} />
                                        <div>
                                            <div className="pms-spotlight-provider">{s.providerName}</div>
                                            {s.iaid
                                                ? <a href={`/pms/${s.iaid}`} className="pms-spotlight-name">{s.strategyName}</a>
                                                : <span className="pms-spotlight-name">{s.strategyName}</span>}
                                        </div>
                                    </div>
                                    <div className="pms-spotlight-stats">
                                        {metric === 'consistency' && pick.topQuartilePeriods?.length > 0 && (
                                            <div className="pms-spotlight-stat">
                                                <div className="pss-spot-label">Top Quartile in</div>
                                                <div className="pss-spot-val">{pick.topQuartilePeriods.join(', ')}</div>
                                                <div className="pss-spot-sub">of {pick.totalPeriodsWithData} periods with real APMI peer data</div>
                                            </div>
                                        )}
                                        {metric === 'sharpe' && (
                                            <div className="pms-spotlight-stat">
                                                <div className="pss-spot-label">Sharpe Ratio</div>
                                                <div className="pss-spot-val">{pick.sharpeRatio}</div>
                                            </div>
                                        )}
                                        {metric === 'alpha' && (
                                            <div className="pms-spotlight-stat">
                                                <div className="pss-spot-label">1Y Alpha vs Benchmark</div>
                                                <div className="pss-spot-val">+{pick.alphaPct}pp</div>
                                            </div>
                                        )}
                                        {pick.alpha3Y != null && (
                                            <div className="pms-spotlight-stat">
                                                <div className="pss-spot-label">3Y Alpha vs Benchmark</div>
                                                <div className="pss-spot-val">+{pick.alpha3Y}pp</div>
                                            </div>
                                        )}
                                        <div className="pms-spotlight-stat">
                                            <div className="pss-spot-label">AUM</div>
                                            <div className="pss-spot-val">{fmtAum(s.aumCr)}</div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })()}
                        {spotlight.isPro && !spotlight.data?.spotlight && (
                            <div className="pms-spotlight-empty">
                                No {strategy} strategy has a Top-Quartile-consistency pick yet this month — none currently qualify under our criteria. Check back after the next APMI update, or see the <a href="/pms-preferred">full Abundance Preferred list</a>.
                            </div>
                        )}
                    </div>
                )}

                {/* ── Controls Bar ── */}
                <section className="pms-controls" aria-label="Screener Filters">
                    <input
                        type="search"
                        id="pms-search-input"
                        className="pms-search"
                        placeholder="Search strategy or manager..."
                        aria-label="Search PMS strategies"
                        value={search}
                        onChange={e => handleSearchChange(e.target.value)}
                    />
                    <select
                        id="pms-provider-filter"
                        className="pms-provider-sel"
                        value={providerFilter}
                        onChange={e => setProviderFilter(e.target.value)}
                        aria-label="Filter by PMS provider"
                    >
                        <option value="">All Providers</option>
                        {providers.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                    <button
                        className={`cat-btn ${showSmallAum ? 'active' : ''}`}
                        onClick={() => setShowSmallAum(v => !v)}
                        title={`AUM threshold: Equity ≥₹50Cr, Debt/Others ≥₹10Cr`}
                        style={{ fontSize: '.68rem' }}
                    >
                        {showSmallAum ? '👁 All Funds' : `🔍 Filtered (${stats?.hiddenCount ?? '…'} hidden)`}
                    </button>
                    <button className={`view-btn ${viewMode === 'table' ? 'active' : ''}`} onClick={() => setViewMode('table')} aria-pressed={viewMode === 'table'} aria-label="Table view">Table</button>
                    <button className={`view-btn ${viewMode === 'grid' ? 'active' : ''}`} onClick={() => setViewMode('grid')} aria-pressed={viewMode === 'grid'} aria-label="Grid view">Grid</button>
                    <button
                        className={`view-btn ${showAdvanced ? 'active' : ''}`}
                        onClick={() => setShowAdvanced(!showAdvanced)}
                        style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                        <span>{showAdvanced ? '✕' : '⚙'} Filters</span>
                    </button>
                    <button className="view-btn" onClick={handleCopyLink} title="Copy a link to this filtered view" aria-label="Copy link to this view">
                        🔗 Copy Link
                    </button>
                    <button className="view-btn" onClick={handleExportCsv} title="Export the currently filtered strategies as CSV" aria-label="Export filtered strategies as CSV">
                        ⤓ Export CSV
                    </button>
                    <span className="pms-count-badge">{filtered.length} strategies</span>
                </section>

                {/* ── Advanced Filters ── */}
                {showAdvanced && (
                    <section className="advanced-filters-panel" aria-label="Advanced filtering options">
                        <div className="af-row">
                            <div className="af-group">
                                <label className="af-label">AUM Range</label>
                                <div className="af-options">
                                    {[
                                        { id: 'all', label: 'All' },
                                        { id: '<100', label: '< ₹100Cr' },
                                        { id: '100-500', label: '100 – 500 Cr' },
                                        { id: '500-2000', label: '500 – 2K Cr' },
                                        { id: '>2000', label: 'Mega (> ₹2K Cr)' },
                                        { id: 'custom', label: 'Custom' },
                                    ].map(tier => (
                                        <button
                                            key={tier.id}
                                            className={`cat-btn ${aumTier === tier.id ? 'active' : ''}`}
                                            onClick={() => setAumTier(tier.id)}
                                            style={{ fontSize: '.68rem', padding: '6px 12px' }}
                                        >
                                            {tier.label}
                                        </button>
                                    ))}
                                </div>
                                {aumTier === 'custom' && (
                                    <div className="af-options" style={{ marginTop: '12px' }}>
                                        <div className="af-input-group">
                                            <span className="af-input-pfx">MIN</span>
                                            <input type="number" className="pms-search" style={{ margin: 0, height: '32px', width: '80px', textAlign: 'center', padding: '0 8px', fontSize: '.7rem' }} placeholder="0" value={minAumFilter} onChange={e => setMinAumFilter(e.target.value)} />
                                            <span className="af-input-sfx">Cr</span>
                                        </div>
                                        <div className="af-input-group">
                                            <span className="af-input-pfx">MAX</span>
                                            <input type="number" className="pms-search" style={{ margin: 0, height: '32px', width: '80px', textAlign: 'center', padding: '0 8px', fontSize: '.7rem' }} placeholder="∞" value={maxAumFilter} onChange={e => setMaxAumFilter(e.target.value)} />
                                            <span className="af-input-sfx">Cr</span>
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="af-group">
                                <label className="af-label">Performance Threshold</label>
                                <div className="af-ret-controls">
                                    <select className="pms-provider-sel" style={{ margin: 0, height: '38px', minWidth: '140px' }} value={retPeriod} onChange={e => setRetPeriod(e.target.value)} aria-label="Filter return period">
                                        <option value="ret1M">1 Month</option>
                                        <option value="ret3M">3 Months</option>
                                        <option value="ret6M">6 Months</option>
                                        <option value="ret1Y">1 Year</option>
                                        <option value="ret3Y">3 Years</option>
                                        <option value="ret5Y">5 Years</option>
                                    </select>
                                    <div className="af-input-group">
                                        <span className="af-input-pfx">MIN</span>
                                        <input type="number" className="pms-search" style={{ margin: 0, height: '38px', width: '70px', textAlign: 'center', padding: '0 10px' }} placeholder="0" value={minRet} onChange={e => setMinRet(e.target.value)} />
                                        <span className="af-input-sfx">%</span>
                                    </div>
                                    <button className="af-reset-btn" onClick={() => {
                                        setAumTier('all');
                                        setMinAumFilter('');
                                        setMaxAumFilter('');
                                        setMinRet('');
                                        setProviderFilter('');
                                        setSearch('');
                                        setExtraCols(new Set());
                                        // Also clear strategy and search from URL
                                        router.replace('/pms-screener', { scroll: false });
                                    }}>
                                        Clear All
                                    </button>
                                </div>
                            </div>
                            <div className="af-group">
                                <label className="af-label">Return Periods Shown</label>
                                <div className="af-options">
                                    {OPTIONAL_RETURN_COLUMNS.map(col => (
                                        <label key={col.key} className={`af-col-chk ${extraCols.has(col.key) ? 'active' : ''}`}>
                                            <input
                                                type="checkbox"
                                                checked={extraCols.has(col.key)}
                                                onChange={() => toggleExtraCol(col.key)}
                                            />
                                            {col.label}
                                        </label>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {/* ── AUM insight bar ── */}
                {!showSmallAum && stats?.hiddenCount > 0 && (
                    <div className="insight-bar" style={{ marginBottom: '16px' }}>
                        <strong>{stats.hiddenCount} strategies</strong> from providers with all strategies &lt;₹{AUM_THRESHOLD[strategy]}Cr AUM are hidden (likely nascent/illiquid). Toggle <strong>"All Funds"</strong> to see them.
                    </div>
                )}

                {error && <div className="error-box">⚠ Failed to load data: {error}</div>}

                {/* ── Loading skeleton ── */}
                {loading && (
                    <div className="pms-table-card">
                        <table className="pms-table">
                            <tbody>
                                {[...Array(8)].map((_, i) => (
                                    <tr key={i} className="pms-loading-row">
                                        <td><div className="sk" style={{ width: '180px', height: '14px', marginBottom: '6px' }}></div><div className="sk" style={{ width: '120px', height: '10px' }}></div></td>
                                        {[...Array(visibleReturnCols.length)].map((_, j) => <td key={j}><div className="sk" style={{ width: '52px', height: '13px', marginLeft: 'auto' }}></div></td>)}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* ── Table View ── */}
                {!loading && !error && viewMode === 'table' && (
                    <div className="pms-table-card">
                        <div className="pms-table-wrap">
                            <table className="pms-table" style={{ minWidth: 36 + 200 + 110 + 72 * visibleReturnCols.length }}>
                                {/*
                                  colgroup locks column widths once — browser reads these under
                                  table-layout: fixed and never recalculates them from cell content.
                                  Return columns are dynamic per visibleReturnCols (checkboxes in
                                  the advanced filters panel control which optional periods show).
                                */}
                                <colgroup>
                                    {/* ⚖ compare */}
                                    <col style={{ width: 36 }} />
                                    {/* Strategy & Manager */}
                                    <col style={{ width: 200 }} />
                                    {/* AUM */}
                                    <col style={{ width: 110 }} />
                                    {visibleReturnCols.map(c => <col key={c.key} style={{ width: 72 }} />)}
                                </colgroup>
                                <thead>
                                    <tr>
                                        <th style={{ width: 32, textAlign: 'center', color: 'var(--muted)', fontSize: '.65rem' }} title="Add to compare (max 3)">⚖</th>
                                        <ThSort col="strategyName" label="Strategy & Manager" left sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                                        <ThSort col="aum" label="AUM (Cr)" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                                        {visibleReturnCols.map(c => (
                                            <ThSort key={c.key} col={c.key} label={c.label} highlight={c.key === 'ret1Y'} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {paginated.map(fund => {
                                    const cluster = clusterFor(fund);
                                    return (
                                        <tr
                                            key={fund.id}
                                            onClick={() => setSelected(fund)}
                                            className={[selected?.id === fund.id ? 'row-selected' : '', isComparing(fund.id) ? 'row-comparing' : ''].join(' ')}
                                        >
                                            <td onClick={e => e.stopPropagation()} style={{ textAlign: 'center', paddingLeft: 8, paddingRight: 4 }}>
                                                <input
                                                    type="checkbox"
                                                    className="cmp-chk"
                                                    checked={isComparing(fund.id)}
                                                    onChange={e => toggleCompare(fund, e)}
                                                    disabled={!isComparing(fund.id) && compareList.length >= MAX_COMPARE}
                                                    title={isComparing(fund.id) ? 'Remove from compare' : compareList.length >= MAX_COMPARE ? 'Max 3 selected' : 'Add to compare'}
                                                    aria-label={`Compare ${fund.strategyName}`}
                                                />
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                                                    <ProviderAvatar
                                                        name={fund.portfolioManager}
                                                        logoPath={getPMSLogo(fund.portfolioManager)}
                                                        size={32}
                                                        radius={8}
                                                    />
                                                    <div>
                                                        <span className="pms-strat-name">
                                                            {fund.strategyName}
                                                            {fund.dataMonth === 'prev' && (
                                                                <span className="pms-month-badge" title={`Latest available data is ${dataMonths.prev.label}`}>{dataMonths.prev.shortLabel}</span>
                                                            )}
                                                        </span>
                                                        <span className="pms-strat-mgr">{fund.portfolioManager}</span>
                                                        {cluster && (
                                                            <a
                                                                className={`pms-cluster-badge${cluster.possiblySuperseded ? ' superseded' : ''}`}
                                                                onClick={e => { e.stopPropagation(); setProviderFilter(fund.portfolioManager); }}
                                                                title={`${cluster.siblings.length} similar strategies from ${fund.portfolioManager} — may include a superseded version. Click to compare.`}
                                                            >
                                                                🔗 {cluster.siblings.length} similar{cluster.possiblySuperseded ? ' · older?' : ''}
                                                            </a>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                <div className="aum-inline">
                                                    <div className="aum-bar-bg">
                                                        <div className="aum-bar-fill" style={{ width: `${Math.round((fund.aum ?? 0) / maxAum * 100)}%` }}></div>
                                                    </div>
                                                    {fmtAum(fund.aum)}
                                                </div>
                                            </td>
                                            {visibleReturnCols.map(c => (
                                                <td key={c.key}><span className={`ret-chip ${getReturnClass(fund[c.key])}`}>{fmtRet(fund[c.key])}</span></td>
                                            ))}
                                        </tr>
                                    );
                                    })}
                                    {paginated.length === 0 && (
                                        <tr>
                                            <td colSpan={3 + visibleReturnCols.length} style={{ textAlign: 'center', padding: '56px', color: 'var(--pms-muted)', fontFamily: 'Arial, sans-serif' }}>
                                                No strategies match your filters.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {totalPages > 1 && (
                            <div className="pms-pagination">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                    <span className="pg-info">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of {filtered.length}</span>
                                    <select className="pg-size-sel" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
                                        {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n} per page</option>)}
                                    </select>
                                </div>
                                <div className="pg-controls">
                                    <button className="pg-btn" onClick={() => setPage(1)} disabled={page === 1}>«</button>
                                    <button className="pg-btn" onClick={() => setPage(p => p - 1)} disabled={page === 1}>‹</button>
                                    {getPageNums().map(n => <button key={n} className={`pg-btn${n === page ? ' active' : ''}`} onClick={() => setPage(n)}>{n}</button>)}
                                    <button className="pg-btn" onClick={() => setPage(p => p + 1)} disabled={page === totalPages}>›</button>
                                    <button className="pg-btn" onClick={() => setPage(totalPages)} disabled={page === totalPages}>»</button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── Grid View ── */}
                {!loading && !error && viewMode === 'grid' && (
                    <>
                        <div className="pms-grid-sort">
                            <label htmlFor="pms-grid-sort-sel">Sort by</label>
                            <select id="pms-grid-sort-sel" value={sortCol} onChange={e => handleSort(e.target.value)}>
                                <option value="strategyName">Name</option>
                                <option value="aum">AUM</option>
                                <option value="ret1M">1M Return</option>
                                <option value="ret3M">3M Return</option>
                                <option value="ret1Y">1Y Return</option>
                                <option value="ret3Y">3Y Return</option>
                                <option value="ret5Y">5Y Return</option>
                            </select>
                            <button
                                className="pms-grid-sort-dir"
                                onClick={() => handleSort(sortCol)}
                                title={sortDir === -1 ? 'Sorted highest to lowest — click to reverse' : 'Sorted lowest to highest — click to reverse'}
                                aria-label="Reverse sort direction"
                            >
                                {sortDir === -1 ? '▼' : '▲'}
                            </button>
                        </div>
                        <div className="pms-grid-view">
                            {paginated.map(fund => {
                            const cluster = clusterFor(fund);
                            return (
                                <div key={fund.id} className="pms-grid-card" onClick={() => setSelected(fund)}>
                                    <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', marginBottom: '14px' }}>
                                        <ProviderAvatar
                                            name={fund.portfolioManager}
                                            logoPath={getPMSLogo(fund.portfolioManager)}
                                            size={32}
                                            radius={8}
                                        />
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div className="gc-name">
                                                {fund.strategyName}
                                                {fund.dataMonth === 'prev' && (
                                                    <span className="pms-month-badge" title={`Latest available data is ${dataMonths.prev.label}`}>{dataMonths.prev.shortLabel}</span>
                                                )}
                                            </div>
                                            <div className="gc-mgr">{fund.portfolioManager}</div>
                                            {cluster && (
                                                <a
                                                    className={`pms-cluster-badge${cluster.possiblySuperseded ? ' superseded' : ''}`}
                                                    onClick={e => { e.stopPropagation(); setProviderFilter(fund.portfolioManager); }}
                                                    title={`${cluster.siblings.length} similar strategies from ${fund.portfolioManager} — may include a superseded version. Click to compare.`}
                                                >
                                                    🔗 {cluster.siblings.length} similar{cluster.possiblySuperseded ? ' · older?' : ''}
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                    <div className="gc-aum"><span>AUM</span><b>{fmtAum(fund.aum)}</b></div>
                                    <div className="gc-divider"></div>
                                    <div className="gc-metrics">
                                        <div className="gc-metric"><div className="gc-m-label">3M</div><div className={`gc-m-val ${(fund.ret3M ?? 0) >= 0 ? 'cagr-pos' : 'cagr-neg'}`}>{fmtRet(fund.ret3M)}</div></div>
                                        <div className="gc-metric"><div className="gc-m-label">1Y</div><div className={`gc-m-val ${(fund.ret1Y ?? 0) >= 0 ? 'cagr-pos' : 'cagr-neg'}`}>{fmtRet(fund.ret1Y)}</div></div>
                                        <div className="gc-metric"><div className="gc-m-label">5Y</div><div className={`gc-m-val ${(fund.ret5Y ?? 0) >= 0 ? 'cagr-pos' : 'cagr-neg'}`}>{fmtRet(fund.ret5Y)}</div></div>
                                    </div>
                                </div>
                            );
                            })}
                            {paginated.length === 0 && (
                                <div className="empty-state" style={{ gridColumn: '1/-1' }}>
                                    <div className="empty-icon">🔍</div>
                                    <div className="empty-title">No strategies found</div>
                                    <div className="empty-sub">Try adjusting your search or filters.</div>
                                </div>
                            )}
                        </div>
                        {totalPages > 1 && (
                            <div className="pms-pagination" style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', borderRadius: 'var(--r)', marginBottom: '14px' }}>
                                <span className="pg-info">Page {page} of {totalPages} · {filtered.length} results</span>
                                <div className="pg-controls">
                                    <button className="pg-btn" onClick={() => setPage(p => p - 1)} disabled={page === 1}>‹ Prev</button>
                                    {getPageNums().map(n => <button key={n} className={`pg-btn${n === page ? ' active' : ''}`} onClick={() => setPage(n)}>{n}</button>)}
                                    <button className="pg-btn" onClick={() => setPage(p => p + 1)} disabled={page === totalPages}>Next ›</button>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {/* ── Source line — dynamic month ── */}
                {!loading && !error && (
                    <div className="src-line">
                        <div className="src-line-main">
                            <span className="src-dot"></span>
                            Source: APMI India · Discretionary {strategy} strategies · {dataMonths.latest.shortLabel} / {dataMonths.prev.shortLabel} · TWRR methodology · Per strategy latest available
                        </div>
                        <div className="src-line-reg">
                            Atin Kumar Agrawal · APRN04279 · APMI Registered Portfolio Management Services Distributor · Abundance Financial Services.
                        </div>
                    </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════
            FAQ Section
            — Rendered HTML matching the FAQPage JSON-LD in layout.jsx.
            — Google requires actual HTML content to award rich snippet eligibility.
            — Structured data is handled exclusively by the JSON-LD FAQPage in layout.jsx.
        ════════════════════════════════════════════════════════════════════ */}
                <section
                    className="pms-faq"
                    id="pms-faq"
                    aria-labelledby="pms-faq-heading"
                >
                    <div className="pms-faq-header">
                        <h2 className="pms-faq-title" id="pms-faq-heading">
                            Frequently Asked Questions
                        </h2>
                        <p className="pms-faq-sub">
                            Everything you need to know about Portfolio Management Services in India
                        </p>
                    </div>
                    <div className="pms-faq-list">
                        {PMS_FAQ.map((item, i) => (
                            <PMSFaqItem key={i} question={item.q} answer={item.a} />
                        ))}
                    </div>
                </section>

                {/* ── Quiet machine-readable data links (same pattern as /nfo) ── */}
                <div className="nfo-footer-datalinks">
                    <a href="/api/pms-screener" target="_blank" rel="noopener noreferrer">{'{ }'} JSON</a>
                    <a href="/api/pms-screener?format=markdown" target="_blank" rel="noopener noreferrer">Markdown for AI</a>
                    <a href="/llms.txt" target="_blank" rel="noopener noreferrer">/llms.txt</a>
                </div>

            </main>

            {/* ══ Compare Bar ══ */}
            <PMSCompareBar
                selected={compareList}
                onRemove={removeFromCompare}
                onClear={clearCompare}
                onCompare={() => setShowCompare(true)}
            />

            {/* ══ Compare Modal ══ */}
            {showCompare && compareList.length >= 2 && (
                <PMSCompareModal
                    funds={compareList}
                    dataLabel={dataMonths.latest.label}
                    dataMonths={dataMonths}
                    strategy={strategy}
                    onClose={() => setShowCompare(false)}
                    onRemove={id => { removeFromCompare(id); if (compareList.length <= 2) setShowCompare(false); }}
                />
            )}

            {/* ══ Slide-out Drawer ══ */}
            <div className={`pms-drawer-backdrop${selected ? ' open' : ''}`} onClick={() => setSelected(null)}></div>
            <div className={`pms-drawer${selected ? ' open' : ''}`}>
                <div className="pd-band"></div>
                {selected && (
                    <>
                        <div className="pd-header">
                            <button className="pd-close" onClick={() => setSelected(null)}>×</button>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                                <ProviderAvatar
                                    name={selected.portfolioManager}
                                    logoPath={getPMSLogo(selected.portfolioManager)}
                                    size={44}
                                    radius={12}
                                    className="pd-avatar-logo"
                                />
                                <img src="/logo-navbar.png" alt="Abundance" className="pd-logo" style={{ marginBottom: 0 }} />
                            </div>
                            <div className="pd-provider">{selected.portfolioManager}</div>
                            <div className="pd-name">{selected.strategyName}</div>
                            <div className="pd-metrics">
                                <div className="pd-metric">
                                    <div className="pdm-label">AUM</div>
                                    <div className="pdm-val">{fmtAum(selected.aum)}</div>
                                </div>
                                <div className="pd-metric">
                                    <div className="pdm-label">1Y Return</div>
                                    <div className="pdm-val" style={{ color: (selected.ret1Y ?? 0) >= 0 ? 'var(--g2)' : 'var(--neg)' }}>{fmtRet(selected.ret1Y)}</div>
                                </div>
                                <div className="pd-metric">
                                    <div className="pdm-label">3Y Return</div>
                                    <div className="pdm-val" style={{ color: (selected.ret3Y ?? 0) >= 0 ? 'var(--g2)' : 'var(--neg)' }}>{fmtRet(selected.ret3Y)}</div>
                                </div>
                            </div>
                        </div>
                        <div className="pd-body">
                            {(drawerBenchmark.loading || drawerBenchmark.value) && (
                                <div className="pd-benchmark">
                                    <span className="pd-benchmark-label">Benchmark</span>
                                    <span className="pd-benchmark-val">
                                        {drawerBenchmark.loading ? 'Loading…' : drawerBenchmark.value}
                                    </span>
                                </div>
                            )}
                            <div className="pd-section-head">Returns Across All Time Horizons</div>
                            <div className="pd-ret-bars">
                                {retPeriods.map(rp => (
                                    <div key={rp.label} className="pd-ret-row">
                                        <span className="pd-ret-lbl">{rp.label}</span>
                                        <div className="pd-ret-bar-wrap">
                                            <div className={`pd-ret-bar-fill${rp.val < 0 ? ' neg' : ''}`} style={{ width: `${Math.round(Math.abs(rp.val) / maxAbsRet * 100)}%` }}></div>
                                        </div>
                                        <span className="pd-ret-val" style={{ color: rp.val >= 0 ? 'var(--g2)' : 'var(--neg)' }}>{fmtRet(rp.val)}</span>
                                    </div>
                                ))}
                            </div>

                            {(selected.ret1Y != null || selected.ret3Y != null || selected.ret5Y != null) && (
                                <>
                                    <div className="pd-section-head">Wealth Creation Simulation · ₹50 Lakh</div>
                                    <div className="sim-card">
                                        <div className="sim-label">₹50,00,000 invested — growth over time:</div>
                                        <div className="sim-strip">
                                            {WEALTH_STOPS.map(({ key, label, years }, idx) => {
                                                const w = fmtWealth(selected[key], years);
                                                return (
                                                    <div key={key} style={{ display: 'contents' }}>
                                                        <div className="sim-stop">
                                                            <div className="sim-stop-period">{label}</div>
                                                            <div className="sim-stop-val" style={{ color: w.isPos ? 'var(--g1)' : 'var(--neg)' }}>{w.value}</div>
                                                            <div className={`sim-stop-gain${w.isPos ? '' : ' neg'}`}>{w.gain}</div>
                                                        </div>
                                                        {idx < WEALTH_STOPS.length - 1 && <div className="sim-arrow">→</div>}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </>
                            )}

                            {selected.apmiLink && (() => {
                                let iaid;
                                try { iaid = new URL(selected.apmiLink).searchParams.get('IAID'); }
                                catch { iaid = null; }
                                if (!iaid) return null;
                                return (
                                    <>
                                        <div className="pd-section-head">Full Strategy Report</div>
                                        <a href={`/pms/${iaid}`} target="_blank" rel="noreferrer" className="apmi-link-btn">
                                            📄 View Fees, History &amp; Quartile Ranking →
                                        </a>
                                    </>
                                );
                            })()}

                            {selected.apmiLink && (
                                <>
                                    <div className="pd-section-head">Official Source</div>
                                    <a
                                        href={(() => {
                                            if (selected.apmiLink.startsWith('http')) return selected.apmiLink;
                                            const cleanPath = selected.apmiLink.startsWith('/') ? selected.apmiLink.slice(1) : selected.apmiLink;
                                            if (cleanPath.startsWith('apmi/')) return `https://www.apmiindia.org/${cleanPath}`;
                                            return `https://www.apmiindia.org/apmi/${cleanPath}`;
                                        })()}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="apmi-link-btn"
                                    >
                                        View on APMI India ↗
                                    </a>
                                </>
                            )}

                            {(() => {
                                const cluster = clusterFor(selected);
                                if (!cluster) return null;
                                return (
                                    <>
                                        <div className="pd-section-head">Related Strategies From This Manager</div>
                                        <div className="pd-related-list">
                                            {cluster.siblings.map(s => (
                                                <div key={s.portfolioManager + '|||' + s.strategyName} className="pd-related-item" onClick={() => setSelected(s)}>
                                                    <span className="pd-related-name">
                                                        {s.strategyName}
                                                        {clusterFor(s)?.possiblySuperseded && <span className="pd-related-flag"> · older?</span>}
                                                    </span>
                                                    <span className="pd-related-ret" style={{ color: (s.ret1Y ?? 0) >= 0 ? 'var(--g2)' : 'var(--neg)' }}>{fmtRet(s.ret1Y)}</span>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="pd-source" style={{ marginTop: 0, marginBottom: '20px' }}>
                                            These names look similar and share this manager — some may be older/superseded versions, others genuinely distinct portfolios. Compare before assuming either.
                                        </div>
                                    </>
                                );
                            })()}

                            <div className="pd-cta">
                                <div className="pd-cta-text">Considering this strategy? Talk to an APMI-registered PMS Distributor before committing ₹50L+.</div>
                                <a href="/book-consultation" className="pd-cta-btn">Book a Call →</a>
                            </div>

                            <div className="pd-source" style={{ marginTop: '20px' }}>
                                <strong>Disclosure:</strong> Data from APMI India · Discretionary {strategy} strategies · Returns as of {selected.dataMonth === 'prev' ? dataMonths.prev.label : dataMonths.latest.label} · TWRR, net of all fees. Past performance is not indicative of future results. Min PMS investment ₹50L per SEBI.
                                <br /><br />
                                Atin Kumar Agrawal · APRN04279 · APMI Registered Portfolio Management Services Distributor · Abundance Financial Services.
                            </div>
                        </div>
                    </>
                )}
            </div>

            {toast && <div className="pms-toast">{toast}</div>}

            <Footer />
        </>
    );
}

// ── Default export wraps the inner component in Suspense ─────────────────────
// Required because PMSScreenerInner calls useSearchParams(). Without this,
// Next.js App Router will either fail to statically render the segment (in
// Next 13/14) or show a build warning. The existing loading.jsx serves as the
// route-level fallback; this Suspense handles the client-side shell.
export default function PMSScreener() {
    return (
        <Suspense fallback={
            <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg, #0d1117)', color: 'var(--muted, #8b949e)' }}>
                Loading screener…
            </div>
        }>
            <PMSScreenerInner />
        </Suspense>
    );
}

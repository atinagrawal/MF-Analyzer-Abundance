'use client';
// app/pms-preferred/PmsPreferredInteractive.jsx
//
// Client island holding every part of the free showcase that needs
// interactivity: the insights tiles, the spotlight card, the strategy grid,
// and a quick-info drawer that opens instead of navigating away on a plain
// tile click. Deliberately mirrors /pms-screener's own click-tile-to-open-
// drawer-then-"View Full Details"-button-for-the-real-page pattern -- the
// same convention users already learned there, applied consistently here.
//
// Every tile/link stays a real <a href="/pms/[iaid]">: only a plain,
// unmodified left click is intercepted (preventDefault + open the drawer).
// Ctrl/Cmd/Shift/Alt-click and middle-click fall through untouched, so
// "open in a new tab" still works exactly the way any other link on the
// web does -- we don't have to reimplement that ourselves.
import { useEffect, useMemo, useState } from 'react';
import { getPMSLogo } from '@/lib/providerLogos';
import { fmtCr, fmtRatio, buildSectorDna, abbreviatePeriod } from './pmsPreferredFormat';
import { PmsPrefCompareBar, PmsPrefCompareModal, MAX_COMPARE } from './PmsPreferredCompare';

// Only intercept a plain left-click. Anything carrying new-tab/new-window
// intent (modifier keys, middle-click) is left alone so the browser's own
// native handling takes over, same as it would for any other <a>.
function isPlainLeftClick(e) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

function SectorDnaBar({ segments, size = 'sm' }) {
  if (!segments) return null;
  return (
    <div className={`pmspref-dna-bar pmspref-dna-bar--${size}`}>
      {segments.map((seg, i) => (
        <span
          // Index, not seg.sector: several real factsheets (ICICI Prudential's)
          // already disclose a sector literally named "Other", which would
          // otherwise collide with this array's own synthetic "Other" remainder.
          key={i}
          className={`pmspref-dna-seg pmspref-dna-seg--${seg.swatch}`}
          style={{ width: `${seg.weightPct}%` }}
          title={`${seg.sector} ${seg.weightPct}%`}
        />
      ))}
    </div>
  );
}

function SpotlightCard({ strategy, metric, pick, totalCount, onOpen }) {
  const e = strategy.extracted || {};
  const pa = e.portfolioAttributes || {};
  const sharpe = fmtRatio(pa.sharpeRatio?.strategy);
  const sharpeBench = fmtRatio(pa.sharpeRatio?.benchmark);
  const stdDev = fmtRatio(pa.standardDeviation?.strategy);
  const pe = fmtRatio(pa.portfolioPe?.strategy);
  const peBench = fmtRatio(pa.portfolioPe?.benchmark);
  const beta = fmtRatio(pa.beta?.strategy);
  const alphaPct = fmtRatio(pa.alpha?.strategy);
  const holdings = (e.topHoldings || []).filter((h) => h?.name).slice(0, 5);
  const dna = buildSectorDna(e.sectorAllocation);
  const logo = getPMSLogo(strategy.providerName);
  const tagLabel = metric === 'consistency'
    ? `Most Consistent Top-Quartile Performer of all ${totalCount} Preferred Strategies`
    : metric === 'sharpe'
    ? `Best Sharpe Ratio of all ${totalCount} Preferred Strategies`
    : `Best 1-Year Alpha of all ${totalCount} Preferred Strategies`;

  return (
    <section className="pmspref-spotlight" aria-label="This month's spotlight strategy">
      <span className="pmspref-spotlight-tag">★ This Month&apos;s Spotlight · {tagLabel}</span>
      <div className="pmspref-spotlight-body">
        <div className="pmspref-spotlight-main">
          <div className="pmspref-spotlight-head">
            {logo
              ? <img src={logo} alt="" className="pmspref-spotlight-logo" />
              : <span className="pmspref-spotlight-logo pmspref-spotlight-logo-fallback">{strategy.providerName.charAt(0)}</span>}
            <span className="pmspref-spotlight-provider">{strategy.providerName}</span>
          </div>
          <a
            href={`/pms/${strategy.iaid}`}
            className="pmspref-spotlight-name"
            onClick={(ev) => { if (isPlainLeftClick(ev)) { ev.preventDefault(); onOpen(strategy); } }}
          >
            {strategy.strategyName}
          </a>
          {strategy.compliance && (
            <div className="pmspref-spotlight-compliance">
              <span className="pmspref-compliance-shield">🛡️ SEBI Verified</span>
              <span className="pmspref-compliance-aum">₹{strategy.compliance.coreAumCr.toLocaleString('en-IN')} Cr AMC AUM</span>
              <span className="pmspref-compliance-dot">·</span>
              <span className="pmspref-compliance-clients">{strategy.compliance.coreClients.toLocaleString('en-IN')} investors</span>
              <span className="pmspref-compliance-dot">·</span>
              <span className="pmspref-compliance-eq">{strategy.compliance.equityListedPct}% Listed Equity</span>
            </div>
          )}
          {e.objective && <blockquote className="pmspref-spotlight-quote">&ldquo;{e.objective}&rdquo;</blockquote>}
          {holdings.length > 0 && (
            <>
              <div className="pmspref-spotlight-holdings-lbl">Disclosed Top Holdings</div>
              <div className="pmspref-spotlight-holdings">
                {holdings.map((h) => <span key={h.name} className="pmspref-holding-chip">{h.name}</span>)}
              </div>
            </>
          )}
        </div>
        <div className="pmspref-spotlight-stats">
          {metric === 'consistency' && pick ? (
            <div className="pmspref-spotlight-hero-stat">
              <span className="pmspref-stat-lbl">Top Quartile vs Peers</span>
              <div className="pmspref-spotlight-hero-num">{pick.topQuartilePeriods.length} of {pick.totalPeriodsWithData}</div>
              <div className="pmspref-spotlight-hero-vs">
                periods measured: {pick.topQuartilePeriods.join(', ')}
                {pick.alpha3Y != null && <> · 3Y alpha vs benchmark <b>+{pick.alpha3Y}pp</b></>}
              </div>
            </div>
          ) : metric === 'sharpe' && sharpe != null ? (
            <div className="pmspref-spotlight-hero-stat">
              <span className="pmspref-stat-lbl">Sharpe Ratio</span>
              <div className="pmspref-spotlight-hero-num">{sharpe}</div>
              <div className="pmspref-spotlight-hero-vs">
                {sharpeBench != null && <>vs benchmark <b>{sharpeBench}</b></>}
                {stdDev != null && <> · Std. Deviation <b>{stdDev}%</b></>}
              </div>
            </div>
          ) : alphaPct != null ? (
            <div className="pmspref-spotlight-hero-stat">
              <span className="pmspref-stat-lbl">1-Year Alpha</span>
              <div className="pmspref-spotlight-hero-num">+{alphaPct}pp</div>
            </div>
          ) : null}
          <div className="pmspref-mini-stats">
            <div><span className="pmspref-mini-lbl">AUM</span><div className="pmspref-mini-val">{strategy.aumCr != null ? fmtCr(strategy.aumCr) : '—'}</div></div>
            <div><span className="pmspref-mini-lbl">Top Quartile</span><div className="pmspref-mini-val">{strategy.qualifyingPeriod || '—'}</div></div>
            {pe != null && (
              <div>
                <span className="pmspref-mini-lbl">Portfolio P/E</span>
                <div className="pmspref-mini-val">{pe}{peBench != null && <span className="pmspref-mini-val-muted"> / {peBench}</span>}</div>
              </div>
            )}
            {beta != null && (
              <div><span className="pmspref-mini-lbl">Beta</span><div className="pmspref-mini-val">{beta}</div></div>
            )}
          </div>
          {dna && (
            <div className="pmspref-dna-block">
              <div className="pmspref-dna-lbl">Sector DNA</div>
              <SectorDnaBar segments={dna} size="lg" />
              <div className="pmspref-dna-legend">
                {dna.slice(0, 4).map((seg, i) => (
                  <span key={i} className="pmspref-dna-legend-item">
                    <span className={`pmspref-dna-swatch pmspref-dna-swatch--${seg.swatch}`} />
                    {seg.sector} {seg.weightPct}%
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// A single-strategy insight tile. Renders as a link/drawer-trigger to
// /pms/<iaid> when both the iaid and the full strategy record are known,
// otherwise as a plain card (no hrefless anchor).
function InsightTile({ iaid, label, value, sub, src, strategy, onOpen }) {
  const inner = (
    <>
      <div className="pmspref-insight-label">{label}</div>
      <div className="pmspref-insight-value">{value}</div>
      <div className="pmspref-insight-sub">
        {sub}
        {src && <span className="pmspref-insight-src"> · {src}</span>}
      </div>
      {iaid && <span className="pmspref-insight-arrow" aria-hidden="true">→</span>}
    </>
  );
  return iaid && strategy
    ? (
      <a
        className="pmspref-insight-card pmspref-insight-link"
        href={`/pms/${iaid}`}
        onClick={(ev) => { if (isPlainLeftClick(ev)) { ev.preventDefault(); onOpen(strategy); } }}
      >
        {inner}
      </a>
    )
    : <div className="pmspref-insight-card">{inner}</div>;
}

const METRIC_DEFS = [
  { key: 'sharpeRatio', label: 'Sharpe Ratio', unit: '' },
  { key: 'standardDeviation', label: 'Std. Deviation', unit: '%' },
  { key: 'portfolioPe', label: 'Portfolio P/E', unit: '' },
  { key: 'roe', label: 'ROE', unit: '%' },
  { key: 'revenueCagr', label: 'Revenue CAGR', unit: '%' },
  { key: 'epsCagr', label: 'EPS CAGR', unit: '%' },
  { key: 'netDebtEquity', label: 'Net Debt/Equity', unit: '' },
  { key: 'peg', label: 'PEG Ratio', unit: '' },
  { key: 'beta', label: 'Beta', unit: '' },
  { key: 'alpha', label: 'Alpha', unit: '%' },
  { key: 'correlation', label: 'Correlation', unit: '' },
  { key: 'trackingError', label: 'Tracking Error', unit: '%' },
  { key: 'arithmeticMeanReturn', label: 'Arithmetic Mean Return', unit: '%' },
  { key: 'upCaptureRatio', label: 'Up Capture', unit: '%' },
  { key: 'downCaptureRatio', label: 'Down Capture', unit: '%' },
];

const MKTCAP_SEGMENTS = [
  { key: 'largeCap', label: 'Large Cap', swatch: 0 },
  { key: 'midCap', label: 'Mid Cap', swatch: 1 },
  { key: 'smallCap', label: 'Small Cap', swatch: 2 },
  { key: 'cash', label: 'Cash', swatch: 'other' },
];

// The drawer's whole reason to exist: everything the card teases (Sharpe,
// AUM, top-2 holdings, top-5 sector DNA) PLUS everything the card doesn't
// have room for -- the full 15-field portfolioAttributes table, market-cap
// split, the complete holdings and sector lists, and portfolio changes.
// All of this already lives in `strategy.extracted`; nothing here is a new
// fetch, just more of what compute_preferred_pms.js already computed.

// Rendered twice inside the drawer -- once right at the top (reachable
// without scrolling past every section) and once near the bottom CTA (a
// natural place to act after reading everything) -- both driving the same
// compareList state, so toggling either one keeps them in sync.
function CompareToggleButton({ isComparing, onToggle, disabled, compact }) {
  return (
    <button
      type="button"
      className={`pmspref-drawer-compare-btn${isComparing ? ' active' : ''}${compact ? ' compact' : ''}`}
      onClick={onToggle}
      disabled={disabled}
      title={disabled ? `Max ${MAX_COMPARE} selected` : undefined}
    >
      {isComparing ? '✓ In Compare — Remove' : '⚖ Add to Compare'}
    </button>
  );
}
function PmsPreferredDrawer({ strategy, onClose, isComparing, onToggleCompare, compareFull }) {
  const open = !!strategy;
  const e = strategy?.extracted || {};
  const pa = e.portfolioAttributes || {};
  const mc = e.marketCapAllocation || {};
  const logo = strategy ? getPMSLogo(strategy.providerName) : null;
  const dna = strategy ? buildSectorDna(e.sectorAllocation) : null;
  const holdings = (e.topHoldings || []).filter((h) => h?.name);
  const sectorRows = Array.isArray(e.sectorAllocation)
    ? [...e.sectorAllocation].filter((s) => s?.sector && Number.isFinite(s.weightPct)).sort((a, b) => b.weightPct - a.weightPct)
    : [];
  const mktCapSegs = MKTCAP_SEGMENTS
    .map((seg) => ({ ...seg, weightPct: mc[seg.key] }))
    .filter((seg) => Number.isFinite(seg.weightPct) && seg.weightPct > 0);
  const metricRows = METRIC_DEFS
    .map((m) => ({ ...m, strategy: fmtRatio(pa[m.key]?.strategy), benchmark: fmtRatio(pa[m.key]?.benchmark) }))
    .filter((m) => m.strategy != null);
  const changes = e.portfolioChanges || {};
  const newEntrants = Array.isArray(changes.newEntrants) ? changes.newEntrants.filter(Boolean) : [];
  const exits = Array.isArray(changes.exits) ? changes.exits.filter(Boolean) : [];

  return (
    <>
      <div className={`pmspref-drawer-backdrop${open ? ' open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`pmspref-drawer${open ? ' open' : ''}`} aria-label="Strategy quick info" aria-hidden={!open}>
        {strategy && (
          <>
            <button className="pmspref-drawer-close" onClick={onClose} aria-label="Close">×</button>
            <div className="pmspref-drawer-head">
              {strategy.quartile && <span className="pmspref-drawer-ribbon">{strategy.quartile}</span>}
              <div className="pmspref-drawer-provider">
                {logo
                  ? <img src={logo} alt="" className="pmspref-drawer-logo" />
                  : <span className="pmspref-drawer-logo pmspref-drawer-logo-fallback">{strategy.providerName.charAt(0)}</span>}
                <span>{strategy.providerName}</span>
              </div>
              <div className="pmspref-drawer-name">{strategy.strategyName}</div>
              {e.objective && <blockquote className="pmspref-drawer-quote">&ldquo;{e.objective}&rdquo;</blockquote>}
            </div>

            <div className="pmspref-drawer-body">
              <div className="pmspref-drawer-stats">
                <div><span className="pmspref-mini-lbl">AUM</span><div className="pmspref-mini-val">{strategy.aumCr != null ? fmtCr(strategy.aumCr) : '—'}</div></div>
                <div><span className="pmspref-mini-lbl">Top Quartile</span><div className="pmspref-mini-val">{strategy.qualifyingPeriod || '—'}</div></div>
              </div>

              {/* Also right at the top (not just after every section, past
                  a full scroll) -- this is the button people actually want
                  reachable without hunting for it. */}
              <CompareToggleButton isComparing={isComparing} onToggle={() => onToggleCompare(strategy)} disabled={!isComparing && compareFull} compact />

              {mktCapSegs.length > 0 && (
                <div className="pmspref-drawer-section">
                  <div className="pmspref-drawer-section-head">Market Cap Allocation</div>
                  <div className="pmspref-dna-bar pmspref-dna-bar--lg">
                    {mktCapSegs.map((seg) => (
                      <span
                        key={seg.key}
                        className={`pmspref-dna-seg pmspref-dna-seg--${seg.swatch}`}
                        style={{ width: `${seg.weightPct}%` }}
                        title={`${seg.label} ${seg.weightPct}%`}
                      />
                    ))}
                  </div>
                  <div className="pmspref-dna-legend">
                    {mktCapSegs.map((seg) => (
                      <span key={seg.key} className="pmspref-dna-legend-item">
                        <span className={`pmspref-dna-swatch pmspref-dna-swatch--${seg.swatch}`} />
                        {seg.label} {seg.weightPct}%
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {dna && (
                <div className="pmspref-drawer-section">
                  <div className="pmspref-drawer-section-head">Sector Allocation</div>
                  <SectorDnaBar segments={dna} size="lg" />
                  <div className="pmspref-drawer-sector-list">
                    {sectorRows.map((s) => (
                      <div key={s.sector} className="pmspref-drawer-sector-row">
                        <span>{s.sector}</span>
                        <span className="pmspref-drawer-sector-val">{s.weightPct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {holdings.length > 0 && (
                <div className="pmspref-drawer-section">
                  <div className="pmspref-drawer-section-head">Top Holdings ({holdings.length})</div>
                  <div className="pmspref-spotlight-holdings">
                    {holdings.map((h) => (
                      <span key={h.name} className="pmspref-holding-chip">
                        {h.name}{h.weightPct != null && <b> {h.weightPct}%</b>}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {metricRows.length > 0 && (
                <div className="pmspref-drawer-section">
                  <div className="pmspref-drawer-section-head">Portfolio Attributes</div>
                  <div className="pmspref-drawer-metrics">
                    {metricRows.map((m) => (
                      <div key={m.key} className="pmspref-drawer-metric-row">
                        <span className="pmspref-drawer-metric-lbl">{m.label}</span>
                        <span className="pmspref-drawer-metric-val">
                          {m.strategy}{m.unit}
                          {m.benchmark != null && <span className="pmspref-mini-val-muted"> vs {m.benchmark}{m.unit}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(newEntrants.length > 0 || exits.length > 0) && (
                <div className="pmspref-drawer-section">
                  <div className="pmspref-drawer-section-head">Portfolio Changes This Month</div>
                  {newEntrants.length > 0 && (
                    <div className="pmspref-drawer-changes-row">
                      <span className="pmspref-drawer-changes-lbl pmspref-drawer-changes-lbl--in">+ Added</span>
                      <span>{newEntrants.join(', ')}</span>
                    </div>
                  )}
                  {exits.length > 0 && (
                    <div className="pmspref-drawer-changes-row">
                      <span className="pmspref-drawer-changes-lbl pmspref-drawer-changes-lbl--out">− Exited</span>
                      <span>{exits.join(', ')}</span>
                    </div>
                  )}
                </div>
              )}

              {strategy.compliance && (
                <div className="pmspref-drawer-section pmspref-drawer-compliance">
                  <div className="pmspref-drawer-section-head">
                    <span>🛡️ SEBI Compliance &amp; AMC Scale</span>
                    <span className="pmspref-drawer-badge-tag">APMI VISTA · {strategy.compliance.asOfMonth}</span>
                  </div>
                  <div className="pmspref-drawer-compliance-grid">
                    <div className="pmspref-drawer-compliance-item">
                      <span className="pmspref-drawer-compliance-lbl">AMC-Wide Verified AUM</span>
                      <span className="pmspref-drawer-compliance-val">₹{strategy.compliance.coreAumCr.toLocaleString('en-IN')} Cr</span>
                      {strategy.compliance.isEpfoDominant && (
                        <span className="pmspref-drawer-compliance-sub">Excl. EPFO mandate (Raw ₹{strategy.compliance.grandTotalAumCr.toLocaleString('en-IN')} Cr)</span>
                      )}
                    </div>
                    <div className="pmspref-drawer-compliance-item">
                      <span className="pmspref-drawer-compliance-lbl">Active Investors</span>
                      <span className="pmspref-drawer-compliance-val">{strategy.compliance.coreClients.toLocaleString('en-IN')} clients</span>
                      <span className="pmspref-drawer-compliance-sub">Registration: {strategy.compliance.registrationNo}</span>
                    </div>
                    <div className="pmspref-drawer-compliance-item">
                      <span className="pmspref-drawer-compliance-lbl">AMC Asset Allocation</span>
                      <span className="pmspref-drawer-compliance-val">{strategy.compliance.equityListedPct}% Listed Equity</span>
                      <span className="pmspref-drawer-compliance-sub">
                        {strategy.compliance.debtPct > 0 ? `${strategy.compliance.debtPct}% Debt · ` : ''}{strategy.compliance.liquidCashPct}% Cash/Liquid
                      </span>
                    </div>
                    <div className="pmspref-drawer-compliance-item">
                      <span className="pmspref-drawer-compliance-lbl">Portfolio Turnover</span>
                      <span className="pmspref-drawer-compliance-val">{strategy.compliance.turnoverDisplay || '—'}</span>
                      <span className="pmspref-drawer-compliance-sub">Estimated computed proxy</span>
                    </div>
                  </div>
                  {strategy.compliance.slug && (
                    <a
                      href={`/pms-directory/${strategy.compliance.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pmspref-drawer-compliance-link"
                    >
                      View full AMC compliance profile &amp; 18-month trajectory →
                    </a>
                  )}
                </div>
              )}

              <CompareToggleButton isComparing={isComparing} onToggle={() => onToggleCompare(strategy)} disabled={!isComparing && compareFull} />

              <a href={`/pms/${strategy.iaid}`} target="_blank" rel="noopener noreferrer" className="pmspref-drawer-cta">
                📄 View Fees, History &amp; Quartile Ranking →
              </a>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

export default function PmsPreferredInteractive({ strategies, insights, spotlight, asOn }) {
  const [selected, setSelected] = useState(null);
  const [compareList, setCompareList] = useState([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  // Escape closes whichever overlay is open (drawer or compare modal), same
  // as their own close button/backdrop click -- matches the site's
  // existing modal/drawer keyboard convention.
  useEffect(() => {
    if (!selected && !showCompareModal) return;
    function onKey(ev) {
      if (ev.key !== 'Escape') return;
      setSelected(null);
      setShowCompareModal(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, showCompareModal]);

  const findStrategy = (iaid) => strategies.find((s) => s.iaid === iaid) || null;

  const toggleCompare = (strategy) => {
    setCompareList((prev) => {
      if (prev.some((s) => s.iaid === strategy.iaid)) return prev.filter((s) => s.iaid !== strategy.iaid);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, strategy];
    });
  };
  const removeFromCompare = (iaid) => setCompareList((prev) => {
    const next = prev.filter((s) => s.iaid !== iaid);
    if (next.length < 2) setShowCompareModal(false);
    return next;
  });

  // The grid's incoming order is whatever order compute_preferred_pms.js
  // happened to build it in (provider-registration order, not AUM or
  // performance) -- there was no way for a visitor to reorder 36
  // near-identical cards except scrolling all the way to the sortable
  // table further down. Sorting client-side here is free (the full
  // strategies array is already in memory) and needs no new data.
  const [gridSort, setGridSort] = useState('sharpe');
  const sortedStrategies = useMemo(() => {
    const arr = [...strategies];
    if (gridSort === 'aum') {
      arr.sort((a, b) => (b.aumCr ?? -Infinity) - (a.aumCr ?? -Infinity));
    } else if (gridSort === 'name') {
      arr.sort((a, b) => a.strategyName.localeCompare(b.strategyName));
    } else {
      const sharpeOf = (s) => s.extracted?.portfolioAttributes?.sharpeRatio?.strategy;
      arr.sort((a, b) => {
        const av = sharpeOf(a);
        const bv = sharpeOf(b);
        if (av == null && bv == null) return 0;
        if (av == null) return 1; // no disclosed Sharpe -- sorts last, never guessed
        if (bv == null) return -1;
        return bv - av;
      });
    }
    return arr;
  }, [strategies, gridSort]);

  return (
    <>
      {insights && (
        <section className="pmspref-insights" aria-label="Cross-strategy insights">
          <h2 className="pmspref-h2">This Month&apos;s Insights</h2>
          <div className="pmspref-insights-grid">
            {insights.mostHeldStock && (
              <div className="pmspref-insight-card">
                <div className="pmspref-insight-label">Most-Held Stock</div>
                <div className="pmspref-insight-value">{insights.mostHeldStock.name}</div>
                <div className="pmspref-insight-sub">
                  Held by {insights.mostHeldStock.count} of {strategies.length} preferred strategies
                  <span className="pmspref-insight-src"> · from latest factsheets</span>
                </div>
              </div>
            )}
            {insights.topSector && (
              <div className="pmspref-insight-card">
                <div className="pmspref-insight-label">Top Aggregate Sector Conviction</div>
                <div className="pmspref-insight-value">{insights.topSector.sector}</div>
                <div className="pmspref-insight-sub">
                  {Math.round(insights.topSector.totalWeightPct / insights.topSector.strategies.length)}% average
                  weight across {insights.topSector.strategies.length} strategies
                  <span className="pmspref-insight-src"> · from latest factsheets</span>
                </div>
              </div>
            )}
            {/* Best Alpha/Sharpe each already get the full Spotlight feature
                below when they're the metric behind that pick (the rare
                fallback case when no qualifying strategy has quartile
                history yet) -- guarded here so the two sections never
                repeat the same strategy. */}
            {insights.bestAlpha && spotlight?.metric !== 'alpha' && (
              <InsightTile
                iaid={insights.bestAlpha.iaid}
                strategy={findStrategy(insights.bestAlpha.iaid)}
                onOpen={setSelected}
                label="Best 1-Year Alpha"
                value={`+${insights.bestAlpha.alphaPct}pp`}
                sub={`${insights.bestAlpha.strategyName} (${insights.bestAlpha.providerName})`}
                src={asOn ? `APMI, as on ${asOn}` : 'APMI'}
              />
            )}
            {insights.bestSharpe && spotlight?.metric !== 'sharpe' && (
              <InsightTile
                iaid={insights.bestSharpe.iaid}
                strategy={findStrategy(insights.bestSharpe.iaid)}
                onOpen={setSelected}
                label="Best Sharpe Ratio"
                value={fmtRatio(insights.bestSharpe.sharpeRatio)}
                sub={`${insights.bestSharpe.strategyName} (${insights.bestSharpe.providerName})`}
                src="from latest factsheet"
              />
            )}
          </div>
        </section>
      )}

      {spotlight && (
        <SpotlightCard strategy={spotlight.strategy} metric={spotlight.metric} pick={spotlight.pick} totalCount={strategies.length} onOpen={setSelected} />
      )}

      <section className="pmspref-grid-section" aria-label="Preferred strategies">
        <div className="pmspref-grid-bar">
          <div>
            <h2 className="pmspref-h2">{strategies.length} Preferred Strategies</h2>
            <p className="pmspref-h2-sub">Every card&apos;s Sharpe ratio and sector bar come straight from that strategy&apos;s latest factsheet — no two look alike because no two portfolios are alike. Tap a card for the full picture.</p>
          </div>
          <label className="pmspref-filter pmspref-grid-sort">
            <span className="pmspref-visually-hidden">Sort strategies by</span>
            <select value={gridSort} onChange={(e) => setGridSort(e.target.value)}>
              <option value="sharpe">Sort: Highest Sharpe Ratio</option>
              <option value="aum">Sort: Highest AUM</option>
              <option value="name">Sort: Name (A–Z)</option>
            </select>
          </label>
        </div>
        <a href="#pmspref-full-list" className="pmspref-grid-jumplink">Compare all {strategies.length} side by side in the sortable table ↓</a>
        <div className="pmspref-grid">
          {sortedStrategies.map((s) => {
            const logo = getPMSLogo(s.providerName);
            const e = s.extracted || {};
            const sharpe = fmtRatio(e.portfolioAttributes?.sharpeRatio?.strategy);
            const holdings = (e.topHoldings || []).filter((h) => h?.name);
            const dna = buildSectorDna(e.sectorAllocation);
            const inCompare = compareList.some((c) => c.iaid === s.iaid);
            return (
              <a
                key={s.iaid}
                href={`/pms/${s.iaid}`}
                className="pmspref-card"
                onClick={(ev) => { if (isPlainLeftClick(ev)) { ev.preventDefault(); setSelected(s); } }}
              >
                {/* Every card on this page is Top Quartile -- that's the
                    entry bar for the whole list -- so repeating "Top
                    Quartile" on all 36 ribbons says nothing. The period it
                    qualified on (3Y vs 2Y) actually varies and is the one
                    thing worth a glance here; the full "Top Quartile"
                    wording is explained once, in the section intro above. */}
                {s.quartile && (
                  <span className="pmspref-card-ribbon">
                    TOP{s.qualifyingPeriod ? ` · ${abbreviatePeriod(s.qualifyingPeriod)}` : ''}
                  </span>
                )}
                <div className="pmspref-card-head">
                  {logo
                    ? <img src={logo} alt="" className="pmspref-card-logo" />
                    : <span className="pmspref-card-logo pmspref-card-logo-fallback">{s.providerName.charAt(0)}</span>}
                  <span className="pmspref-card-provider">{s.providerName}</span>
                  {/* Quick toggle right on the card -- matches /pms-screener's
                      one-click row checkbox, so adding a strategy to compare
                      doesn't require opening the drawer first (see
                      PmsPreferredDrawer's own CompareToggleButton below,
                      which stays as the drawer-side way to do the same
                      thing). Sits in the head row (not absolutely
                      positioned) so it never overlaps the provider logo or
                      the diagonal quartile ribbon. */}
                  <button
                    type="button"
                    className={`pmspref-card-cmp-btn${inCompare ? ' active' : ''}`}
                    onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); toggleCompare(s); }}
                    disabled={!inCompare && compareList.length >= MAX_COMPARE}
                    title={inCompare ? 'Remove from compare' : compareList.length >= MAX_COMPARE ? `Max ${MAX_COMPARE} selected` : 'Add to compare'}
                    aria-label={`${inCompare ? 'Remove' : 'Add'} ${s.strategyName} ${inCompare ? 'from' : 'to'} compare`}
                  >
                    {inCompare ? '✓' : '⚖'}
                  </button>
                </div>
                <div className="pmspref-card-name">{s.strategyName}</div>
                {s.compliance && (
                  <div className="pmspref-card-compliance" title={`SEBI Registered PMS: ${s.compliance.registrationNo}`}>
                    <span className="pmspref-compliance-shield">🛡️ AMC-Wide Verified AUM</span>
                    <span className="pmspref-compliance-val">₹{s.compliance.coreAumCr.toLocaleString('en-IN')} Cr</span>
                    <span className="pmspref-compliance-clients">· {s.compliance.coreClients.toLocaleString('en-IN')} clients</span>
                  </div>
                )}
                {e.objective
                  ? <div className="pmspref-card-obj">&ldquo;{e.objective}&rdquo;</div>
                  : <div className="pmspref-card-obj-spacer" aria-hidden="true" />}
                <div className="pmspref-card-stats">
                  {sharpe != null && (
                    <div>
                      <span className="pmspref-card-stat-lbl">Sharpe</span>
                      <span className="pmspref-card-stat-val pmspref-card-stat-val--hero">{sharpe}</span>
                    </div>
                  )}
                  <div>
                    <span className="pmspref-card-stat-lbl">AUM</span>
                    <span className="pmspref-card-stat-val">{s.aumCr != null ? fmtCr(s.aumCr) : '—'}</span>
                  </div>
                </div>
                {holdings.length > 0 ? (
                  <div className="pmspref-card-holdings">
                    {holdings.slice(0, 2).map((h) => (
                      <span key={h.name} className="pmspref-holding-chip pmspref-holding-chip--sm">{h.name}</span>
                    ))}
                    {holdings.length > 2 && (
                      <span className="pmspref-holding-chip pmspref-holding-chip--sm">+{holdings.length - 2} more</span>
                    )}
                  </div>
                ) : (
                  <div className="pmspref-card-holdings-none">Holdings not disclosed this month</div>
                )}
                {dna ? (
                  <div className="pmspref-card-dna-wrap">
                    <div className="pmspref-card-dna-top">
                      <span className="pmspref-card-dna-lbl">Top Sector</span>
                      <span className="pmspref-card-dna-sector">{dna[0].sector} {dna[0].weightPct}%</span>
                    </div>
                    <SectorDnaBar segments={dna} size="sm" />
                  </div>
                ) : (
                  <div className="pmspref-card-dna-wrap pmspref-card-dna-wrap--empty" aria-hidden="true" />
                )}
              </a>
            );
          })}
        </div>
      </section>

      <PmsPreferredDrawer
        strategy={selected}
        onClose={() => setSelected(null)}
        isComparing={selected ? compareList.some((s) => s.iaid === selected.iaid) : false}
        onToggleCompare={toggleCompare}
        compareFull={compareList.length >= MAX_COMPARE}
      />

      <PmsPrefCompareBar
        selected={compareList}
        onRemove={removeFromCompare}
        onClear={() => { setCompareList([]); setShowCompareModal(false); }}
        onCompare={() => { setSelected(null); setShowCompareModal(true); }}
      />
      {showCompareModal && compareList.length >= 2 && (
        <PmsPrefCompareModal
          strategies={compareList}
          asOn={asOn}
          onClose={() => setShowCompareModal(false)}
          onRemove={removeFromCompare}
        />
      )}
    </>
  );
}

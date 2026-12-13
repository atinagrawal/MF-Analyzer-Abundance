/**
 * lib/metadata.js — Centralized SEO metadata for every page
 *
 * Usage in any page.js file under app/:
 *   import { getPageMeta } from '@/lib/metadata';
 *   export const metadata = getPageMeta('rolling');
 */

const SITE = 'https://mfcalc.getabundance.in';
const SITE_NAME = 'Abundance Financial Services';
const ARN = 'ARN-251838';
const TWITTER = '@abundancefinsvs';
const LOCALE = 'en_IN';
const THEME_COLOR = '#1b5e20';

// ── Per-page SEO configs ─────────────────────────────────────────────────────
const PAGE_META = {
  home: {
    title: 'Free MF Comparison, SIP Calculator & SWP Backtester | Abundance',
    description: 'Compare up to 5 mutual funds side-by-side, backtest SIP & SWP on real NAV data, plan investment goals, and calculate EMI. Free tool by Abundance Financial Services ARN-251838.',
    keywords: 'mutual fund comparison India, SIP calculator, SWP backtester, NAV backtest, goal planner, EMI calculator, AMFI NAV data, fund performance, Sharpe ratio, XIRR calculator, mutual fund return between two dates, compare mutual fund historical return, mutual fund crash comparison, custom date mutual fund performance, Abundance Financial Services',
    path: '/',
    ogImage: '/og-mfcalc.png',
    changefreq: 'weekly',
    priority: 1.0,
  },

  'sip-calculator': {
    title: 'SIP Calculator India — Systematic Investment Plan & Step-Up Returns | Abundance',
    description: 'Free SIP calculator to project future wealth with monthly SIP, annual Step-Up %, and lumpsum comparisons. Backtest against real historical AMFI NAV data with XIRR. Free tool by Abundance Financial Services ARN-251838.',
    keywords: 'SIP calculator, SIP calculator India, step up SIP calculator, mutual fund SIP return calculator, SIP return formula, lumpsum vs SIP calculator, SIP NAV backtester, XIRR calculator mutual fund, Abundance Financial Services ARN-251838',
    path: '/sip-calculator',
    ogImage: '/og-mfcalc.png',
    changefreq: 'weekly',
    priority: 0.90,
  },

  'swp-calculator': {
    title: 'SWP Calculator India — Systematic Withdrawal Plan & Real NAV Backtester | Abundance',
    description: 'Calculate monthly retirement income, corpus longevity runway, and sustainable withdrawal rates with inflation adjustment. Replay real AMFI mutual fund NAV history with exact XIRR. Free tool by Abundance Financial Services ARN-251838.',
    keywords: 'SWP calculator, SWP calculator India, systematic withdrawal plan calculator, retirement SWP calculator, SWP longevity calculator, SWP NAV backtester, mutual fund monthly income, SWP vs FD, Abundance Financial Services ARN-251838',
    path: '/swp-calculator',
    ogImage: '/og-mfcalc.png',
    changefreq: 'weekly',
    priority: 0.90,
  },

  rolling: {
    title: 'Rolling Returns Calculator — MF Consistency Analyser | Abundance',
    description: 'Rolling returns calculator for Indian mutual funds — CAGR distribution across every entry date, 1Y–10Y windows. Compare vs 100+ NSE indices. Free tool by Abundance Financial Services.',
    keywords: 'rolling returns mutual fund India, rolling CAGR calculator, mutual fund benchmark comparison, Nifty 50 TRI comparison, mutual fund consistency, AMFI NAV history, fund vs index comparison India',
    path: '/rolling',
    ogImage: '/og-rolling.png',
    changefreq: 'monthly',
    priority: 0.85,
  },

  backtest: {
    title: 'Portfolio Backtester — Test MF & SIF Portfolios on Real NAVs | Abundance',
    description: 'Build a hypothetical portfolio of mutual funds and SIFs, then backtest SIP, lumpsum or a combination on real historical NAVs. See XIRR, absolute returns and a benchmark comparison. Free tool by Abundance Financial Services.',
    keywords: 'mutual fund portfolio backtest, SIP backtester India, lumpsum backtest, SIF backtest, XIRR calculator, portfolio return simulator, historical NAV backtest, mutual fund portfolio builder India, Abundance Financial Services',
    path: '/backtest',
    ogImage: '/api/og-backtest',
    changefreq: 'monthly',
    priority: 0.85,
  },
  breadth: {
    title: 'Market Breadth Dashboard — India · Stocks Above 20/50/200 DMA | Abundance',
    description: 'Market-breadth dashboard for Indian equities: % of stocks above their 20/50/100/150/200-day moving averages, advance-decline, new 52-week highs/lows, and market regime. Premium analytics by Abundance Financial Services.',
    keywords: 'market breadth India, stocks above 200 DMA, advance decline line, breadth indicator, market regime, new highs new lows, breadth dashboard, Abundance Financial Services',
    path: '/market-breadth',
    ogImage: '/api/og-breadth',
    changefreq: 'daily',
    priority: 0.85,
  },
  screener: {
    title: 'Mutual Fund Screener India — Compare 2,500+ Funds by Returns, Risk & Holdings | Abundance',
    description: 'Screen 2,500+ mutual funds & SIFs in India by SEBI category, 1/3/5-year CAGR, volatility, max drawdown and return-per-risk. Compare funds side by side with portfolio overlap, sector allocation, market cap breakdown, stress test data and NAV-based wealth simulation. Free tool by Abundance Financial Services (ARN-251838).',
    keywords: 'mutual fund screener India, MF screener, best mutual funds India 2025, mutual fund comparison tool, equity fund screener, debt fund screener, ELSS tax saving fund screener, flexi cap fund comparison, mid cap fund ranking, small cap fund screener, large cap fund list, CAGR comparison mutual funds, volatility drawdown mutual fund, return per risk ratio, AMFI NAV data, mutual fund holdings checker, portfolio overlap calculator, fund sector allocation, market cap allocation mutual fund, stress test mutual fund, liquidity analysis mid cap, SIF screener India, Specialised Investment Fund India, mutual fund filter returns, best performing mutual funds, Abundance Financial Services ARN-251838',
    path: '/screener',
    ogImage: '/api/og-screener',
    changefreq: 'daily',
    priority: 0.9,
  },

  fund: {
    title: 'Mutual Fund Details — Analytics, Holdings & Stress Test | Abundance',
    description: 'Detailed mutual fund analytics including NAV history, portfolio holdings, SEBI stress test, liquidity analysis and operational facts. By Abundance Financial Services ARN-251838.',
    keywords: 'mutual fund analysis India, fund holdings, stress test, NAV history, exit load, portfolio analytics',
    path: '/fund',
    ogImage: '/og-mfcalc.png',
    changefreq: 'monthly',
    priority: 0.7,
  },

  proposalStudio: {
    title: 'Proposal Studio — Mutual Fund Portfolio Overlap, Sector & M-Cap Analysis | Abundance',
    description: "Build a mutual fund or SIF investment proposal with combined portfolio overlap detection, sector exposure, security-level holdings, and Large/Mid/Small-cap allocation using AMFI's official categorization. See pairwise fund overlap, unified sector breakdown, and combined M-Cap split across your entire portfolio — for both mutual funds and SIFs. Premium tool by Abundance Financial Services (ARN-251838).",
    keywords: 'mutual fund overlap checker India, portfolio overlap calculator, fund overlap detector, mutual fund sector exposure analysis, combined portfolio analysis tool, AMFI large mid small cap categorization, SIF portfolio analysis India, investment proposal builder, mutual fund holdings comparison, multi-fund portfolio builder, portfolio diversification checker, market cap allocation calculator, equity fund overlap India, portfolio construction tool, mutual fund portfolio builder India, CAS statement portfolio import, mutual fund proposal PDF, fund comparison tool India, overlap between mutual funds, Abundance Financial Services ARN-251838',
    path: '/proposal-studio',
    ogImage: '/api/og-proposal-studio',
    changefreq: 'weekly',
    priority: 0.8,
  },

  pioneers: {
    title: "The 30-Year Club: India's Oldest Mutual Funds & Decades of Wealth Creation | Abundance",
    description: "Explore the legendary 30+ year pioneers of Indian mutual funds. See how funds like UTI Mastershare, Franklin Bluechip, HDFC Flexi Cap, and Nippon Growth turned ₹10,000 into crores across 3 decades. Interactive compounding time machine, historical milestones, and full track records.",
    keywords: "oldest mutual funds in India, 30 year mutual fund returns, highest return mutual fund since inception, UTI Mastershare history, Franklin India Bluechip 1993, HDFC Flexi Cap 1994, Reliance Growth Fund 1995, mutual fund history India, decades of compounding, Indian equity pioneers, Abundance Financial Services ARN-251838",
    path: '/pioneers',
    ogImage: '/api/og-pioneers',
    changefreq: 'weekly',
    priority: 0.9,
  },

  industry: {
    title: 'Mutual Fund Industry AUM & Flows Dashboard | Abundance',
    description: 'Live AMFI industry data — monthly AUM, net flows, SIP flows, and fund category breakdown for the Indian mutual fund industry. Free analytics by Abundance Financial Services.',
    keywords: 'mutual fund industry India, AMFI AUM data, mutual fund flows, SIP flows India, fund category AUM, industry pulse, mutual fund market size India',
    path: '/industry',
    ogImage: '/og-industry.png',
    changefreq: 'weekly',
    priority: 0.85,
  },

  report: {
    title: 'MF Industry Report Card — Monthly Scorecard | Abundance',
    description: 'Monthly mutual fund industry report card with AUM trends, category performance, and SIP contribution data. Sourced from AMFI. Free by Abundance Financial Services.',
    keywords: 'mutual fund report card, AMFI monthly report, fund industry scorecard, AUM trends India, SIP contribution data, mutual fund category performance',
    path: '/report',
    ogImage: '/og-report.png',
    changefreq: 'monthly',
    priority: 0.80,
  },

  geography: {
    title: 'Mutual Fund Geography — State-wise AUM Map | Abundance',
    description: 'Interactive state-wise mutual fund AUM map of India. See how mutual fund penetration varies across Indian states. Data from AMFI. Free by Abundance Financial Services.',
    keywords: 'mutual fund geography India, state wise AUM, mutual fund penetration India map, AMFI state data, mutual fund distribution India',
    path: '/geography',
    ogImage: '/og-geography.png',
    changefreq: 'weekly',
    priority: 0.85,
  },

  'market-watch': {
    title: 'Live Market Watch — Nifty 50, FII/DII Flows & Top Movers | Abundance',
    description: 'Live NSE India market data — Nifty 50, Bank Nifty, Midcap 150, Smallcap 250, IT, India VIX, USD/INR, FII/DII cash flows, top gainers and losers, advances/declines, OHLC. Free tool by Abundance Financial Services, ARN-251838, Haldwani.',
    keywords: 'Nifty 50 live today, Bank Nifty live, India VIX, NSE market watch India, FII DII flow today, top gainers NSE today, top losers NSE today, market indices India live, USDINR NSE, Nifty advances declines, Abundance ARN-251838',
    path: '/market-watch',
    ogImage: '/api/og-market-watch',
    changefreq: 'always',
    priority: 0.90,
  },

  'sifs': {
    title: 'SIF Screener — Specialised Investment Funds Live NAV | Abundance',
    description: 'Screener for all SEBI-regulated Specialised Investment Funds (SIFs) with live AMFI NAVs. Filter by strategy, type, and fund house. Equity Long-Short, Hybrid Long-Short, Active Asset Allocator. Abundance Financial Services ARN-251838.',
    keywords: 'Specialised Investment Funds India, SIF NAV screener, equity long-short fund, hybrid long-short fund, SEBI SIF, AMFI SIF, active asset allocator fund, SIF vs mutual fund',
    path: '/sifs',
    ogImage: '/api/og-sif',
    changefreq: 'daily',
    priority: 0.85,
  },

  'sifs-reports': {
    title: 'SIF Reports — AUM Leaderboard & Performance Comparison | Abundance',
    description: 'Free, downloadable reports for Specialised Investment Funds in India: AMC-wise AUM leaderboard and category-wise performance comparison tables, updated from AMFI NAV data. Abundance Financial Services ARN-251838.',
    keywords: 'SIF AUM leaderboard, SIF performance comparison, SIF report India, specialised investment fund ranking, SIF monthly returns heatmap',
    path: '/sifs/reports',
    ogImage: '/api/og-sif-aum',
    changefreq: 'daily',
    priority: 0.8,
  },

  'sifs-reports-aum': {
    title: 'India’s SIF AUM Leaderboard — AMC-wise Assets Under Management | Abundance',
    description: 'SIF-wise assets under management across every SEBI-regulated Specialised Investment Fund in India, ranked and updated from AMFI\'s disclosed average AUM. Abundance Financial Services ARN-251838.',
    keywords: 'SIF AUM leaderboard, specialised investment fund AUM India, SIF AMC ranking',
    path: '/sifs/reports/aum-leaderboard',
    ogImage: '/api/og-sif-aum',
    changefreq: 'daily',
    priority: 0.8,
  },

  'cas-tracker': {
    title: 'CAS Portfolio Tracker — Live NAV, FIFO Gains & Quartile Ranking | Abundance',
    description: 'Upload your CAMS or KFintech CAS PDF to track all mutual fund holdings with live AMFI NAVs, FIFO capital gains, ELSS 3-year lock-in status, SIF holdings, an exit-load-aware redemption planner, and multi-PAN family support with an editable family name. New: a Portfolio Review report ranks every holding into a 1Yr/3Yr/5Yr performance quartile against its category peers. Free tool by Abundance Financial Services, ARN-251838.',
    keywords: 'CAS portfolio tracker, CAMS statement upload, KFintech CAS parser, mutual fund portfolio tracker India, live NAV tracker AMFI, mutual fund quartile ranking, portfolio review report mutual fund, peer category fund comparison, ELSS lock-in calculator, FIFO capital gains mutual fund, exit load calculator mutual fund, redemption planner mutual fund India, mutual fund exit load checker, family CAS multi PAN, family name portfolio, consolidated account statement analyser, SIF holdings tracker, mutual fund transaction history, NAV rate chart mutual fund, mutual fund transmission tracker, inherited mutual fund units, transmission in mutual fund folio, Abundance Financial Services, ARN-251838',
    path: '/cas-tracker',
    ogImage: '/og-cas.png',
    changefreq: 'monthly',
    priority: 0.85,
  },

  'portfolio': {
    title: 'My Portfolio — Track Mutual Funds with Live NAVs & XIRR | Abundance',
    description: 'Your personal mutual fund portfolio dashboard. Track all holdings with live AMFI NAVs, portfolio XIRR, FIFO capital gains, ELSS lock-in, SIF holdings, an exit-load-aware redemption planner, and family CAS multi-PAN support. Free for clients of Abundance Financial Services, ARN-251838, Haldwani.',
    keywords: 'mutual fund portfolio tracker India, live NAV portfolio dashboard, portfolio XIRR calculator, FIFO capital gains calculator mutual fund, exit load calculator mutual fund, redemption planner mutual fund India, ELSS lock-in tracker, family CAS multi PAN, SIF holdings tracker, Abundance Financial Services ARN-251838',
    path: '/portfolio',
    ogImage: '/api/og-portfolio',
    changefreq: 'weekly',
    priority: 0.90,
  },

  'widgets': {
    title: 'Desktop Widgets — Live Market, Portfolio & Top Funds | Abundance',
    description: 'Live Windows 10 & 11 desktop widgets for Indian market watch (Nifty 50, Sensex, Sectors), live CAS portfolio tracking, and top performing mutual funds.',
    keywords: 'windows 10 widgets mutual fund, stock market desktop widget India, live portfolio widget, Nifty 50 desktop widget, Abundance Financial Services',
    path: '/widgets',
    ogImage: '/api/og-widgets',
    changefreq: 'daily',
    priority: 0.85,
  },

  indices: {
    title: 'NSE & BSE Index Dashboard — Returns, P/E Valuation & TRI for 270+ Indices | Abundance',
    description: 'Track 270+ NSE & BSE market indices: 1M–5Y TRI returns, P/E & P/B valuation gauges, Beta, and Volatility. Benchmark Nifty 50, Sensex, Midcap 150 & Smallcap 250 against mutual funds. Free tool by Abundance Financial Services (ARN-251838).',
    keywords: 'NSE index dashboard, BSE Sensex returns, Nifty 50 PE ratio today, Indian stock market valuation, total return index TRI, Nifty Midcap 150 PE ratio, Nifty Smallcap 250 returns, BSE 500 valuation, index comparison India, mutual fund benchmark comparison, Nifty sectoral indices, Nifty factor indices, Abundance Financial Services ARN-251838',
    path: '/indices',
    ogImage: '/og-indices.png',
    changefreq: 'daily',
    priority: 0.90,
  },

  'xls-pdf-extractor': {
    title: 'XLS & PDF Extractor | Abundance',
    description: 'Extract tabular data from XLS and PDF files. Free utility by Abundance Financial Services.',
    keywords: 'XLS extractor, PDF table extractor, data extraction tool',
    path: '/xls-pdf-extractor',
    ogImage: '/og-mfcalc.png',
    changefreq: 'monthly',
    priority: 0.50,
  },

  'pms-screener': {
    title: 'PMS Screener — Track & Compare Portfolio Management Services | Abundance',
    description: 'Live APMI data for 1,176+ PMS strategies in India. Compare Equity, Debt, Hybrid & Multi Asset portfolios by 1M–Inception returns, AUM, and alpha vs Nifty 50. Free HNI screener by Abundance Financial Services.',
    keywords: 'PMS screener India, portfolio management services comparison, APMI PMS data, best PMS India 2025, PMS returns comparison, equity PMS performance, HNI investment India, PMS vs mutual fund, top PMS strategies India, SEBI registered PMS, discretionary PMS India, PMS AUM tracker, PMS alpha Nifty, Abundance Financial Services PMS',
    path: '/pms-screener',
    ogImage: '/og-pms-screener.png',
    changefreq: 'weekly',
    priority: 0.90,
  },

  'pms-preferred': {
    title: 'Abundance Preferred PMS Strategies — Top Quartile Portfolios | Abundance',
    description: 'PMS strategies that are Top Quartile vs APMI peers, with real extracted holdings, sector allocation and fundamentals. Curated by disclosed, factual criteria -- not investment advice. By Atin Kumar Agrawal, APMI Registered PMS Distributor (APRN04279), Abundance Financial Services.',
    keywords: 'best PMS India, top quartile PMS, PMS strategies comparison, APMI top rated PMS, portfolio management services India, PMS holdings sector allocation, Abundance Financial Services PMS',
    path: '/pms-preferred',
    ogImage: '/og-pms-screener.png',
    changefreq: 'monthly',
    priority: 0.85,
  },

  'book-consultation': {
    title: 'Book a Free Mutual Fund Consultation — AMFI Registered MFD | Abundance',
    description: 'Book a free 30-minute call with Abundance Financial Services — Atin Kumar Agrawal, AMFI-registered MF & SIF Distributor (ARN-251838) and APMI Registered PMS Distributor (APRN04279), with 15+ years experience, ₹250Cr+ AUM and 350+ clients. Personalised guidance on mutual funds, SIP, SWP, SIF & PMS. No obligation, email-verified booking.',
    keywords: 'book mutual fund consultation, free financial advisor call India, SEBI registered mutual fund distributor consultation, book a call with financial advisor, free SIP planning consultation, mutual fund advisor Haldwani, book investment advice call, personal finance consultation free India, talk to mutual fund advisor, ARN-251838, Abundance Financial Services consultation',
    path: '/book-consultation',
    ogImage: '/api/og-book-consultation',
    changefreq: 'monthly',
    priority: 0.85,
  },

  pricing: {
    title: 'Abundance Pro Pricing — Plans & Subscription Options | Abundance',
    description: 'Unlock Proposal Studio, Pairwise Fund Overlap, Complete 30-100+ Stock Holdings Disclosure, AMFI Market Cap Allocation, CAS Tracker & Market Breadth. Annual ₹499/yr + GST or Lifetime ₹1,999 + GST. Abundance Financial Services (ARN-251838).',
    keywords: 'Abundance Pro pricing, mutual fund proposal studio cost, fund overlap analyzer pro, full holdings disclosure mutual fund, AMFI market cap allocation tool, CAS tracker pro plan, market breadth pro subscription, mutual fund portfolio analyzer pricing, Abundance Financial Services pricing, ARN-251838',
    path: '/pricing',
    ogImage: '/og-pricing.png',
    changefreq: 'monthly',
    priority: 0.85,
  },

  articles: {
    title: 'Articles — Honest Mutual Fund, PMS & SIF Writing | Abundance',
    description: 'Practical, honest articles on mutual funds, PMS and SIF from an AMFI Registered Mutual Funds & SIF Distributor (ARN-251838) — exit loads, riskometers, SIP behaviour, and what the fine print actually means for you.',
    keywords: 'mutual fund articles India, SIP investing blog, exit load explained, riskometer explained, direct vs regular mutual fund, PMS vs mutual fund, SIF explained India, mutual fund investor education, Abundance Financial Services articles, ARN-251838',
    path: '/articles',
    ogImage: `/api/og-article?title=${encodeURIComponent('Honest, practical writing on mutual funds, PMS & SIF')}&pillar=${encodeURIComponent('Articles')}`,
    changefreq: 'weekly',
    priority: 0.8,
  },

  nfo: {
    title: 'Live NFO Tracker India 2026 — Mutual Fund & SIF New Fund Offers | Abundance',
    description: 'Track all mutual fund and SIF New Fund Offers (NFOs) open for subscription in India. Live AMFI data with launch/closing dates, offer price ₹10, minimum investment & official SID offer documents. Free tool by Abundance (ARN-251838).',
    keywords: 'NFO India, new fund offer, mutual fund NFO today, SIF NFO India, Specialised Investment Fund NFO, live NFOs open now, new fund offers 2026, Altiva SIF, upcoming mutual fund launch, AMFI new fund offer, NFO closing dates, mutual fund subscription, Abundance Financial Services ARN-251838',
    path: '/nfo',
    ogImage: '/api/og-nfo',
    changefreq: 'daily',
    priority: 0.90,
  },

  amc: {
    title: 'All Mutual Fund AMCs in India — List, Total AUM & Schemes Directory | Abundance',
    description: 'Explore all 52 mutual fund asset management companies (AMCs) in India. Compare total official AMFI AUM, active equity & hybrid scheme counts, 3Y returns, and fund managers. Abundance Financial Services (ARN-251838) · Atin Kumar Agrawal (APRN04279).',
    keywords: 'mutual fund AMCs India, list of AMCs, fund houses India, HDFC mutual fund, SBI mutual fund, ICICI prudential AMC, AMC AUM rankings India, mutual fund managers India, AMFI registered fund houses',
    path: '/amc',
    ogImage: '/og-mfcalc.png',
    changefreq: 'daily',
    priority: 0.85,
  },

  'gold-silver-rates': {
    title: "Today's Gold Rate & Silver Rate in India — Live 24K, 22K, 18K Price per Gram, 10g, Tola | Abundance",
    description: "Live indicative gold rate today (24K, 22K, 18K), silver rate, and platinum price in India — per gram, 8g pavan, 10g, 1 tola, 100g & 1 kg. Interactive jewellery GST calculator and Gold ETF vs Physical comparison. By Abundance Financial Services ARN-251838.",
    keywords: 'gold rate today, silver rate today, gold price today, 22 carat gold rate today, 24 carat gold rate today, 18 carat gold rate, gold rate per gram, gold rate per 10 gram, gold rate per tola, 1 sovereign gold rate, silver rate per kg, platinum price today, gold gst calculator, gold etf vs physical gold, gold silver ratio, USD to INR rate today, gold rate India',
    path: '/gold-silver-rates',
    ogImage: '/api/og-gold-silver',
    changefreq: 'hourly',
    priority: 0.9,
  },

  'laxmi-aarti': {
    title: 'श्री लक्ष्मी जी की आरती — ॐ जय लक्ष्मी माता | सम्पूर्ण आरती, ऋग्वैदिक श्री सूक्तम् एवं पूजा विधि | Abundance',
    description: 'माँ लक्ष्मी जी की पावन आरती "ॐ जय लक्ष्मी माता" एवं ऋग्वैदिक श्री सूक्तम् (१६ ऋचाएँ) — सम्पूर्ण लिरिक्स (हिन्दी व English), भावार्थ, शास्त्रसम्मत आरती विधि एवं अष्टलक्ष्मी महिमा। Abundance Financial Services.',
    keywords: 'लक्ष्मी आरती, ॐ जय लक्ष्मी माता, श्री सूक्तम्, Sri Suktam lyrics, Rigvedic Sri Suktam Hindi, Laxmi Aarti lyrics, Om Jai Laxmi Mata Hindi, Shri Maha Lakshmi Aarti, Diwali Lakshmi Puja Aarti, Lakshmi aarti with meaning, Laxmi ji ki aarti PDF, Maa Lakshmi aarti, धनतेरस लक्ष्मी आरती, Abundance',
    path: '/laxmi-aarti',
    ogImage: '/maa-lakshmi.jpg',
    changefreq: 'monthly',
    priority: 0.85,
  },

  'pms-provider': {
    title: 'Portfolio Management Services (PMS) Providers in India — Directory & Factsheets | Abundance',
    description: 'Explore all 20 tracked PMS providers in India including Carnelian, Abakkus, Alchemy, Motilal Oswal, NJ PMS, ValueQuest, ICICI Prudential, and more. View active strategies, monthly factsheets, and deep-link to APMI performance analytics. Abundance Financial Services (ARN-251838) · Atin Kumar Agrawal (APRN04279).',
    keywords: 'PMS providers India, portfolio management services directory, Carnelian PMS, Abakkus PMS, Alchemy PMS, Motilal Oswal PMS, NJ PMS, ValueQuest PMS, PMS factsheets download, APMI registered PMS',
    path: '/pms-provider',
    ogImage: '/og-pms-screener.png',
    changefreq: 'weekly',
    priority: 0.85,
  },
};

/**
 * Get full Next.js metadata object for a page
 * @param {string} pageKey — key from PAGE_META (e.g. 'rolling', 'cas-tracker')
 * @returns {import('next').Metadata}
 */
export function getPageMeta(pageKey, overrides = {}) {
  const base = PAGE_META[pageKey];
  if (!base) {
    console.warn(`[SEO] No metadata config for page: "${pageKey}"`);
    return { title: SITE_NAME };
  }
  const p = {
    ...base,
    title: overrides.title || base.title,
    description: overrides.description || base.description,
    path: overrides.canonicalPath || base.path,
  };

  const fullUrl = `${SITE}${p.path}`;
  const ogImageUrl = `${SITE}${base.ogImage}`;

  return {
    title: p.title,
    description: p.description,
    keywords: p.keywords,
    authors: [{ name: SITE_NAME }],
    creator: SITE_NAME,
    publisher: SITE_NAME,
    robots: { index: true, follow: true },
    metadataBase: new URL(SITE),
    alternates: {
      canonical: fullUrl,
      languages: {
        'en-IN': fullUrl,
        'x-default': fullUrl,
      },
    },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title: p.title,
      description: p.description,
      url: fullUrl,
      locale: LOCALE,
      images: [{
        url: ogImageUrl,
        width: 1200,
        height: 630,
        alt: p.title,
      }],
    },
    twitter: {
      card: 'summary_large_image',
      site: TWITTER,
      title: p.title,
      description: p.description,
      images: [ogImageUrl],
    },
    other: {
      'geo.region': 'IN-UT',
      'geo.placename': 'Haldwani, Uttarakhand, India',
      'geo.position': '29.2183;79.5130',
      'ICBM': '29.2183, 79.5130',
    },
  };
}

/**
 * Get sitemap entries for all pages
 * Used by app/sitemap.js
 */
export function getSitemapEntries() {
  return Object.values(PAGE_META).map(p => ({
    url: `${SITE}${p.path}`,
    lastModified: new Date().toISOString().split('T')[0],
    changeFrequency: p.changefreq,
    priority: p.priority,
    alternates: {
      languages: {
        'en-IN': `${SITE}${p.path}`,
        'x-default': `${SITE}${p.path}`,
      },
    },
  }));
}

// Also add entries for the main page's tab variations (SIP, Goal, SWP, EMI)
export function getHomeSitemapEntries() {
  const tabs = [
    { tab: 'fund', priority: 0.9, changefreq: 'weekly' },
    { tab: 'sip', priority: 0.9, changefreq: 'weekly' },
    { tab: 'goal', priority: 0.8, changefreq: 'monthly' },
    { tab: 'swp', priority: 0.9, changefreq: 'weekly' },
    { tab: 'emi', priority: 0.8, changefreq: 'monthly' },
  ];
  return tabs.map(t => ({
    url: `${SITE}/?tab=${t.tab}`,
    lastModified: new Date().toISOString().split('T')[0],
    changeFrequency: t.changefreq,
    priority: t.priority,
  }));
}

// Add entries for the 6 curated screener category URLs
export function getScreenerCategorySitemapEntries(curatedCategories) {
  return curatedCategories.map((c) => ({
    url: `${SITE}/screener?category=${c.slug}`,
    lastModified: new Date().toISOString().split('T')[0],
    changeFrequency: 'daily',
    priority: 0.75,
  }));
}

// Add entries for every /sifs/reports/performance/{category} page. Takes
// the live category list (lib/sifReports.js's listSifCategories(), DB-derived)
// as a parameter rather than importing it directly -- same reasoning as
// getArticlesSitemapEntries below -- so this stays in sync automatically
// as new SIF categories appear, with no hardcoded slug list to go stale.
export function getSifReportsCategorySitemapEntries(sifCategories) {
  return sifCategories.map((c) => ({
    url: `${SITE}/sifs/reports/performance/${c.slug}`,
    lastModified: new Date().toISOString().split('T')[0],
    changeFrequency: 'daily',
    priority: 0.75,
  }));
}

// Add entries for every individual /articles/[slug] page. Takes the
// articles list as a parameter (rather than importing lib/articles.js
// directly) to avoid this file needing to know that module's shape --
// same reasoning as getScreenerCategorySitemapEntries above.
export function getArticlesSitemapEntries(articles) {
  return articles.map((a) => ({
    url: `${SITE}/articles/${a.slug}`,
    lastModified: a.publishedDate,
    changeFrequency: 'monthly',
    priority: 0.7,
  }));
}

// Add entries for the /compare hub and every curated /compare/[slug] pair
// page. Takes POPULAR_COMPARISONS (lib/compareSlug.js) as a parameter --
// same reasoning as getArticlesSitemapEntries above -- rather than
// importing it directly, so this file doesn't need to know that module's
// shape. /compare/[slug]/page.jsx already builds its own rich
// generateMetadata() (JSON-LD, FAQPage, OG images) independent of
// PAGE_META; these pages were just never listed in the sitemap at all,
// despite that on-page SEO investment.
export function getCompareSitemapEntries(popularComparisons) {
  const entries = [
    {
      url: `${SITE}/compare`,
      lastModified: new Date().toISOString().split('T')[0],
      changeFrequency: 'weekly',
      priority: 0.8,
    },
  ];
  for (const group of popularComparisons) {
    for (const pair of group.pairs) {
      entries.push({
        url: `${SITE}/compare/${pair.slug}`,
        lastModified: new Date().toISOString().split('T')[0],
        changeFrequency: 'daily',
        priority: 0.75,
      });
    }
  }
  return entries;
}

// Add entries for every /funds/[category] page -- same curatedCategories
// list getScreenerCategorySitemapEntries() already uses for the
// /screener?category= query-string variant, but /funds/{slug} is a
// separate, cleaner URL with its own dedicated generateMetadata() (own
// title/description, no query string) that was never added here. Takes
// the list as a parameter for the same reason as the other functions in
// this file.
export function getFundsCategorySitemapEntries(curatedCategories) {
  return curatedCategories.map((c) => ({
    url: `${SITE}/funds/${c.slug}`,
    lastModified: new Date().toISOString().split('T')[0],
    changeFrequency: 'weekly',
    priority: 0.7,
  }));
}

// Add entries for the /stocks-in-funds hub and every individual
// /stocks-in-funds/[ticker] page. Takes the list of canonical codes as a
// parameter (a DB query in app/sitemap.js, same pattern as
// getSifReportsCategorySitemapEntries's sifCategories) rather than
// querying here -- this file has no DB access of its own. Confirmed live:
// app/stocks-in-funds/[ticker]/page.jsx's own code comment says 884
// distinct tickers, each with real content and its own crawler-facing
// markdown API (app/api/stocks-in-funds/[ticker]/route.js) -- none of it
// was ever listed in any sitemap.
export function getStocksInFundsSitemapEntries(tickerCodes) {
  const entries = [
    {
      url: `${SITE}/stocks-in-funds`,
      lastModified: new Date().toISOString().split('T')[0],
      changeFrequency: 'weekly',
      priority: 0.75,
    },
  ];
  for (const code of tickerCodes) {
    entries.push({
      url: `${SITE}/stocks-in-funds/${code}`,
      lastModified: new Date().toISOString().split('T')[0],
      changeFrequency: 'weekly',
      priority: 0.6,
    });
  }
  return entries;
}

export { PAGE_META, SITE, SITE_NAME, ARN, TWITTER, THEME_COLOR };

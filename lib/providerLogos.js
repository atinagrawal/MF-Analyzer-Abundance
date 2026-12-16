/**
 * lib/providerLogos.js
 *
 * Central logo resolution utility.
 *
 * Resolves PMS manager names, MF AMC names, and SIF house names to local
 * static asset paths under /public/logos/.
 *
 * Strategy:
 *  1. Try exact lowercase key in the pre-built logoMap.json
 *  2. For MF/SIF: also try fuzzy partial match (first significant word)
 *  3. SIF houses that are also registered MF/PMS get matched automatically
 *  4. Return null on miss — callers handle fallback rendering
 */

import logoMapData from './logoMap.json';

// ── Build case-insensitive lookup maps ────────────────────────────────────────

/** @type {Record<string, string>} lowercase name → /logos/path */
const mfMap = {};
/** @type {Record<string, string>} lowercase name → /logos/path */
const pmsMap = {};

for (const [key, path] of Object.entries(logoMapData.mf)) {
  mfMap[key] = path;
}
for (const [key, path] of Object.entries(logoMapData.pms)) {
  pmsMap[key] = path;
}

// Pre-sorted [strippedKey, path] pairs, longest strippedKey first, so a
// scheme-name prefix scan checks the most specific AMC name before a
// shorter one that happens to also be a string-prefix of it (e.g. "quant"
// is a literal prefix of "quantum" — without this ordering, whichever of
// "quant mutual fund" / "quantum mutual fund" iterates first in mfMap
// would silently win for every Quantum scheme, regardless of which AMC
// actually manages it). Sorting here makes correctness independent of
// logoMap.json's key order.
const mfEntriesByStrippedLengthDesc = Object.entries(mfMap)
  .map(([k, path]) => [k.replace(/ mutual fund$/, ''), path])
  .sort((a, b) => b[0].length - a[0].length);

// ── SIF house → logo path hand-written map ────────────────────────────────────
// Under SEBI regulations, SIFs (Specialised Investment Funds) must be distinct
// brand entities. Reusing parent MF logos is legally and visually incorrect.
// SIF brands without dedicated SIF logo assets will render using initials fallbacks.
export const SIF_OVERRIDES = {
  // Direct SIF Brand Names (SEBI SIF Names)
  'sapphire sif':                   '/logos/sif-franklintempleton.jpg',
  'sapphire':                       '/logos/sif-franklintempleton.jpg',
  'wsif':                           '/logos/sif-wealthcompanyamc.png',
  'wsif sif':                       '/logos/sif-wealthcompanyamc.png',
  'summit sif':                     '/logos/sif-summit.png',
  'summit':                         '/logos/sif-summit.png',
  'infinity sif':                   '/logos/sif-kotak.webp',
  'infinity':                       '/logos/sif-kotak.webp',
  'platinum sif':                   '/logos/sif-miraeasset.svg',
  'platinum':                       '/logos/sif-miraeasset.svg',
  'redhex sif':                     '/logos/sif-redhex.svg',
  'redhex':                         '/logos/sif-redhex.svg',
  'prism sif':                      '/logos/sif-prism.png',
  'prism':                          '/logos/sif-prism.png',
  'altiva sif':                     '/logos/sif-altiva.svg',
  'altiva':                         '/logos/sif-altiva.svg',
  'apex sif':                       '/logos/sif-apex.png',
  'apex':                           '/logos/sif-apex.png',
  'arthaya sif':                    '/logos/sif-arthaya.png',
  'arthaya':                        '/logos/sif-arthaya.png',
  'arudha sif':                     '/logos/sif-arudha.svg',
  'arudha':                         '/logos/sif-arudha.svg',
  'diviniti sif':                   '/logos/sif-diviniti.png',
  'diviniti':                       '/logos/sif-diviniti.png',
  'dynasif sif':                    '/logos/sif-dynasif.jpg',
  'dynasif':                        '/logos/sif-dynasif.jpg',
  'magnum sif':                     '/logos/sif-magnum.png',
  'magnum':                         '/logos/sif-magnum.png',
  'titanium sif':                   '/logos/sif-titanium.webp',
  'titanium':                       '/logos/sif-titanium.webp',
  'isif sif':                       '/logos/sif-isif.png',
  'isif':                           '/logos/sif-isif.png',
  'qsif sif':                       '/logos/sif-qsif.jpg',
  'qsif':                           '/logos/sif-qsif.jpg',
  'eminence sif':                   '/logos/alphagrepmf.png',
  'eminence':                       '/logos/alphagrepmf.png',
  'msif sif':                       '/logos/mf-mahindramanulifemf-com.png',
  'msif':                           '/logos/mf-mahindramanulifemf-com.png',
  'select sif':                     '/logos/mf-sundarammutual-com.png',
  'select':                         '/logos/mf-sundarammutual-com.png',
  'numa sif':                       '/logos/pms-nuvama-com.png',
  'numa':                           '/logos/pms-nuvama-com.png',

  // AMC / House Name Aliases
  'the wealth company mutual fund': '/logos/sif-wealthcompanyamc.png',
  'franklin templeton mutual fund': '/logos/sif-franklintempleton.jpg',
  'hsbc mutual fund':               '/logos/sif-redhex.svg',
  'mirae asset mutual fund':        '/logos/sif-miraeasset.svg',
  'kotak mahindra mutual fund':     '/logos/sif-kotak.webp',
  'invesco mutual fund':            '/logos/sif-summit.png',
  'jio blackrock mutual fund':      '/logos/sif-prism.png',
};

// ── AMC name normalizer ───────────────────────────────────────────────────────
// Strips common suffixes that differ between the screener API and our map keys
const AMC_STRIP_RE = /\s+(asset management company( limited\.?)?|amc|mutual fund|sif)\s*$/i;

function normalise(name) {
  return (name || '').trim().toLowerCase();
}

// ── Fuzzy first-word fallback ─────────────────────────────────────────────────
// When an exact match fails, try matching by the first significant word.
// This handles "HDFC Asset Management Co. Ltd." → "hdfc mutual fund".
function fuzzyMFLookup(name) {
  const n = normalise(name);
  const firstWord = n.split(/\s+/)[0];
  if (firstWord.length < 3) return null; // too short to be useful
  const hit = Object.entries(mfMap).find(([k]) => k.startsWith(firstWord + ' '));
  return hit ? hit[1] : null;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Resolve a PMS portfolio manager name to a local logo path.
 * @param {string} managerName  e.g. "ASK Investment Managers Limited"
 * @returns {string|null}  e.g. "/logos/pms-askwealth-com.png"  or null
 */
export function getPMSLogo(managerName) {
  if (!managerName) return null;
  return pmsMap[normalise(managerName)] ?? null;
}

/**
 * Resolve an AMC / fund house name to a local logo path.
 * Accepts both the human-readable format from our map ("HDFC Mutual Fund")
 * and the verbose API format ("HDFC Asset Management Company Limited").
 * @param {string} fundHouseName
 * @returns {string|null}
 */
export function getMFLogo(fundHouseName) {
  if (!fundHouseName) return null;
  const n = normalise(fundHouseName);
  // 1. Direct hit
  if (mfMap[n]) return mfMap[n];
  // 2. Strip "Asset Management Company Ltd" suffix and try again
  const stripped = n.replace(AMC_STRIP_RE, '').trim();
  const withMF = stripped + ' mutual fund';
  if (mfMap[withMF]) return mfMap[withMF];
  if (mfMap[stripped]) return mfMap[stripped];
  // 3. Fuzzy first-word match
  return fuzzyMFLookup(n);
}

/**
 * Resolve a SIF fund house name to a local logo path.
 * Tries SIF_OVERRIDES first, then falls back to normalized parent MF logo.
 * @param {string} sifHouseName  e.g. "Franklin Templeton Mutual Fund"
 * @returns {string|null}
 */
export function getSIFLogo(sifHouseName) {
  if (!sifHouseName) return null;
  const n = normalise(sifHouseName);
  if (SIF_OVERRIDES[n]) return SIF_OVERRIDES[n];
  const stripped = n.replace(/\s+(sif|mutual fund|amc)\s*$/i, '').trim();
  if (SIF_OVERRIDES[stripped]) return SIF_OVERRIDES[stripped];
  if (SIF_OVERRIDES[stripped + ' sif']) return SIF_OVERRIDES[stripped + ' sif'];
  return getMFLogo(n) || getMFLogo(stripped);
}

/**
 * Generic resolver — auto-detects type.
 * @param {'mf'|'pms'|'sif'} type
 * @param {string} name
 * @returns {string|null}
 */
export function getProviderLogo(type, name) {
  if (type === 'pms') return getPMSLogo(name);
  if (type === 'sif') return getSIFLogo(name);
  return getMFLogo(name);
}

/**
 * Extract the AMC name from a full scheme string.
 * e.g. "HDFC Mid-Cap Opportunities Fund - Regular Plan - Growth"
 *      → tries "hdfc mutual fund" etc via getMFLogo
 * Returns the logo path or null.
 */
export function getMFLogoFromSchemeName(schemeName) {
  if (!schemeName) return null;
  // Try known MF name prefixes from the map, longest-first for accuracy —
  // see mfEntriesByStrippedLengthDesc above for why the sort matters.
  const n = normalise(schemeName);
  const hit = mfEntriesByStrippedLengthDesc.find(([stripped]) => n.startsWith(stripped));
  if (hit) return hit[1];
  // Fuzzy: try each MF key's first word against the scheme name
  const firstWord = n.split(/[\s-]/)[0];
  const fuzzy = Object.entries(mfMap).find(([k]) => k.startsWith(firstWord + ' '));
  return fuzzy ? fuzzy[1] : null;
}

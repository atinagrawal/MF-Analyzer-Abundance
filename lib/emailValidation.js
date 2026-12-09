/**
 * lib/emailValidation.js
 *
 * Disposable/temp-mail domain check, used by auth.js's signIn callback to
 * reject sign-up/sign-in attempts from throwaway inboxes (e.g. a fake lead
 * signing up with a jysnk.com-style aggregator address) before a Resend
 * verification email is even sent, or before a Google account on such a
 * domain is linked.
 *
 * Mirrors the same fix applied in the InterestTracker repo after a security
 * review flagged an earlier exact-match-only version: wildcard.json entries
 * (e.g. "33mail.com") cover every subdomain too (e.g. "random123.33mail.com"),
 * per the disposable-email-domains package's own docs.
 */

import disposableDomains from 'disposable-email-domains';
import disposableWildcardDomains from 'disposable-email-domains/wildcard.json';

const disposableDomainSet = new Set(disposableDomains);
const disposableWildcardList = disposableWildcardDomains;

export function isDisposableEmail(email) {
  if (!email) return false;
  // Take the segment after the LAST '@' (the actual recipient domain per
  // RFC 5321), not the first -- a quoted local part can legally contain
  // '@'. Strip a trailing dot too: "user@mailinator.com." is the same
  // mailbox as without it, but wouldn't match the list verbatim.
  const domain = email.trim().toLowerCase().split('@').pop()?.replace(/\.+$/, '');
  if (!domain) return false;
  if (disposableDomainSet.has(domain)) return true;
  return disposableWildcardList.some((w) => domain === w || domain.endsWith(`.${w}`));
}

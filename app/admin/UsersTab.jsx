'use client';

import { useState, useEffect, useMemo } from 'react';

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

// Column sort comparators for the desktop table's clickable headers and the
// mobile drill-down's "Sort by" select -- both read/write the same {key, dir}
// state so switching between breakpoints (e.g. rotating a phone) never loses
// the current sort.
const SORT_ACCESSORS = {
  name:            (u) => (u.name || u.email || '').toLowerCase(),
  role:            (u) => u.role || '',
  portfolio_count: (u) => u.portfolio_count || 0,
  last_upload:     (u) => (u.last_upload ? new Date(u.last_upload).getTime() : -Infinity),
  last_active_at:  (u) => (u.last_active_at ? new Date(u.last_active_at).getTime() : -Infinity),
  created_at:      (u) => (u.created_at ? new Date(u.created_at).getTime() : 0),
};

function sortUsers(list, sort) {
  const acc = SORT_ACCESSORS[sort.key] || SORT_ACCESSORS.created_at;
  return [...list].sort((a, b) => {
    const av = acc(a), bv = acc(b);
    if (av < bv) return -sort.dir;
    if (av > bv) return sort.dir;
    return 0;
  });
}

function searchUsers(list, q) {
  const t = q.trim().toLowerCase();
  if (!t) return list;
  return list.filter((u) =>
    (u.name || '').toLowerCase().includes(t) ||
    (u.email || '').toLowerCase().includes(t) ||
    (u.distributor_name || '').toLowerCase().includes(t)
  );
}

const ROLE_STYLES = {
  admin:       { background: '#fff3e0', color: '#e65100', border: '#ffe0b2' },
  distributor: { background: '#e8f5e9', color: '#1b5e20', border: '#c8e6c9' },
  client:      { background: 'var(--s2)', color: 'var(--muted)', border: 'var(--border)' },
  pending:     { background: '#e3f2fd', color: '#1565c0', border: '#bbdefb' },
};

function RoleBadge({ role }) {
  const s = ROLE_STYLES[role] || ROLE_STYLES.client;
  return (
    <span style={{
      fontSize: '.52rem', fontWeight: 800, letterSpacing: '.5px',
      textTransform: 'uppercase', padding: '2px 8px', borderRadius: 4,
      fontFamily: "'JetBrains Mono', monospace",
      background: s.background, color: s.color,
      border: `1px solid ${s.border}`,
    }}>
      {role}
    </span>
  );
}

function BlockedBadge() {
  return (
    <span style={{
      fontSize: '.52rem', fontWeight: 800, letterSpacing: '.5px',
      textTransform: 'uppercase', padding: '2px 8px', borderRadius: 4,
      fontFamily: "'JetBrains Mono', monospace",
      background: '#ffebee', color: 'var(--neg)', border: '1px solid #ffcdd2',
      marginLeft: 4,
    }}>
      Blocked
    </span>
  );
}

function PlanBadge({ plan, planExpiresAt }) {
  if (!plan || plan === 'free') return null;

  if (plan === 'trial') {
    const expires = planExpiresAt ? new Date(planExpiresAt) : null;
    const isActive = expires && expires > new Date();
    if (isActive) {
      const daysLeft = Math.max(1, Math.ceil((expires - new Date()) / 86400000));
      return (
        <span style={{
          fontSize: '.52rem', fontWeight: 800, letterSpacing: '.5px',
          textTransform: 'uppercase', padding: '2px 8px', borderRadius: 4,
          fontFamily: "'JetBrains Mono', monospace",
          background: '#e3f2fd', color: '#1565c0', border: '1px solid #bbdefb',
          marginLeft: 4,
        }}>
          TRIAL · {daysLeft}D LEFT
        </span>
      );
    }
    return (
      <span style={{
        fontSize: '.52rem', fontWeight: 800, letterSpacing: '.5px',
        textTransform: 'uppercase', padding: '2px 8px', borderRadius: 4,
        fontFamily: "'JetBrains Mono', monospace",
        background: 'var(--s2)', color: 'var(--muted)', border: '1px solid var(--border)',
        marginLeft: 4,
      }}>
        TRIAL USED
      </span>
    );
  }

  const isLifetime = plan === 'pro_lifetime' || plan === 'lifetime';
  return (
    <span style={{
      fontSize: '.52rem', fontWeight: 800, letterSpacing: '.5px',
      textTransform: 'uppercase', padding: '2px 8px', borderRadius: 4,
      fontFamily: "'JetBrains Mono', monospace",
      background: isLifetime ? '#e0f7fa' : '#e8f5e9',
      color: isLifetime ? '#006064' : '#1b5e20',
      border: `1px solid ${isLifetime ? '#b2ebf2' : '#c8e6c9'}`,
      marginLeft: 4,
    }}>
      {isLifetime ? 'PRO LIFETIME' : 'PRO'}
    </span>
  );
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function daysSince(d) {
  if (!d) return Infinity;
  return (Date.now() - new Date(d).getTime()) / 86400000;
}

/** Recency dot + label for last_active_at — the only usage signal that
 *  exists for a user beyond what they've explicitly saved (CAS/proposals).
 *  Thresholds mirror the lifecycle-email windows (day 3 nudge, day 14 win-back). */
function ActivityDot({ lastActiveAt }) {
  const days = daysSince(lastActiveAt);
  let color, label;
  if (!lastActiveAt)      { color = 'var(--muted)'; label = 'Never'; }
  else if (days <= 7)     { color = '#2e7d32'; label = 'Active this week'; }
  else if (days <= 30)    { color = '#e65100'; label = 'Active this month'; }
  else                    { color = 'var(--neg)'; label = 'Inactive 30+ days'; }
  return (
    <span title={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, flexShrink: 0 }} />
      <span style={{ fontSize: '.65rem', fontFamily: "'JetBrains Mono', monospace", color: 'var(--muted)' }}>
        {lastActiveAt ? fmtDate(lastActiveAt) : 'Never'}
      </span>
    </span>
  );
}

/** Click-to-edit display name — reused in desktop side panel and mobile drill-down.
 *  Mainly for correcting names entered wrong when a user was added manually (the only
 *  way to fix one before this existed was a direct DB edit). Admin-only, same as the
 *  role/plan controls below: the PATCH endpoint 403s a distributor regardless. */
function EditableName({ user, nameChanging, onNameChange, isAdmin = true }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(user.name || '');

  if (!isAdmin) {
    return <>{user.name || user.email}</>;
  }

  if (!editing) {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        {user.name || user.email}
        <button
          type="button"
          onClick={() => { setDraft(user.name || ''); setEditing(true); }}
          title="Edit name"
          style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '.72rem', color: 'var(--muted)', padding: 0 }}
        >
          ✎
        </button>
      </span>
    );
  }

  const save = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === user.name) { setEditing(false); return; }
    onNameChange(user.id, trimmed);
    setEditing(false);
  };

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <input
        autoFocus
        value={draft}
        disabled={nameChanging === user.id}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') setEditing(false);
        }}
        style={{ fontSize: 'inherit', fontWeight: 'inherit', fontFamily: 'inherit', padding: '2px 6px', border: '1.5px solid var(--g-light)', borderRadius: 5, width: 160 }}
      />
      <button type="button" onClick={save} disabled={nameChanging === user.id} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '.78rem' }}>✓</button>
      <button type="button" onClick={() => setEditing(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '.78rem' }}>✕</button>
    </span>
  );
}

/** Role, Plan, & Distributor dropdowns — reused in desktop side panel and mobile drill-down.
 *  Distributors see read-only badges instead of the selects: reassigning a distributor,
 *  granting Pro, or changing someone's role are admin-only actions (server-enforced —
 *  the PATCH endpoint 403s a distributor regardless — this just avoids showing controls
 *  that wouldn't work). */
function RoleAndPlanSelect({ user, sessionUserId, distributors = [], roleChanging, planChanging, distributorChanging, blockChanging, onRoleChange, onPlanChange, onDistributorChange, onBlockToggle, isAdmin = true }) {
  const [startingTrial, setStartingTrial] = useState(false);
  const [trialDays, setTrialDays] = useState(3);

  if (!isAdmin) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        <div className="admin-role-row">
          <span className="admin-role-row-label">Role</span>
          <RoleBadge role={user.role} />
        </div>
        <div className="admin-role-row">
          <span className="admin-role-row-label">Plan</span>
          {user.plan && user.plan !== 'free' ? <PlanBadge plan={user.plan} planExpiresAt={user.plan_expires_at} /> : <span style={{ fontSize: '.68rem', color: 'var(--muted)' }}>Free</span>}
        </div>
        {user.is_blocked && (
          <div className="admin-role-row">
            <span className="admin-role-row-label">Status</span>
            <BlockedBadge />
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
      <div className="admin-role-row">
        <span className="admin-role-row-label">Role</span>
        <select
          className="admin-role-select"
          value={user.role}
          disabled={roleChanging === user.id || user.id === sessionUserId}
          onChange={e => onRoleChange(user.id, e.target.value)}
        >
          <option value="client">client</option>
          <option value="distributor">distributor</option>
          <option value="admin">admin</option>
        </select>
      </div>

      <div className="admin-role-row">
        <span className="admin-role-row-label">Plan</span>
        <select
          className="admin-role-select"
          value={startingTrial ? '__grant_trial__' : (user.plan || 'free')}
          disabled={planChanging === user.id}
          onChange={e => {
            const next = e.target.value;
            if (next === '__grant_trial__') { setStartingTrial(true); return; }
            setStartingTrial(false);
            onPlanChange(user.id, next);
          }}
        >
          <option value="free">Free Plan</option>
          <option value="pro">Pro Plan</option>
          <option value="pro_lifetime">Pro Lifetime</option>
          <option value="__grant_trial__">Start Trial…</option>
        </select>
      </div>

      {startingTrial && (
        <div className="admin-role-row">
          <span className="admin-role-row-label">Trial length</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <select
              className="admin-role-select"
              value={trialDays}
              onChange={e => setTrialDays(Number(e.target.value))}
            >
              <option value={1}>1 day</option>
              <option value={3}>3 days</option>
              <option value={7}>7 days</option>
            </select>
            <button
              type="button"
              disabled={planChanging === user.id}
              onClick={() => { onPlanChange(user.id, 'trial', trialDays); setStartingTrial(false); }}
              style={{
                fontSize: '.62rem', fontWeight: 800, padding: '6px 12px', borderRadius: 6,
                border: 'none', background: 'var(--g1)', color: '#fff',
                cursor: planChanging === user.id ? 'wait' : 'pointer', whiteSpace: 'nowrap',
              }}
            >
              {planChanging === user.id ? '…' : 'Grant'}
            </button>
            <button
              type="button"
              onClick={() => setStartingTrial(false)}
              style={{
                fontSize: '.62rem', fontWeight: 700, padding: '6px 10px', borderRadius: 6,
                border: '1px solid var(--border)', background: 'none', color: 'var(--muted)', cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="admin-role-row">
        <span className="admin-role-row-label">Assigned MFD</span>
        <select
          className="admin-role-select"
          value={user.distributor_id || ''}
          disabled={distributorChanging === user.id}
          onChange={e => onDistributorChange(user.id, e.target.value)}
        >
          <option value="">Unassigned (None)</option>
          {distributors.map(d => (
            <option key={d.id} value={d.id}>
              {d.name || d.email}
            </option>
          ))}
        </select>
      </div>

      <div className="admin-role-row">
        <span className="admin-role-row-label">Status</span>
        <button
          type="button"
          disabled={blockChanging === user.id || user.id === sessionUserId || user.role === 'admin'}
          title={
            user.id === sessionUserId ? "Can't block your own account"
              : user.role === 'admin' ? "Can't block an administrator account"
              : undefined
          }
          onClick={() => onBlockToggle(user.id, !user.is_blocked)}
          style={{
            fontSize: '.65rem', fontWeight: 700, padding: '6px 12px', borderRadius: 7,
            border: `1.5px solid ${user.is_blocked ? 'var(--border)' : '#ffcdd2'}`,
            background: user.is_blocked ? 'var(--surface)' : '#ffebee',
            color: user.is_blocked ? 'var(--text2)' : 'var(--neg)',
            cursor: (user.id === sessionUserId || user.role === 'admin') ? 'not-allowed' : 'pointer',
            opacity: (user.id === sessionUserId || user.role === 'admin') ? 0.5 : 1,
            fontFamily: 'Raleway, sans-serif',
          }}
        >
          {blockChanging === user.id ? '…' : user.is_blocked ? 'Unblock' : 'Block'}
        </button>
      </div>
    </div>
  );
}

// Mobile has no clickable column headers to sort by, so it gets a plain-
// English "Sort by" select instead -- each option maps to the same {key, dir}
// shape the desktop headers write, so switching viewport width mid-session
// (e.g. rotating a tablet) never loses the current sort.
const MOBILE_SORT_OPTIONS = [
  { label: 'Newest first',        key: 'created_at',     dir: -1 },
  { label: 'Oldest first',        key: 'created_at',     dir:  1 },
  { label: 'Name (A–Z)',          key: 'name',            dir:  1 },
  { label: 'Name (Z–A)',          key: 'name',            dir: -1 },
  { label: 'Most portfolios',     key: 'portfolio_count', dir: -1 },
  { label: 'Most recently active', key: 'last_active_at', dir: -1 },
];

/** Search input + result count — shared between the mobile card list and desktop table. */
function AdminSearchBar({ search, setSearch, resultCount, totalCount, sortSelect }) {
  return (
    <div className="admin-search-bar">
      <input
        className="admin-search-input"
        type="text"
        placeholder="Search by name, email or MFD…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {sortSelect}
      <div className="admin-search-count">
        {search.trim() ? `${resultCount} of ${totalCount}` : totalCount} client{totalCount === 1 ? '' : 's'}
      </div>
    </div>
  );
}

/** Prev/Next pager + page-size select — shared between the mobile card list and desktop table. */
function AdminPager({ curPage, pageCount, pageSize, setPageSize, setPage, total }) {
  if (total === 0) return null;
  const from = curPage * pageSize + 1;
  const to = Math.min(total, (curPage + 1) * pageSize);
  return (
    <div className="admin-pager">
      <div className="admin-pager-info">Showing <b>{from}–{to}</b> of {total}</div>
      <div className="admin-pager-ctrls">
        <button className="admin-pg-btn" disabled={curPage === 0} onClick={() => setPage(curPage - 1)}>‹ Prev</button>
        <span className="admin-pg-now">Page {curPage + 1} / {pageCount}</span>
        <button className="admin-pg-btn" disabled={curPage >= pageCount - 1} onClick={() => setPage(curPage + 1)}>Next ›</button>
      </div>
      <label className="admin-pager-size">Show
        <select value={pageSize} onChange={(e) => setPageSize(+e.target.value)}>
          {PAGE_SIZE_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        per page
      </label>
    </div>
  );
}

/** Clickable, sort-aware column header for the desktop table. */
function SortTh({ label, sortKey, sort, onSort, align = 'center' }) {
  const active = sort.key === sortKey;
  return (
    <th
      onClick={() => onSort(sortKey)}
      className="admin-th-sortable"
      style={{ textAlign: align, color: active ? 'var(--g2)' : undefined }}
      title="Click to sort"
    >
      {label}{active && <span className="admin-th-arrow">{sort.dir === 1 ? ' ↑' : ' ↓'}</span>}
    </th>
  );
}

/** CAS portfolio list — reused in both the desktop side panel and the mobile drill-down. */
function PortfolioList({ selectedUser, portfolios, portsLoading, deletingId, setDeletingId, deleteInFlight, deletePortfolio, notifyMsg, openCompose }) {
  return (
    <>
      <div style={{
        fontSize: '.58rem', fontWeight: 800, letterSpacing: '1.5px',
        textTransform: 'uppercase', color: 'var(--muted)',
        fontFamily: "'JetBrains Mono', monospace", marginBottom: 10,
      }}>
        CAS Portfolios ({portfolios.length})
      </div>
      {portsLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[1, 2].map(i => <div key={i} className="sk" style={{ height: 52, borderRadius: 10 }} />)}
        </div>
      ) : portfolios.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '16px 0' }}>
          <div style={{ fontSize: '.72rem', color: 'var(--muted)', marginBottom: 12 }}>
            No CAS uploads yet
          </div>
          <a
            href={`/cas-tracker?userId=${selectedUser.id}&uname=${encodeURIComponent(selectedUser.name || selectedUser.email || '')}`}
            target="_blank" rel="noopener noreferrer"
            style={{
              display: 'inline-block', fontSize: '.65rem', fontWeight: 700,
              padding: '7px 14px', borderRadius: 7,
              background: 'var(--g1)', color: '#fff',
              textDecoration: 'none', whiteSpace: 'nowrap',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--g2)'}
            onMouseLeave={e => e.currentTarget.style.background = 'var(--g1)'}
          >
            View Manual Holdings →
          </a>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {portfolios.map(p => (
            <div key={p.id} style={{
              padding: '11px 13px', borderRadius: 10,
              border: '1.5px solid var(--border)', background: 'var(--s2)',
              display: 'flex', flexDirection: 'column', gap: 8,
            }}>
              {deletingId === p.id ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: '.68rem', fontWeight: 600, color: 'var(--text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Delete "{p.file_name}"?
                  </span>
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    <button onClick={() => deletePortfolio(p.id)} disabled={deleteInFlight}
                      style={{ fontSize: '.62rem', fontWeight: 800, color: '#fff', background: 'var(--neg)',
                        border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer' }}>
                      {deleteInFlight ? '…' : 'Delete'}
                    </button>
                    <button onClick={() => setDeletingId('')} disabled={deleteInFlight}
                      style={{ fontSize: '.62rem', fontWeight: 700, color: 'var(--muted)', background: 'none',
                        border: '1px solid var(--border)', borderRadius: 6, padding: '5px 10px', cursor: 'pointer' }}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ minWidth: 0 }}>
                    <div
                      title={p.file_name}
                      style={{
                        fontSize: '.74rem', fontWeight: 800, color: 'var(--text)',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        marginBottom: 3,
                      }}
                    >
                      📄 {p.file_name}
                    </div>
                    <div style={{ fontSize: '.58rem', color: 'var(--muted)', fontFamily: "'JetBrains Mono', monospace" }}>
                      {p.pan_count} PAN{p.pan_count !== 1 ? 's' : ''} · {fmtDate(p.uploaded_at)}
                    </div>
                    {p.cas_email && p.cas_email !== (selectedUser.email || '').toLowerCase() && (
                      <div
                        title="Email registered on the CAS statement itself, different from this account's sign-up email"
                        style={{ fontSize: '.58rem', color: 'var(--g2)', fontFamily: "'JetBrains Mono', monospace", marginTop: 2 }}
                      >
                        ✉ CAS email differs: {p.cas_email}
                      </div>
                    )}
                    {p.cas_mobile && (
                      <div
                        title="Mobile number registered on the CAS statement itself"
                        style={{ fontSize: '.58rem', color: 'var(--g2)', fontFamily: "'JetBrains Mono', monospace", marginTop: 2 }}
                      >
                        📱 CAS mobile: {p.cas_mobile}
                      </div>
                    )}
                  </div>

                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    gap: 6, paddingTop: 6, borderTop: '1px solid var(--border)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <button
                        onClick={e => { e.stopPropagation(); openCompose(p); }}
                        title="Email this client"
                        style={{
                          fontSize: '.62rem', fontWeight: 700, padding: '4px 9px', borderRadius: 6,
                          border: '1.5px solid var(--border)', background: 'var(--surface)',
                          color: 'var(--g2)', cursor: 'pointer',
                          display: 'inline-flex', alignItems: 'center', gap: 4,
                          whiteSpace: 'nowrap', fontFamily: 'Raleway, sans-serif',
                        }}
                      >
                        ✉ Email
                      </button>
                      {notifyMsg.id === p.id && (
                        <span style={{
                          fontSize: '.58rem', fontWeight: 800,
                          color: notifyMsg.type === 'ok' ? 'var(--g1)' : 'var(--neg)',
                          whiteSpace: 'nowrap',
                        }}>
                          {notifyMsg.text}
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexShrink: 0 }}>
                      <button
                        onClick={e => { e.stopPropagation(); setDeletingId(p.id); }}
                        title="Delete this CAS upload"
                        style={{
                          fontSize: '.62rem', fontWeight: 700, padding: '4px 8px', borderRadius: 6,
                          border: '1.5px solid var(--border)', background: 'var(--surface)',
                          color: 'var(--muted)', cursor: 'pointer',
                          whiteSpace: 'nowrap', fontFamily: 'Raleway, sans-serif',
                        }}
                        onMouseEnter={e => e.currentTarget.style.color = 'var(--neg)'}
                        onMouseLeave={e => e.currentTarget.style.color = 'var(--muted)'}
                      >
                        🗑
                      </button>
                      <a
                        href={`/cas-tracker?load=${encodeURIComponent(p.blob_key)}`}
                        target="_blank" rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        style={{
                          fontSize: '.65rem', fontWeight: 700, padding: '4px 10px', borderRadius: 6,
                          background: 'var(--g1)', color: '#fff', textDecoration: 'none',
                          whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center',
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = 'var(--g2)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'var(--g1)'}
                      >
                        View →
                      </a>
                    </div>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Compose modal for emailing a client about one of their CAS uploads --
 * either the existing fixed "portfolio ready" template, or a free-text
 * custom message. One send handler (sendCompose, in UsersTab below)
 * branches on mode to call the right API route -- the template path
 * needs no admin-authored content at all, while the custom path needs a
 * subject/message pair -- keeping them as one shared component here, not
 * two near-duplicate modals, since everything else (overlay, header,
 * mode toggle, footer buttons) is identical between them.
 */
function ComposeModal({ user, portfolio, mode, setMode, subject, setSubject, message, setMessage, sending, error, onSend, onClose }) {
  const displayName = user.name || user.email;
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 10000, padding: 16,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--surface)', borderRadius: 14, width: '100%', maxWidth: 480,
          maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,.3)',
          border: '1px solid var(--border)',
        }}
      >
        <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ fontSize: '.95rem', fontWeight: 800, color: 'var(--text)' }}>
            Email {displayName}
          </div>
          <div style={{ fontSize: '.68rem', color: 'var(--muted)', marginTop: 2, fontFamily: "'JetBrains Mono', monospace" }}>
            {user.email} · re: {portfolio.file_name}
          </div>
        </div>

        <div style={{ padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {[['template', 'Portfolio ready'], ['custom', 'Custom message']].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setMode(key)}
                style={{
                  flex: 1, fontSize: '.68rem', fontWeight: 700, padding: '8px 10px', borderRadius: 8,
                  border: '1.5px solid ' + (mode === key ? 'var(--g1)' : 'var(--border)'),
                  background: mode === key ? 'var(--g1)' : 'var(--surface)',
                  color: mode === key ? '#fff' : 'var(--text2)', cursor: 'pointer',
                  fontFamily: 'Raleway, sans-serif',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'template' ? (
            <div style={{ fontSize: '.74rem', color: 'var(--muted)', lineHeight: 1.6 }}>
              Sends the standard "your portfolio is ready" notification for this upload
              ({portfolio.pan_count} PAN{portfolio.pan_count !== 1 ? 's' : ''}, uploaded {fmtDate(portfolio.uploaded_at)}).
              No further input needed.
            </div>
          ) : (
            <>
              <div>
                <label style={{ fontSize: '.62rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
                  Subject
                </label>
                <input
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  style={{
                    width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8,
                    border: '1.5px solid var(--border)', background: 'var(--bg)', color: 'var(--text)',
                    fontSize: '.78rem', fontFamily: 'Raleway, sans-serif', boxSizing: 'border-box',
                  }}
                />
              </div>
              <div>
                <label style={{ fontSize: '.62rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
                  Message
                </label>
                <textarea
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  rows={7}
                  placeholder="Write your message…"
                  style={{
                    width: '100%', marginTop: 4, padding: '10px', borderRadius: 8,
                    border: '1.5px solid var(--border)', background: 'var(--bg)', color: 'var(--text)',
                    fontSize: '.78rem', fontFamily: 'Raleway, sans-serif', resize: 'vertical', boxSizing: 'border-box',
                  }}
                />
              </div>
              <div style={{ fontSize: '.62rem', color: 'var(--muted)' }}>
                Replies go to atin@getabundance.in.
              </div>
            </>
          )}

          {error && (
            <div style={{ fontSize: '.68rem', fontWeight: 700, color: 'var(--neg)' }}>⚠ {error}</div>
          )}
        </div>

        <div style={{ padding: '14px 22px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            onClick={onClose}
            disabled={sending}
            style={{
              fontSize: '.7rem', fontWeight: 700, padding: '8px 16px', borderRadius: 8,
              border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)',
              cursor: sending ? 'not-allowed' : 'pointer', fontFamily: 'Raleway, sans-serif',
            }}
          >
            Cancel
          </button>
          <button
            onClick={onSend}
            disabled={sending || (mode === 'custom' && (!subject.trim() || !message.trim()))}
            style={{
              fontSize: '.7rem', fontWeight: 700, padding: '8px 18px', borderRadius: 8,
              border: 'none', background: 'var(--g1)', color: '#fff',
              cursor: sending ? 'not-allowed' : 'pointer', opacity: sending ? 0.7 : 1,
              fontFamily: 'Raleway, sans-serif',
            }}
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function UsersTab({ session }) {
  const isAdmin = session.user.role === 'admin';
  const [users, setUsers]               = useState([]);
  const [distributors, setDistributors] = useState([]);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [portfolios, setPortfolios]     = useState([]);
  const [portsLoading, setPortsLoading] = useState(false);
  const [roleChanging, setRoleChanging] = useState('');
  const [planChanging, setPlanChanging] = useState('');
  const [distributorChanging, setDistributorChanging] = useState('');
  const [blockChanging, setBlockChanging] = useState('');
  const [nameChanging, setNameChanging] = useState('');
  const [notifyMsg,    setNotifyMsg]    = useState({ id: '', type: '', text: '' });
  const [composePortfolio, setComposePortfolio] = useState(null); // the CAS upload being emailed about, or null when the modal is closed
  const [composeMode,      setComposeMode]      = useState('template');
  const [composeSubject,   setComposeSubject]   = useState('');
  const [composeMessage,   setComposeMessage]   = useState('');
  const [composeSending,   setComposeSending]   = useState(false);
  const [composeError,     setComposeError]     = useState('');
  const [deletingId,     setDeletingId]     = useState('');
  const [deleteInFlight, setDeleteInFlight] = useState(false);
  const [search,   setSearch]   = useState('');
  const [sort,     setSort]     = useState({ key: 'created_at', dir: -1 }); // matches the API's default order (newest first)
  const [page,     setPage]     = useState(0);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    fetch('/api/admin/users')
      .then(r => r.json())
      .then(d => {
        if (d.error) throw new Error(d.error);
        setUsers(d.users || []);
        setDistributors(d.distributors || []);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filteredUsers = useMemo(() => sortUsers(searchUsers(users, search), sort), [users, search, sort]);
  useEffect(() => { setPage(0); }, [search, sort, pageSize]);
  // Sorting/pagination only reorder or re-slice filteredUsers, so a selected
  // client stays a member either way (still fine to leave the side panel /
  // mobile drill-down open while paging past them). Search is different: it
  // can genuinely remove them from the result set, and showing a detail
  // panel for someone no longer in the filtered list the admin can see is
  // confusing -- so close it the moment that happens, on both breakpoints.
  useEffect(() => {
    if (selectedUser && !filteredUsers.some((u) => u.id === selectedUser.id)) {
      setSelectedUser(null);
      setMobileDetailOpen(false);
    }
  }, [filteredUsers, selectedUser]);
  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const curPage = Math.min(page, pageCount - 1);
  const visibleUsers = filteredUsers.slice(curPage * pageSize, curPage * pageSize + pageSize);
  const setSortKey = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === 'name' || key === 'role' ? 1 : -1 }));

  function selectUser(user) {
    setSelectedUser(user);
    setPortfolios([]);
    setPortsLoading(true);
    fetch(`/api/cas/list?userId=${user.id}`)
      .then(r => r.json())
      .then(d => setPortfolios(d.portfolios || []))
      .catch(() => {})
      .finally(() => setPortsLoading(false));
  }

  function selectUserCard(user) {
    selectUser(user);
    setMobileDetailOpen(true);
  }

  function closeDesktopPanel() {
    setSelectedUser(null);
  }

  function closeMobileDrilldown() {
    setMobileDetailOpen(false);
  }

  async function changeRole(userId, newRole) {
    setRoleChanging(userId);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role: newRole }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
      setSelectedUser(prev => prev && prev.id === userId ? { ...prev, role: newRole } : prev);
    } catch (e) { alert(e.message); }
    finally { setRoleChanging(''); }
  }

  async function changePlan(userId, newPlan, trialDays) {
    setPlanChanging(userId);
    try {
      const body = trialDays !== undefined ? { userId, plan: newPlan, trialDays } : { userId, plan: newPlan };
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, plan: newPlan, plan_expires_at: d.planExpiresAt ?? null } : u));
      setSelectedUser(prev => prev && prev.id === userId ? { ...prev, plan: newPlan, plan_expires_at: d.planExpiresAt ?? null } : prev);
    } catch (e) { alert(e.message); }
    finally { setPlanChanging(''); }
  }

  async function changeName(userId, newName) {
    setNameChanging(userId);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, name: newName }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, name: newName } : u));
      setSelectedUser(prev => prev && prev.id === userId ? { ...prev, name: newName } : prev);
    } catch (e) { alert(e.message); }
    finally { setNameChanging(''); }
  }

  async function changeDistributor(userId, distributorId) {
    setDistributorChanging(userId);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, distributorId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      const distObj = distributors.find(x => x.id === distributorId);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, distributor_id: distributorId, distributor_name: distObj?.name } : u));
      setSelectedUser(prev => prev && prev.id === userId ? { ...prev, distributor_id: distributorId, distributor_name: distObj?.name } : prev);
    } catch (e) { alert(e.message); }
    finally { setDistributorChanging(''); }
  }

  async function changeBlocked(userId, blocked) {
    setBlockChanging(userId);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, blocked }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_blocked: blocked } : u));
      setSelectedUser(prev => prev && prev.id === userId ? { ...prev, is_blocked: blocked } : prev);
    } catch (e) { alert(e.message); }
    finally { setBlockChanging(''); }
  }

  // Opens the compose modal for a given CAS upload -- the "Portfolio
  // ready" fixed template and the free-text "Custom message" mode share
  // this one modal (see ComposeModal); which API route gets called is
  // decided in sendCompose() below, by composeMode.
  function openCompose(portfolio) {
    setComposePortfolio(portfolio);
    setComposeMode('template');
    setComposeSubject(`Your mutual fund portfolio — ${selectedUser.name || selectedUser.email}`);
    setComposeMessage('');
    setComposeError('');
  }

  function closeCompose() {
    setComposePortfolio(null);
  }

  async function sendCompose() {
    const portfolio = composePortfolio;
    setComposeSending(true);
    setComposeError('');
    try {
      const url = composeMode === 'template' ? '/api/admin/notify' : '/api/admin/send-custom-email';
      const body = composeMode === 'template'
        ? {
            userId: selectedUser.id, email: selectedUser.email,
            name: selectedUser.name, fileName: portfolio.file_name,
            blobKey: portfolio.blob_key, panCount: portfolio.pan_count,
            uploadedAt: portfolio.uploaded_at,
          }
        : {
            userId: selectedUser.id, email: selectedUser.email,
            name: selectedUser.name, subject: composeSubject, message: composeMessage,
          };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to send');
      setNotifyMsg({ id: portfolio.id, type: 'ok', text: 'Sent ✓' });
      closeCompose();
    } catch (err) {
      setComposeError(err.message);
    } finally {
      setComposeSending(false);
    }
  }

  async function deletePortfolio(id) {
    setDeleteInFlight(true);
    try {
      const res = await fetch('/api/cas/delete', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setPortfolios(prev => prev.filter(p => p.id !== id));
      }
    } catch { /* non-fatal — entry stays, admin can retry */ }
    setDeleteInFlight(false);
    setDeletingId('');
  }

  if (error) return <div className="error-box">⚠ {error}</div>;

  const detailProps = {
    selectedUser, portfolios, portsLoading, deletingId, setDeletingId,
    deleteInFlight, deletePortfolio, notifyMsg, openCompose,
  };

  return (
    <>
      {/* ══ MOBILE / TABLET (<768px) ══ */}
      <div className="admin-mobile-only">
        {mobileDetailOpen && selectedUser ? (
          <div>
            <button className="admin-drilldown-back" onClick={closeMobileDrilldown}>
              ← Back to Users
            </button>
            <div className="table-card">
              <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ fontSize: '.85rem', fontWeight: 800, color: 'var(--text)' }}>
                  <EditableName user={selectedUser} nameChanging={nameChanging} onNameChange={changeName} isAdmin={isAdmin} />
                </div>
                <div style={{ fontSize: '.62rem', color: 'var(--muted)', fontFamily: "'JetBrains Mono', monospace" }}>
                  {selectedUser.email}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
                  <ActivityDot lastActiveAt={selectedUser.last_active_at} />
                  <span style={{ fontSize: '.62rem', color: 'var(--muted)' }}>
                    {selectedUser.proposal_count || 0} proposal{selectedUser.proposal_count === 1 ? '' : 's'}
                  </span>
                </div>
                <a
                  href={`/portfolio?userId=${selectedUser.id}&uname=${encodeURIComponent(selectedUser.name || selectedUser.email || '')}`}
                  target="_blank" rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 10,
                    fontSize: '.68rem', fontWeight: 700, color: 'var(--g1)', textDecoration: 'none',
                    padding: '6px 11px', borderRadius: 7, border: '1.5px solid var(--g-light)', background: 'var(--g-xlight)',
                  }}
                >
                  📊 View Full Dashboard →
                </a>
              </div>
              <div style={{ padding: '12px 16px' }}>
                <RoleAndPlanSelect
                  key={selectedUser.id}
                  user={selectedUser}
                  sessionUserId={session.user.id}
                  distributors={distributors}
                  roleChanging={roleChanging}
                  planChanging={planChanging}
                  distributorChanging={distributorChanging}
                  blockChanging={blockChanging}
                  onRoleChange={changeRole}
                  onPlanChange={changePlan}
                  onDistributorChange={changeDistributor}
                  onBlockToggle={changeBlocked}
                  isAdmin={isAdmin}
                />
                <PortfolioList {...detailProps} />
              </div>
            </div>
          </div>
        ) : (
          <div>
            {!loading && (
              <AdminSearchBar
                search={search} setSearch={setSearch}
                resultCount={filteredUsers.length} totalCount={users.length}
                sortSelect={
                  <select
                    className="admin-mobile-sort-select"
                    value={`${sort.key}:${sort.dir}`}
                    onChange={(e) => {
                      const [key, dir] = e.target.value.split(':');
                      setSort({ key, dir: Number(dir) });
                    }}
                  >
                    {MOBILE_SORT_OPTIONS.map((o) => (
                      <option key={`${o.key}:${o.dir}`} value={`${o.key}:${o.dir}`}>{o.label}</option>
                    ))}
                  </select>
                }
              />
            )}
            {loading ? (
              [...Array(4)].map((_, i) => (
                <div key={i} className="sk" style={{ height: 62, borderRadius: 10, marginBottom: 8 }} />
              ))
            ) : visibleUsers.length === 0 ? (
              <div className="src-text" style={{ padding: '16px 0' }}>No clients match "{search}".</div>
            ) : visibleUsers.map(u => (
              <button key={u.id} className="admin-user-card" onClick={() => selectUserCard(u)}>
                <div className="admin-user-card-avatar">
                  {u.image ? <img src={u.image} alt="" referrerPolicy="no-referrer" /> : (u.name || u.email || '?')[0].toUpperCase()}
                </div>
                <div className="admin-user-card-body">
                  <div className="admin-user-card-name">
                    {u.name || <em style={{ color: 'var(--muted)' }}>Pending</em>}
                    {u.id === session.user.id && <span style={{ fontSize: '.55rem', color: 'var(--muted)', marginLeft: 5 }}>(you)</span>}
                  </div>
                  <div className="admin-user-card-email">{u.email}</div>
                  <div className="admin-user-card-sub">{u.portfolio_count || 0} portfolio{u.portfolio_count === 1 ? '' : 's'} · active {u.last_active_at ? fmtDate(u.last_active_at) : 'never'}</div>
                </div>
                <RoleBadge role={u.role} />
                {u.is_blocked && <BlockedBadge />}
              </button>
            ))}
            {!loading && (
              <AdminPager
                curPage={curPage} pageCount={pageCount} pageSize={pageSize}
                setPageSize={setPageSize} setPage={setPage} total={filteredUsers.length}
              />
            )}
            <div className="src-text">Tap a user to view their CAS uploads and manage their role</div>
          </div>
        )}
      </div>

      {/* ══ DESKTOP (≥768px) ══ */}
      <div className="admin-desktop-only" style={{ display: 'grid', gridTemplateColumns: selectedUser ? '1fr 340px' : '1fr', gap: 20 }}>
        <div className="table-card">
          {!loading && (
            <div style={{ padding: '14px 16px 0' }}>
              <AdminSearchBar
                search={search} setSearch={setSearch}
                resultCount={filteredUsers.length} totalCount={users.length}
              />
            </div>
          )}
          <div className="table-wrap">
            <table className="idx-table" style={{ minWidth: 520 }}>
              <thead>
                <tr>
                  <SortTh label="User" sortKey="name" sort={sort} onSort={setSortKey} align="left" />
                  <SortTh label="Role" sortKey="role" sort={sort} onSort={setSortKey} />
                  <SortTh label="Portfolios" sortKey="portfolio_count" sort={sort} onSort={setSortKey} />
                  <SortTh label="Last Upload" sortKey="last_upload" sort={sort} onSort={setSortKey} />
                  <SortTh label="Last Active" sortKey="last_active_at" sort={sort} onSort={setSortKey} />
                  <SortTh label="Joined" sortKey="created_at" sort={sort} onSort={setSortKey} />
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [...Array(5)].map((_, i) => (
                    <tr key={i}>
                      {[180, 60, 50, 80, 80, 80].map((w, j) => (
                        <td key={j}><div className="sk" style={{ width: w, height: 13 }} /></td>
                      ))}
                    </tr>
                  ))
                ) : visibleUsers.length === 0 ? (
                  <tr><td colSpan={6} style={{ textAlign: 'center', padding: '24px 0', color: 'var(--muted)', fontSize: '.75rem' }}>No clients match "{search}".</td></tr>
                ) : visibleUsers.map(u => (
                  <tr
                    key={u.id}
                    onClick={() => selectUser(u)}
                    style={{ cursor: 'pointer', background: selectedUser?.id === u.id ? 'var(--g-xlight)' : undefined }}
                  >
                    <td style={{ textAlign: 'left', paddingLeft: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                        {u.image ? (
                          <img src={u.image} alt="" width={26} height={26}
                            style={{ borderRadius: '50%', flexShrink: 0 }}
                            referrerPolicy="no-referrer" />
                        ) : (
                          <div style={{
                            width: 26, height: 26, borderRadius: '50%',
                            background: 'var(--s3)', display: 'flex',
                            alignItems: 'center', justifyContent: 'center',
                            fontSize: '.6rem', fontWeight: 800, color: 'var(--g2)',
                          }}>
                            {(u.name || u.email || '?')[0].toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div style={{ fontSize: '.75rem', fontWeight: 700, color: 'var(--text)' }}>
                            {u.name || <em style={{ color: 'var(--muted)' }}>Pending</em>}
                            {u.id === session.user.id && (
                              <span style={{ fontSize: '.52rem', color: 'var(--muted)', marginLeft: 6 }}>(you)</span>
                            )}
                          </div>
                          <div style={{ fontSize: '.58rem', color: 'var(--muted)', fontFamily: "'JetBrains Mono', monospace" }}>
                            {u.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <RoleBadge role={u.role} />
                      <PlanBadge plan={u.plan} planExpiresAt={u.plan_expires_at} />
                      {u.is_blocked && <BlockedBadge />}
                    </td>
                    <td style={{ fontFamily: "'JetBrains Mono', monospace", textAlign: 'right' }}>
                      {u.portfolio_count || 0}
                    </td>
                    <td style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '.65rem' }}>{fmtDate(u.last_upload)}</td>
                    <td><ActivityDot lastActiveAt={u.last_active_at} /></td>
                    <td style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '.65rem' }}>{fmtDate(u.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!loading && (
            <div style={{ padding: '0 16px' }}>
              <AdminPager
                curPage={curPage} pageCount={pageCount} pageSize={pageSize}
                setPageSize={setPageSize} setPage={setPage} total={filteredUsers.length}
              />
            </div>
          )}
          <div className="src-text">Click a row to view that user's CAS uploads and manage their role</div>
        </div>

        {selectedUser && (
          <div className="table-card" style={{
            height: 'fit-content',
            position: 'sticky',
            top: 20,
            maxHeight: 'calc(100vh - 40px)',
            overflowY: 'auto',
          }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '.78rem', fontWeight: 800, color: 'var(--text)' }}>
                    <EditableName user={selectedUser} nameChanging={nameChanging} onNameChange={changeName} isAdmin={isAdmin} />
                  </div>
                  <div style={{ fontSize: '.6rem', color: 'var(--muted)', fontFamily: "'JetBrains Mono', monospace" }}>
                    {selectedUser.email}
                  </div>
                </div>
                <button onClick={closeDesktopPanel}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '.9rem', color: 'var(--muted)', padding: 4 }}>
                  ✕
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
                <ActivityDot lastActiveAt={selectedUser.last_active_at} />
                <span style={{ fontSize: '.62rem', color: 'var(--muted)' }}>
                  {selectedUser.proposal_count || 0} proposal{selectedUser.proposal_count === 1 ? '' : 's'}
                </span>
              </div>
              <a
                href={`/portfolio?userId=${selectedUser.id}&uname=${encodeURIComponent(selectedUser.name || selectedUser.email || '')}`}
                target="_blank" rel="noopener noreferrer"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 10,
                  fontSize: '.68rem', fontWeight: 700, color: 'var(--g1)', textDecoration: 'none',
                  padding: '6px 11px', borderRadius: 7, border: '1.5px solid var(--g-light)', background: 'var(--g-xlight)',
                }}
              >
                📊 View Full Dashboard →
              </a>
            </div>
            <div style={{ padding: '12px 16px' }}>
              <RoleAndPlanSelect
                key={selectedUser.id}
                user={selectedUser}
                sessionUserId={session.user.id}
                distributors={distributors}
                roleChanging={roleChanging}
                planChanging={planChanging}
                distributorChanging={distributorChanging}
                blockChanging={blockChanging}
                onRoleChange={changeRole}
                onPlanChange={changePlan}
                onDistributorChange={changeDistributor}
                onBlockToggle={changeBlocked}
                isAdmin={isAdmin}
              />
              <PortfolioList {...detailProps} />
            </div>
          </div>
        )}
      </div>

      {composePortfolio && (
        <ComposeModal
          user={selectedUser}
          portfolio={composePortfolio}
          mode={composeMode}
          setMode={setComposeMode}
          subject={composeSubject}
          setSubject={setComposeSubject}
          message={composeMessage}
          setMessage={setComposeMessage}
          sending={composeSending}
          error={composeError}
          onSend={sendCompose}
          onClose={closeCompose}
        />
      )}
    </>
  );
}

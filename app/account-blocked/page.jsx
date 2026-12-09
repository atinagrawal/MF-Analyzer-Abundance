'use client';

/**
 * app/account-blocked/page.jsx
 *
 * Shown to a signed-in user whose account has been blocked by an admin
 * (see app/api/admin/users PATCH). Reached two ways: a fresh sign-in
 * attempt is redirected here directly by auth.js's signIn callback, and an
 * already-open session is redirected here client-side by
 * components/BlockedAccountGate.jsx once it notices session.user.blocked.
 * On-site notice only -- no email is sent for this.
 */

import { signOut } from 'next-auth/react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

export default function AccountBlockedPage() {
  return (
    <>
      <div className="container" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <Navbar />
        <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 20px' }}>
          <div style={{
            background: 'var(--surface)', border: '1.5px solid var(--border)', borderTop: '4px solid var(--neg)',
            borderRadius: 'var(--r)', padding: '40px', maxWidth: '420px', width: '100%',
            boxShadow: 'var(--shadow)', textAlign: 'center',
          }}>
            <div style={{ fontSize: '2rem', marginBottom: 14 }}>🚫</div>
            <h1 style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--text)', letterSpacing: '-.3px', marginBottom: 10 }}>
              Account blocked
            </h1>
            <p style={{ fontSize: '.82rem', color: 'var(--muted)', lineHeight: 1.7, marginBottom: 24 }}>
              This account has been blocked and can't be used right now.
              If you think this is a mistake, please contact support to restore access.
            </p>
            <a
              href="mailto:atin@getabundance.in"
              style={{
                display: 'inline-block', fontSize: '.8rem', fontWeight: 800, color: '#fff',
                background: 'var(--g1)', padding: '11px 22px', borderRadius: 10,
                textDecoration: 'none', marginBottom: 14,
              }}
            >
              Contact support
            </a>
            <div>
              <button
                onClick={() => signOut({ callbackUrl: '/' })}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  fontSize: '.72rem', color: 'var(--muted)', fontFamily: 'Raleway, sans-serif',
                  textDecoration: 'underline', padding: '4px 0',
                }}
              >
                Sign out
              </button>
            </div>
          </div>
        </main>
      </div>
      <Footer />
    </>
  );
}

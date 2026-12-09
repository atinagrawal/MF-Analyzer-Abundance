'use client';

/**
 * components/BlockedAccountGate.jsx
 *
 * Catches a user who gets blocked (see app/api/admin/users PATCH) while
 * already signed in -- auth.js's signIn callback only re-runs on their
 * NEXT sign-in attempt, so an open session needs this client-side check
 * instead. Redirects to /account-blocked, which explains the block and
 * points them to support (on-site only, no email).
 *
 * Rendered once at the root layout (inside AuthProvider), same as
 * ProfileCompletionGate, so it applies across the whole app.
 */

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';

const EXEMPT_PATHS = ['/account-blocked', '/login'];

export default function BlockedAccountGate() {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status !== 'authenticated') return;
    if (!session?.user?.blocked) return;
    if (pathname.startsWith('/api/')) return;
    if (EXEMPT_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return;

    router.replace('/account-blocked');
  }, [status, session, pathname, router]);

  return null;
}

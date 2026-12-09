/**
 * app/api/admin/users/route.js
 *
 * GET /api/admin/users
 * Admin: returns every user. Distributor: returns only clients assigned to
 * or created by them (distributor_id/created_by), and an empty
 * `distributors` list — the "Assigned MFD" reassignment control is
 * admin-only, so there's no reason to hand a distributor the full roster.
 * Sorted by most recent sign-in first.
 */

import { auth } from '@/auth';
import pool      from '@/lib/db';

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) return Response.json({ error: 'Unauthorised' }, { status: 401 });
    const role = session.user.role;
    if (role !== 'admin' && role !== 'distributor') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const isAdmin = role === 'admin';

    const result = await pool.query(`
      SELECT
        u.id,
        u.name,
        u.email,
        u.image,
        u.role,
        u.plan,
        u.plan_expires_at,
        u.is_blocked,
        u.distributor_id,
        d.name AS distributor_name,
        u.created_at,
        u.last_active_at,
        COUNT(DISTINCT cp.id)::int AS portfolio_count,
        MAX(cp.uploaded_at) AS last_upload,
        COUNT(DISTINCT p.id)::int AS proposal_count
      FROM users u
      LEFT JOIN cas_portfolios cp ON cp.user_id = u.id
      LEFT JOIN proposals p ON p.user_id = u.id
      LEFT JOIN users d ON d.id = u.distributor_id
      ${isAdmin ? '' : 'WHERE u.distributor_id = $1 OR u.created_by = $1'}
      GROUP BY u.id, d.name
      ORDER BY u.created_at DESC
    `, isAdmin ? [] : [session.user.id]);

    const dists = isAdmin ? await pool.query(`
      SELECT id, name, email FROM users
      WHERE role = 'distributor' OR role = 'admin'
      ORDER BY name ASC
    `) : { rows: [] };

    return Response.json({ users: result.rows, distributors: dists.rows, isAdmin });

  } catch (err) {
    console.error('[admin/users]', err.name, err.message);
    return Response.json({ error: err.message }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/users
 * Body: { userId, role?, plan?, trialDays?, distributorId?, name?, blocked? }
 * Updates a user's role, plan (trialDays required and must be an integer
 * 1-30 when plan === 'trial'), assigned distributor, display name, and/or
 * blocked status. Display name exists mainly to correct names entered wrong
 * when a user was added manually (e.g. an admin typing a login password
 * into the name field by mistake), since nothing else in the app currently
 * lets that be fixed without a direct DB edit. Blocking is enforced in
 * auth.js's signIn/session callbacks -- see components/BlockedAccountGate.jsx
 * for the on-site notice an already-signed-in user sees once blocked.
 */
export async function PATCH(req) {
  try {
    const session = await auth();
    if (!session?.user?.id)            return Response.json({ error: 'Unauthorised' }, { status: 401 });
    if (session.user.role !== 'admin') return Response.json({ error: 'Forbidden' },     { status: 403 });

    const { userId, role, plan, trialDays, distributorId, name, blocked } = await req.json();
    const VALID_ROLES = ['client', 'distributor', 'admin'];
    const VALID_PLANS = ['free', 'pro', 'pro_lifetime', 'lifetime', 'trial'];

    if (!userId) {
      return Response.json({ error: 'userId is required' }, { status: 400 });
    }

    if (name !== undefined) {
      const trimmed = String(name).trim();
      if (!trimmed) {
        return Response.json({ error: 'Name cannot be empty' }, { status: 400 });
      }
      await pool.query('UPDATE users SET name = $1 WHERE id = $2', [trimmed, userId]);
    }

    if (role) {
      if (!VALID_ROLES.includes(role)) {
        return Response.json({ error: 'Invalid role' }, { status: 400 });
      }
      // Prevent removing your own admin role
      if (userId === session.user.id && role !== 'admin') {
        return Response.json({ error: 'Cannot demote yourself' }, { status: 400 });
      }
      await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, userId]);
    }

    let planExpiresAt;
    if (plan !== undefined) {
      if (plan !== null && !VALID_PLANS.includes(plan)) {
        return Response.json({ error: 'Invalid plan' }, { status: 400 });
      }
      if (plan === 'trial') {
        const days = Number(trialDays);
        if (!Number.isInteger(days) || days < 1 || days > 30) {
          return Response.json({ error: 'trialDays must be an integer between 1 and 30' }, { status: 400 });
        }
        const { rows } = await pool.query(
          `UPDATE users SET plan = 'trial', plan_expires_at = NOW() + ($1 || ' days')::interval WHERE id = $2 RETURNING plan_expires_at`,
          [days, userId]
        );
        planExpiresAt = rows[0].plan_expires_at;
      } else {
        // Free/Pro/Pro Lifetime granted here are always permanent -- clear
        // any leftover plan_expires_at (e.g. from a prior trial) so it can't
        // be misread later as an already-expired grant. See
        // docs/superpowers/specs/2026-08-17-pro-trial-mechanism-design.md
        // ("Background") for the exact bug this prevents.
        await pool.query('UPDATE users SET plan = $1, plan_expires_at = NULL WHERE id = $2', [plan, userId]);
        planExpiresAt = null;
      }
    }

    if (distributorId !== undefined) {
      const targetDistributor = distributorId ? distributorId : null;
      await pool.query('UPDATE users SET distributor_id = $1 WHERE id = $2', [targetDistributor, userId]);
    }

    if (blocked !== undefined) {
      if (typeof blocked !== 'boolean') {
        return Response.json({ error: 'Invalid blocked value' }, { status: 400 });
      }
      if (blocked && userId === session.user.id) {
        return Response.json({ error: 'Cannot block your own account' }, { status: 400 });
      }
      if (blocked) {
        const { rows } = await pool.query('SELECT role FROM users WHERE id = $1', [userId]);
        if (rows[0]?.role === 'admin') {
          return Response.json({ error: 'Cannot block an administrator account' }, { status: 400 });
        }
      }
      await pool.query('UPDATE users SET is_blocked = $1 WHERE id = $2', [blocked, userId]);
    }

    return Response.json({
      ok: true, userId, role, plan, distributorId, name, blocked,
      planExpiresAt: plan !== undefined ? planExpiresAt : undefined,
    });

  } catch (err) {
    console.error('[admin/users PATCH]', err.name, err.message);
    return Response.json({ error: err.message }, { status: 500 });
  }
}

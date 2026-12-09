/**
 * scripts/migrate-user-blocking.mjs
 *
 * One-time migration: adds users.is_blocked -- lets an admin block a user
 * (e.g. a fake/spam signup) from using the site. See app/api/admin/users/
 * route.js (PATCH) for how it's set, auth.js for sign-in/session enforcement,
 * and components/BlockedAccountGate.jsx for the on-site notice shown to an
 * already-signed-in user who gets blocked mid-session.
 *
 * Usage:
 *   node scripts/migrate-user-blocking.mjs
 * Env: POSTGRES_URL (required; auto-loaded from .env.local if not already set).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.POSTGRES_URL) {
  const envPath = path.resolve(__dirname, '../.env.local');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      if (line.startsWith('POSTGRES_URL=')) {
        process.env.POSTGRES_URL = line.slice('POSTGRES_URL='.length).trim().replace(/^["']|["']$/g, '');
        break;
      }
    }
  }
}

async function main() {
  const pgUrl = process.env.POSTGRES_URL;
  if (!pgUrl) {
    console.error('POSTGRES_URL is required.');
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });

  console.log('[migrate] adding users.is_blocked...');
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT false`);

  console.log('[migrate] done.');
  await pool.end();
}

main().catch(e => { console.error(e); process.exit(1); });

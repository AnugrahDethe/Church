import { env } from './config/env';
import fs from 'fs';
import path from 'path';

async function runMigration() {
  console.log('Running migration on Supabase project:', env.SUPABASE_URL);

  const sqlPath = path.resolve(__dirname, '../../database/migrations/011_announcements.sql');
  const sqlContent = fs.readFileSync(sqlPath, 'utf8');

  // Try 1: Supabase Management SQL API endpoint if project ref can be queried
  const projectRef = env.SUPABASE_URL.replace('https://', '').split('.')[0];
  console.log('Project Ref:', projectRef);

  // Try Supabase SQL query API (Supabase Platform)
  try {
    const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/sql`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: sqlContent }),
    });
    const text = await res.text();
    console.log('Management API response status:', res.status, 'body:', text);
  } catch (err: any) {
    console.error('Management API call failed:', err.message);
  }

  // Try 2: Supabase pg_meta / sql endpoint on project
  try {
    const res = await fetch(`${env.SUPABASE_URL}/pg/query`, {
      method: 'POST',
      headers: {
        'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: sqlContent }),
    });
    const text = await res.text();
    console.log('Project /pg/query status:', res.status, 'body:', text);
  } catch (err: any) {
    console.error('/pg/query failed:', err.message);
  }
}

runMigration().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});

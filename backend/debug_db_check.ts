import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.join(process.cwd(), '.env') });
const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
async function main() {
  console.log('SUPABASE_URL:', supabaseUrl ? 'set' : 'MISSING');
  const { data: orgs } = await supabase.from('organizations').select('id, name');
  console.log('ORGS:', JSON.stringify(orgs));
  const { data: offs, error: e1 } = await supabase.from('offering_collections').select('id,organization_id,total_amount,created_at').order('created_at',{ascending:false}).limit(5);
  console.log('OFFERINGS error:', e1?.message);
  console.log('OFFERINGS count:', offs?.length, JSON.stringify(offs));
  const { data: debs, error: e2 } = await supabase.from('debit_expenses').select('id,organization_id,amount,created_at').order('created_at',{ascending:false}).limit(5);
  console.log('DEBITS error:', e2?.message);
  console.log('DEBITS count:', debs?.length, JSON.stringify(debs));
}
main().catch(console.error).finally(()=>process.exit(0));

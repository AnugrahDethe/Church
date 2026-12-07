import { supabaseAdmin } from './src/config/supabase';

async function checkDb() {
  const { data: memberships, error: memErr } = await supabaseAdmin.from('memberships').select('*');
  console.log('Memberships:', JSON.stringify(memberships, null, 2));

  const { data: roles, error: rolesErr } = await supabaseAdmin.from('roles').select('*').eq('organization_id', '31bff873-4019-4544-b586-64baaba77b20');
  console.log('Org Roles:', JSON.stringify(roles, null, 2));
}

checkDb().catch(console.error);

import { supabaseAdmin } from './src/config/supabase';

async function checkDb() {
  console.log('--- Checking DB State ---');
  
  const { data: orgs, error: orgErr } = await supabaseAdmin.from('organizations').select('*');
  console.log('Orgs:', orgs?.length, orgErr);
  
  if (orgs && orgs.length > 0) {
    console.log('Latest Org:', orgs[orgs.length - 1]);
  }

  const { data: roles, error: rolesErr } = await supabaseAdmin.from('roles').select('*').is('organization_id', null);
  console.log('System Roles:', roles?.length, rolesErr);

  const { data: memberships, error: memErr } = await supabaseAdmin.from('memberships').select('*');
  console.log('Memberships:', memberships?.length, memErr);
}

checkDb().catch(console.error);

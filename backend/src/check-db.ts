import { supabaseAdmin } from './config/supabase';

async function main() {
  console.log('--- CHECKING SUPABASE TABLES ---');
  
  const { data: orgs, error: orgErr } = await supabaseAdmin.from('organizations').select('id, name');
  console.log('Organizations:', orgs, 'Error:', orgErr);

  const { data: offs, error: offErr } = await supabaseAdmin.from('offering_collections').select('*');
  console.log('Offering Collections count:', offs?.length, 'Offerings:', offs, 'Error:', offErr);

  const { data: debs, error: debErr } = await supabaseAdmin.from('debit_expenses').select('*');
  console.log('Debit Expenses count:', debs?.length, 'Debits:', debs, 'Error:', debErr);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});

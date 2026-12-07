const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function clearRecords() {
  console.log('Clearing all offering_collections and debit_expenses records...');

  // 1. Delete all offering_collections
  const { data: offData, error: offError } = await supabaseAdmin
    .from('offering_collections')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000');

  if (offError) {
    console.error('Error deleting offering collections:', offError);
  } else {
    console.log('✅ Successfully cleared all offering_collections records.');
  }

  // 2. Delete all debit_expenses
  const { data: debData, error: debError } = await supabaseAdmin
    .from('debit_expenses')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000');

  if (debError) {
    console.error('Error deleting debit expenses:', debError);
  } else {
    console.log('✅ Successfully cleared all debit_expenses records.');
  }

  console.log('Done!');
}

clearRecords().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

import { createClient } from '@supabase/supabase-js';
import { CONFIG } from '../constants/config';
import { authenticatedFetch, supabase } from '../lib/supabase';
import { useAuthStore } from '../store/auth.store';

export type FinancePreview = {
  church: string; credits: number; debits: number; inflow: string; outflow: string;
  token: string; receipts: number;
};

function failure(error: {code?: string; message: string}) {
  if (error.message === 'CHECK_REMAINING') return new Error('partial');
  if (error.message === 'OWNER_REQUIRED') return new Error('owner');
  if (error.message === 'FINANCE_CHANGED') return new Error('changed');
  return new Error('failed');
}

export async function previewFinance(orgId: string): Promise<FinancePreview> {
  const response = await authenticatedFetch(CONFIG.API_URL + '/accounts/reset', {}, orgId);
  const preview = await response.json();
  if (!response.ok) throw failure(preview);
  if (!preview.token || preview.church !== orgId || typeof preview.receipts !== 'number') throw new Error('failed');
  return preview;
}

export async function resetFinance(orgId: string, preview: FinancePreview, password: string) {
  const confirmation = 'DELETE_WITH_RECEIPTS';
  const { data: { session } } = await supabase.auth.getSession();
  const sameChurch = () => useAuthStore.getState().activeOrganizationId === orgId &&
    useAuthStore.getState().profile?.id === session?.user.id;
  if (!session?.user.email || !sameChurch() || preview.church !== orgId || !password) {
    throw new Error('failed');
  }
  // Confirm with Supabase directly without replacing the main app session.
  const proof = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
      storageKey: 'faithly-finance-confirmation' },
  });
  const login = await proof.auth.signInWithPassword({ email: session.user.email, password });
  if (login.error) throw new Error(login.error.code === 'invalid_credentials' ? 'password' : 'failed');
  try {
    if (login.data.user.id !== session.user.id || !sameChurch()) throw new Error('failed');
    if (!login.data.session) throw new Error('failed');
    const response = await fetch(CONFIG.API_URL + '/accounts/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-organization-id': orgId,
        Authorization: 'Bearer ' + login.data.session.access_token },
      body: JSON.stringify({ token: preview.token, confirmation }),
    });
    const result = await response.json();
    if (!response.ok) throw failure(result);
    if (result.church !== orgId || result.credits !== preview.credits || result.debits !== preview.debits || result.receipts !== preview.receipts) {
      throw new Error('partial');
    }
  } finally {
    await proof.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
}

import { downloadPersisted, persistedLink, persistReceipt, receiptVersions } from '../../src/domains/debits/receipt-storage';
import { supabaseAdmin } from '../../src/config/supabase';

jest.mock('../../src/config/env', () => ({
  env: { API_VERSION: 'v1', SUPABASE_SERVICE_ROLE_KEY: 'test-only' },
}));
jest.mock('../../src/config/supabase', () => ({
  supabaseAdmin: { storage: { from: jest.fn(), getBucket: jest.fn() } },
}));

describe('Receipt hyperlinks after deployment', () => {
  const storage = supabaseAdmin.storage;
  const bucket = { list: jest.fn(), download: jest.fn(), upload: jest.fn() };
  beforeEach(() => {
    jest.resetAllMocks();
    (storage.from as jest.Mock).mockReturnValue(bucket);
  });

  it('downloads a private receipt from storage and rejects modified or stale URLs', async () => {
    (storage.getBucket as jest.Mock).mockResolvedValue({ data: { public: false } });
    bucket.upload.mockResolvedValue({ error: null });
    const bytes = Buffer.from('sample');
    await persistReceipt('org', 'debit', bytes, 'jpeg');
    expect(bucket.upload).toHaveBeenCalledWith('org/debit', bytes, {
      contentType: 'image/jpeg', upsert: true,
    });
    const listing = (version: string) => ({
      data: [{ name: 'debit', id: 'file', updated_at: version }],
    });
    bucket.list.mockResolvedValue(listing('v1'));
    bucket.download.mockResolvedValue({ data: new Blob(['sample'], { type: 'image/jpeg' }) });
    const versions = await receiptVersions('org');
    const url = persistedLink('https://example.org', 'DEB-1', 'org', 'debit', versions.get('debit')!);
    const query = Object.fromEntries(new URL(url).searchParams);
    expect(await downloadPersisted('DEB-1', { ...query, org: 'other' })).toBeUndefined();
    expect(bucket.download).not.toHaveBeenCalled();
    expect(await downloadPersisted('DEB-1', query)).toEqual({ buffer: bytes, extension: 'jpeg' });
    bucket.list.mockResolvedValue(listing('v2'));
    expect(await downloadPersisted('DEB-1', query)).toBeUndefined();
  });

  it('refuses to upload to a public bucket', async () => {
    (storage.getBucket as jest.Mock).mockResolvedValue({ data: { public: true } });
    await expect(persistReceipt('org', 'debit', Buffer.from('image'), 'png')).rejects.toThrow('private');
    expect(bucket.upload).not.toHaveBeenCalled();
  });
});

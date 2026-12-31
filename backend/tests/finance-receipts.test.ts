import { randomUUID } from 'node:crypto';
import { receiptPlan, removeReceipts } from '../src/domains/accounts/finance-receipts';

const mockList = jest.fn();
const mockRemove = jest.fn();
jest.mock('../src/config/supabase', () => ({
  supabaseAdmin: { storage: {
    getBucket: async () => ({ error: null }),
    from: () => ({ list: mockList, remove: mockRemove }),
  } },
}));
jest.mock('../src/domains/debits/debit.service', () => ({
  RECEIPT_STORAGE_DIR: 'fixtures', receiptImageStore: new Map(),
}));
const mockUnlink = jest.fn();
jest.mock('node:fs', () => ({ promises: {
  readdir: async () => ['DEB-20261230-1.jpg', 'DEB-20261230-2.jpg'],
  lstat: async () => ({ isFile: () => true, mtimeMs: 1 }),
  unlink: (file: string) => mockUnlink(file),
} }));

test('purges church orphan receipts and only the linked local receipt', async () => {
  const church = randomUUID();
  const orphan = randomUUID();
  mockList.mockResolvedValueOnce({ data: [{ id: 'a', name: orphan }, { id: 'b', name: 'other.txt' }] })
    .mockResolvedValueOnce({ data: [] });
  mockRemove.mockResolvedValue({ error: null });
  const plan = await receiptPlan(church, new Map([[randomUUID(), 'DEB-20261230-1']]));
  expect(plan.count).toBe(2);
  await removeReceipts(church, plan);
  expect(mockList).toHaveBeenCalledWith(church, expect.anything());
  expect(mockRemove).toHaveBeenCalledWith([church + '/' + orphan]);
  expect(mockUnlink).toHaveBeenCalledTimes(1);
  expect(mockUnlink).toHaveBeenCalledWith(expect.stringMatching(/DEB-20261230-1\.jpg$/));
});

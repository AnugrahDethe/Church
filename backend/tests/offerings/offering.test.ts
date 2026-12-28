jest.mock('../../src/config/supabase', () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { name: 'Grace Church' } }) }) }),
    }),
  },
}));
import { workbookPart } from '../workbook';
import { offeringService } from '../../src/domains/offerings/offering.service';
import {
  createOfferingSchema,
  updateOfferingSchema,
} from '../../src/domains/offerings/offering.schema';

describe('Cash Offering Collection Unit Tests', () => {
  describe('1. Server-side Total Calculation', () => {
    it('should accurately calculate total from denomination quantities', () => {
      const quantities = {
        qty_1: 20,    // 20
        qty_2: 15,    // 30
        qty_5: 30,    // 150
        qty_10: 25,   // 250
        qty_20: 20,   // 400
        qty_50: 10,   // 500
        qty_100: 15,  // 1500
        qty_200: 5,   // 1000
        qty_500: 4,   // 2000
      };

      const total = offeringService.calculateTotal(quantities);
      expect(total).toBe(5850);
    });

    it('should treat undefined or empty quantities as 0', () => {
      const quantities = {
        qty_500: 2,
      };

      const total = offeringService.calculateTotal(quantities);
      expect(total).toBe(1000);
    });
  });

  describe('2. Zod Validation Rules', () => {
    it('should accept valid offering data', () => {
      const validData = {
        collection_date: '2026-09-22',
        location: 'Panvel',
        qty_1: 20,
        qty_2: 15,
        qty_5: 30,
        qty_10: 25,
        qty_20: 20,
        qty_50: 10,
        qty_100: 15,
        qty_200: 5,
        qty_500: 4,
      };

      const parsed = createOfferingSchema.safeParse(validData);
      expect(parsed.success).toBe(true);
    });

    it('should reject negative quantities', () => {
      const invalidData = {
        collection_date: '2026-09-22',
        location: 'Panvel',
        qty_500: -2,
      };

      const parsed = createOfferingSchema.safeParse(invalidData);
      expect(parsed.success).toBe(false);
    });

    it('should reject if all denomination quantities are 0', () => {
      const zeroData = {
        collection_date: '2026-09-22',
        location: 'Rasayani',
        qty_1: 0,
        qty_500: 0,
      };

      const parsed = createOfferingSchema.safeParse(zeroData);
      expect(parsed.success).toBe(false);
    });

    it('should reject missing location', () => {
      const missingLoc = {
        collection_date: '2026-09-22',
        location: '',
        qty_500: 1,
      };

      const parsed = createOfferingSchema.safeParse(missingLoc);
      expect(parsed.success).toBe(false);
    });
  });

  describe('3. Excel / Spreadsheet Export Generation', () => {
    it('should generate an XLSX sheet with collection date, total and location', async () => {
      // Mock getOfferings
      jest.spyOn(offeringService, 'getOfferings').mockResolvedValueOnce([
        {
          id: 'test-uuid-1',
          organization_id: 'org-1',
          collection_reference: 'OFF-20260922-001',
          collection_date: '2026-09-22',
          location: 'Panvel',
          qty_1: 20,
          qty_2: 15,
          qty_5: 30,
          qty_10: 25,
          qty_20: 20,
          qty_50: 10,
          qty_100: 15,
          qty_200: 5,
          qty_500: 4,
          total_amount: 5850,
          created_by: 'user-1',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          profiles: {
            id: 'user-1',
            full_name: 'Admin Test',
            avatar_url: null,
          },
        },
      ]);

      const result = await offeringService.exportOfferingsToSpreadsheet('org-1');
      expect(result.buffer).toBeDefined();
      expect(result.contentType).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

      const xmlContent = workbookPart(result.buffer, 'xl/worksheets/sheet2.xml');
      expect(xmlContent).toContain('2026-09-22');
      expect(xmlContent).toContain('5850');
      expect(xmlContent).toContain('Panvel');
    });
  });
});

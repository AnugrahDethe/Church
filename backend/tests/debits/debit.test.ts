import { workbookPart } from '../workbook';
import { createDebitSchema } from '../../src/domains/debits/debit.schema';
import { buildGenuineDebitXlsx, DebitExportItem } from '../../src/domains/debits/debit.xlsx.generator';

describe('Cash Debit / Expense Feature Unit Tests', () => {
  describe('Zod Validation', () => {
    it('should validate a valid debit input', () => {
      const input = {
        debit_date: '2026-09-22',
        expense: 'Electricity Bill',
        description: 'September church power bill',
        paid_to: 'MSEDCL',
        payment_method: 'UPI',
        amount: 2500,
      };

      const parsed = createDebitSchema.parse(input);
      expect(parsed.expense).toBe('Electricity Bill');
      expect(parsed.amount).toBe(2500);
      expect(parsed.payment_method).toBe('UPI');
    });

    it('should reject negative or zero amount', () => {
      expect(() => {
        createDebitSchema.parse({
          expense: 'Repairs',
          payment_method: 'Cash',
          amount: 0,
        });
      }).toThrow();

      expect(() => {
        createDebitSchema.parse({
          expense: 'Repairs',
          payment_method: 'Cash',
          amount: -500,
        });
      }).toThrow();
    });

    it('should reject invalid payment method', () => {
      expect(() => {
        createDebitSchema.parse({
          expense: 'Sound Cable',
          payment_method: 'Cryptocurrency',
          amount: 1000,
        });
      }).toThrow();
    });

    it('should trim whitespace from expense and description', () => {
      const parsed = createDebitSchema.parse({
        expense: '   Church Chairs   ',
        description: '   Plastic chairs for prayer hall   ',
        paid_to: '   Furniture Mart   ',
        payment_method: 'Bank Transfer',
        amount: 15000,
      });

      expect(parsed.expense).toBe('Church Chairs');
      expect(parsed.description).toBe('Plastic chairs for prayer hall');
      expect(parsed.paid_to).toBe('Furniture Mart');
    });
  });

  describe('Genuine OpenXML .xlsx Generator with Embedded Images', () => {
    it('should generate a valid binary .xlsx buffer with Summary and Debit Expenses sheets', () => {
      const debits: DebitExportItem[] = [
        {
          id: 'deb-1',
          debit_reference: 'DEB-20260922-001',
          debit_date: '2026-09-22',
          expense: 'Electricity Bill',
          description: 'Power bill payment',
          paid_to: 'MSEDCL',
          payment_method: 'UPI',
          amount: 2500,
          receipt_url: null,
        },
        {
          id: 'deb-2',
          debit_reference: 'DEB-20260922-002',
          debit_date: '2026-09-22',
          expense: 'Food & Refreshments',
          description: 'Sunday fellowship tea & snacks',
          paid_to: 'Caterer',
          payment_method: 'Cash',
          amount: 1200,
          receipt_url: 'https://example.org/receipt?sig=test&id=2',
        },
      ];

      const buffer = buildGenuineDebitXlsx('Grace Church', debits);

      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(500);

      const sheet = workbookPart(buffer, 'xl/worksheets/sheet2.xml');
      expect(sheet).toContain('Download receipt');
      expect(sheet).toContain('No Receipt');
      expect(sheet).toContain('<hyperlink ref="H4" r:id="rId1"/>');
      expect(sheet).not.toContain('<hyperlink ref="H3"');
      expect(workbookPart(buffer, 'xl/worksheets/_rels/sheet2.xml.rels'))
        .toContain('https://example.org/receipt?sig=test&amp;id=2');

      // Verify ZIP standard signature (PK\x03\x04)
      expect(buffer[0]).toBe(0x50);
      expect(buffer[1]).toBe(0x4b);
      expect(buffer[2]).toBe(0x03);
      expect(buffer[3]).toBe(0x04);
    });
  });
});

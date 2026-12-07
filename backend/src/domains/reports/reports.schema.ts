import { z } from 'zod';

export const reportQuerySchema = z.object({
  period: z
    .enum([
      'ALL_TIME',
      'THIS_YEAR',
      'PREVIOUS_YEAR',
      'THIS_FY',
      'PREVIOUS_FY',
      'THIS_MONTH',
      'PREVIOUS_MONTH',
      'THIS_QUARTER',
      'PREVIOUS_QUARTER',
      'LAST_3_MONTHS',
      'LAST_6_MONTHS',
      'LAST_12_MONTHS',
      'CUSTOM',
    ])
    .optional(),
  year: z.string().optional(),
  financialYear: z.string().optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)')
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)')
    .optional(),
});

export type ReportQueryInput = z.infer<typeof reportQuerySchema>;

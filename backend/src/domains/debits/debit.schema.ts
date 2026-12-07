import { z } from 'zod';

export const VALID_PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Other'] as const;

export const createDebitSchema = z.object({
  debit_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional()
    .default(() => new Date().toISOString().split('T')[0]),
  expense: z
    .string()
    .trim()
    .min(1, 'Expense name is required')
    .max(255, 'Expense name is too long'),
  description: z.string().trim().max(1000, 'Description is too long').optional(),
  paid_to: z.string().trim().max(255, 'Paid to is too long').optional(),
  payment_method: z.enum(VALID_PAYMENT_METHODS, {
    errorMap: () => ({ message: 'Payment method must be Cash, UPI, Bank Transfer, or Other' }),
  }),
  amount: z.coerce
    .number({ invalid_type_error: 'Amount must be a valid number' })
    .positive('Amount must be greater than 0'),
  receipt_image: z.string().optional(), // Base64 data string for Excel embedding
});

export const updateDebitSchema = z.object({
  debit_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional(),
  expense: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(1000).optional(),
  paid_to: z.string().trim().max(255).optional(),
  payment_method: z.enum(VALID_PAYMENT_METHODS).optional(),
  amount: z.coerce.number().positive().optional(),
  receipt_image: z.string().optional(),
});

export const debitQuerySchema = z.object({
  search: z.string().optional(),
  payment_method: z.string().optional(),
  date: z.string().optional(),
  from_date: z.string().optional(),
  to_date: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type CreateDebitInput = z.infer<typeof createDebitSchema>;
export type UpdateDebitInput = z.infer<typeof updateDebitSchema>;
export type DebitQueryInput = z.infer<typeof debitQuerySchema>;

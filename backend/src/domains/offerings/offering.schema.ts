import { z } from 'zod';

export const createOfferingSchema = z.object({
  category: z.enum(['Offering', 'Donation']).optional().default('Offering'),
  collection_type: z.string().optional(),
  amount: z.coerce.number().min(0).optional(),
  total_amount: z.coerce.number().min(0).optional(),
  donor_name: z.string().max(200).optional(),
  collection_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional()
    .default(() => new Date().toISOString().split('T')[0]),
  location: z
    .string()
    .min(1, 'Location is required')
    .max(100, 'Location is too long'),
  qty_1: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  qty_2: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  qty_5: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  qty_10: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  qty_20: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  qty_50: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  qty_100: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  qty_200: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  qty_500: z.coerce.number().int('Must be an integer').min(0, 'Quantity cannot be negative').default(0),
  notes: z.string().max(500).optional(),
}).refine(
  (data) => {
    const directAmt = Number(data.amount || data.total_amount || 0);
    if (directAmt > 0) return true;

    const totalQty =
      (data.qty_1 || 0) +
      (data.qty_2 || 0) +
      (data.qty_5 || 0) +
      (data.qty_10 || 0) +
      (data.qty_20 || 0) +
      (data.qty_50 || 0) +
      (data.qty_100 || 0) +
      (data.qty_200 || 0) +
      (data.qty_500 || 0);
    return totalQty > 0;
  },
  {
    message: 'Please enter a valid donation amount or denomination count greater than 0',
    path: ['amount'],
  }
);

export const updateOfferingSchema = z.object({
  collection_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional(),
  location: z.string().min(1).max(100).optional(),
  qty_1: z.coerce.number().int().min(0).optional(),
  qty_2: z.coerce.number().int().min(0).optional(),
  qty_5: z.coerce.number().int().min(0).optional(),
  qty_10: z.coerce.number().int().min(0).optional(),
  qty_20: z.coerce.number().int().min(0).optional(),
  qty_50: z.coerce.number().int().min(0).optional(),
  qty_100: z.coerce.number().int().min(0).optional(),
  qty_200: z.coerce.number().int().min(0).optional(),
  qty_500: z.coerce.number().int().min(0).optional(),
  notes: z.string().max(500).optional(),
});

export const offeringQuerySchema = z.object({
  search: z.string().optional(),
  location: z.string().optional(),
  date: z.string().optional(),
  from_date: z.string().optional(),
  to_date: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type CreateOfferingInput = z.infer<typeof createOfferingSchema>;
export type UpdateOfferingInput = z.infer<typeof updateOfferingSchema>;
export type OfferingQueryInput = z.infer<typeof offeringQuerySchema>;

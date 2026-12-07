import { z } from 'zod';

export const VALID_VISIBILITIES = ['PRIVATE', 'PRAYER_TEAM', 'CHURCH'] as const;
export const VALID_STATUSES = ['ACTIVE', 'ANSWERED', 'ARCHIVED'] as const;

export const createPrayerSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(200, 'Title cannot exceed 200 characters'),
  request: z
    .string()
    .trim()
    .min(1, 'Prayer request message is required')
    .max(5000, 'Prayer request cannot exceed 5000 characters'),
  visibility: z.enum(VALID_VISIBILITIES, {
    errorMap: () => ({ message: 'Visibility must be PRIVATE, PRAYER_TEAM, or CHURCH' }),
  }).default('PRAYER_TEAM'),
});

export const updatePrayerSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title cannot be empty')
    .max(200, 'Title cannot exceed 200 characters')
    .optional(),
  request: z
    .string()
    .trim()
    .min(1, 'Prayer request message cannot be empty')
    .max(5000, 'Prayer request cannot exceed 5000 characters')
    .optional(),
  visibility: z.enum(VALID_VISIBILITIES).optional(),
});

export const prayerQuerySchema = z.object({
  tab: z.enum(['my', 'church', 'active', 'answered', 'archived', 'all']).optional(),
  status: z.enum(VALID_STATUSES).optional(),
  visibility: z.enum(VALID_VISIBILITIES).optional(),
  search: z.string().optional(),
});

export type CreatePrayerInput = z.infer<typeof createPrayerSchema>;
export type UpdatePrayerInput = z.infer<typeof updatePrayerSchema>;
export type PrayerQueryInput = z.infer<typeof prayerQuerySchema>;

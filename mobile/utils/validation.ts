import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const signupSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  confirmPassword: z.string()
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

export const createChurchSchema = z.object({
  name: z.string().min(3, 'Church name must be at least 3 characters').max(100),
  country: z.string().length(2, 'Please select a valid country code').default('IN'),
});

export const joinChurchSchema = z.object({
  code: z.string().min(6, 'Code must be at least 6 characters').max(10),
});

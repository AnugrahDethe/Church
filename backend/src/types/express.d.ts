import { User } from '@supabase/supabase-js';

declare global {
  namespace Express {
    interface Request {
      user?: User;
      organizationId?: string;
      role?: {
        id: string;
        name: string;
        permissions: string[];
      };
    }
  }
}

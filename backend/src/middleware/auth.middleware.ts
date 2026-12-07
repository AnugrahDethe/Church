import { Request, Response, NextFunction } from 'express';
import { User } from '@supabase/supabase-js';
import { supabaseClient } from '../config/supabase';
import { unauthorized } from '../utils/errors';

const TOKEN_CACHE_TTL_MS = 60_000;
const TOKEN_CACHE_MAX_ENTRIES = 500;

const tokenCache = new Map<string, { user: User; expiresAt: number }>();
const inFlightVerifications = new Map<string, Promise<User | null>>();

/**
 * Extract JWT `exp` (in ms) only to upper-bound cache TTL after Supabase verification succeeds.
 */
function getJwtExpiryMs(token: string): number {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return Date.now() + TOKEN_CACHE_TTL_MS;
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson);
    if (typeof payload.exp === 'number') {
      return payload.exp * 1000;
    }
  } catch {
    // Fallback to default TTL upper bound if token is non-standard
  }
  return Date.now() + TOKEN_CACHE_TTL_MS;
}

async function verifyTokenWithSupabase(token: string): Promise<User | null> {
  const now = Date.now();
  const cached = tokenCache.get(token);
  if (cached && cached.expiresAt > now) {
    return cached.user;
  }
  if (cached) {
    tokenCache.delete(token);
  }

  const existing = inFlightVerifications.get(token);
  if (existing) {
    return existing;
  }

  const verifyPromise = (async () => {
    try {
      const { data: { user }, error } = await supabaseClient.auth.getUser(token);
      if (error || !user) {
        return null;
      }

      const expMs = getJwtExpiryMs(token);
      const cacheUntil = Math.min(Date.now() + TOKEN_CACHE_TTL_MS, expMs);
      if (cacheUntil > Date.now()) {
        if (tokenCache.size >= TOKEN_CACHE_MAX_ENTRIES) {
          const oldestKey = tokenCache.keys().next().value;
          if (oldestKey) tokenCache.delete(oldestKey);
        }
        tokenCache.set(token, { user, expiresAt: cacheUntil });
      }

      return user;
    } finally {
      inFlightVerifications.delete(token);
    }
  })();

  inFlightVerifications.set(token, verifyPromise);
  return verifyPromise;
}

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  let token = '';
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (typeof req.query.token === 'string' && req.query.token.trim()) {
    token = req.query.token.trim();
  }
  
  if (!token) {
    return next(unauthorized('Missing or invalid authorization token'));
  }

  try {
    const user = await verifyTokenWithSupabase(token);

    if (!user) {
      return next(unauthorized('Invalid or expired token'));
    }

    req.user = user;
    next();
  } catch (error) {
    next(unauthorized('Authentication failed'));
  }
};

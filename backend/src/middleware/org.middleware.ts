import { Request, Response, NextFunction } from 'express';
import { supabaseAdmin } from '../config/supabase';
import { unauthorized, forbidden, badRequest } from '../utils/errors';

interface CachedOrgMembership {
  status: string;
  role?: {
    id: string;
    name: string;
    permissions: string[];
  };
  expiresAt: number;
}

const ORG_CACHE_TTL_MS = 15_000;
const ORG_CACHE_MAX_ENTRIES = 500;
const orgMembershipCache = new Map<string, CachedOrgMembership>();
const inFlightOrgLookups = new Map<string, Promise<CachedOrgMembership | { errorStatus: number; message: string }>>();

async function resolveOrgMembership(
  userId: string,
  orgId: string
): Promise<CachedOrgMembership | { errorStatus: number; message: string }> {
  const cacheKey = `${userId}:${orgId}`;
  const now = Date.now();
  const cached = orgMembershipCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached;
  }
  if (cached) {
    orgMembershipCache.delete(cacheKey);
  }

  const existing = inFlightOrgLookups.get(cacheKey);
  if (existing) {
    return existing;
  }

  const lookupPromise = (async (): Promise<CachedOrgMembership | { errorStatus: number; message: string }> => {
    try {
      // Single joined query for membership, role, and permissions
      const { data: membership, error: memberError } = await supabaseAdmin
        .from('memberships')
        .select(`
          status,
          role_id,
          roles (
            id,
            name,
            role_permissions (
              permissions ( key )
            )
          )
        `)
        .eq('user_id', userId)
        .eq('organization_id', orgId)
        .single();

      if (memberError || !membership) {
        return { errorStatus: 403, message: 'You are not a member of this organization' };
      }

      if (membership.status !== 'active') {
        return { errorStatus: 403, message: `Membership status is ${membership.status}` };
      }

      const roleData = (membership as any).roles;
      const role = roleData
        ? {
            id: roleData.id,
            name: roleData.name,
            permissions:
              (roleData.role_permissions as any[])
                ?.map((rp) => rp.permissions?.key)
                .filter(Boolean) || [],
          }
        : undefined;

      const entry: CachedOrgMembership = {
        status: membership.status,
        role,
        expiresAt: Date.now() + ORG_CACHE_TTL_MS,
      };

      if (orgMembershipCache.size >= ORG_CACHE_MAX_ENTRIES) {
        const oldestKey = orgMembershipCache.keys().next().value;
        if (oldestKey) orgMembershipCache.delete(oldestKey);
      }
      orgMembershipCache.set(cacheKey, entry);

      return entry;
    } finally {
      inFlightOrgLookups.delete(cacheKey);
    }
  })();

  inFlightOrgLookups.set(cacheKey, lookupPromise);
  return lookupPromise;
}

/**
 * Middleware to resolve and attach organization and role to the request.
 * Must be used AFTER requireAuth.
 * 
 * Expects client to send 'x-organization-id' header for multi-tenant context.
 */
export const requireOrganization = async (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) {
    return next(unauthorized('Authentication required'));
  }

  const orgId =
    (req.headers['x-organization-id'] as string) ||
    (typeof req.query.orgId === 'string' ? req.query.orgId : undefined);
  if (!orgId) {
    return next(badRequest('Organization ID header or parameter is missing'));
  }

  try {
    const result = await resolveOrgMembership(req.user.id, orgId);

    if ('errorStatus' in result) {
      return next(forbidden(result.message));
    }

    if (result.role) {
      req.role = result.role;
    }

    req.organizationId = orgId;
    next();
  } catch (error) {
    next(forbidden('Failed to verify organization membership'));
  }
};

/**
 * Higher-order middleware to require a specific permission
 */
export const requirePermission = (permissionKey: string) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const roleName = req.role?.name?.toUpperCase() || '';
    if (
      roleName === 'CHURCH_OWNER' ||
      roleName === 'ADMIN' ||
      roleName === 'OWNER' ||
      roleName === 'ADMINISTRATOR' ||
      roleName === 'TREASURER' ||
      roleName === 'PASTOR'
    ) {
      return next();
    }
    if (!req.role || !req.role.permissions?.includes(permissionKey)) {
      return next(forbidden(`Missing required permission: ${permissionKey}`));
    }
    next();
  };
};

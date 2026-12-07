# Multi-Tenant Design & Row Level Security

## Overview
The application handles multiple churches (organizations) within a single database. We use a logical separation model where a single set of tables holds data for all tenants, differentiated by an `organization_id` column.

## Database Level (Row Level Security - RLS)
We utilize Supabase's PostgreSQL RLS to enforce isolation.

### The Problem with standard JWTs
Because memberships and roles are dynamic and complex, encoding them into the standard Supabase JWT is difficult and prone to staleness.

### Our Solution
We created a custom PostgreSQL function `get_my_org_ids()` that dynamically looks up the user's active organizations from the `memberships` table using `auth.uid()`.

Example RLS Policy (e.g., for `events` table):
```sql
CREATE POLICY "Users can view their org events" 
ON public.events FOR SELECT 
USING (
  organization_id IN (SELECT get_my_org_ids())
);
```
This guarantees that even if a user tries to access data directly via the Supabase API, they can only see data belonging to their church.

## API Level (Middleware)
For the Node.js backend, multi-tenancy is enforced via middleware.

1. `requireAuth`: Verifies the JWT and attaches `req.user`.
2. `requireOrganization`: Expects an `x-organization-id` header from the mobile client. It verifies that `req.user` is an active member of this org. It then fetches their Role and Permissions and attaches `req.organizationId` and `req.role` to the request.
3. `requirePermission('events.create')`: Checks `req.role.permissions` before allowing the controller to execute.

## Client Level (Zustand)
The mobile app stores all user memberships in Zustand. The user selects an active organization (or it auto-selects if they only have one). The `x-organization-id` header is automatically appended to all backend API calls for the active organization.

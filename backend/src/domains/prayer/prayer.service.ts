import { supabaseAdmin } from '../../config/supabase';
import { CreatePrayerInput, UpdatePrayerInput, PrayerQueryInput } from './prayer.schema';
import { notFound, internal, forbidden, badRequest } from '../../utils/errors';
import { logger } from '../../utils/logger';

export interface PrayerRequestItem {
  id: string;
  organization_id: string;
  user_id: string;
  title: string;
  request: string;
  visibility: 'PRIVATE' | 'PRAYER_TEAM' | 'CHURCH';
  status: 'ACTIVE' | 'ANSWERED' | 'ARCHIVED';
  created_at: string;
  updated_at: string;
  answered_at: string | null;
  answered_by: string | null;
  profiles?: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
  } | null;
}

export class PrayerService {
  /**
   * Helper: Checks if user has admin/prayer team elevated access
   */
  private isElevatedRole(roleName?: string): boolean {
    const role = (roleName || '').toUpperCase();
    return [
      'CHURCH_OWNER',
      'ADMIN',
      'OWNER',
      'ADMINISTRATOR',
      'PASTOR',
      'PRAYER_TEAM',
      'SECRETARY',
    ].includes(role);
  }

  /**
   * Get list of prayer requests filtered by visibility, status, and role
   */
  async getPrayerRequests(
    orgId: string,
    userId: string,
    roleName: string,
    query?: PrayerQueryInput
  ): Promise<PrayerRequestItem[]> {
    const isElevated = this.isElevatedRole(roleName);

    let dbQuery = supabaseAdmin
      .from('prayer_requests')
      .select('*, profiles:user_id(id, full_name, avatar_url)')
      .eq('organization_id', orgId);

    // Tab & Status Filtering
    if (query?.tab === 'my') {
      dbQuery = dbQuery.eq('user_id', userId);
    } else if (query?.tab === 'church') {
      dbQuery = dbQuery.eq('visibility', 'CHURCH');
    }

    if (query?.status) {
      dbQuery = dbQuery.eq('status', query.status);
    } else if (query?.tab === 'active') {
      dbQuery = dbQuery.eq('status', 'ACTIVE');
    } else if (query?.tab === 'answered') {
      dbQuery = dbQuery.eq('status', 'ANSWERED');
    } else if (query?.tab === 'archived') {
      dbQuery = dbQuery.eq('status', 'ARCHIVED');
    }

    if (query?.visibility) {
      dbQuery = dbQuery.eq('visibility', query.visibility);
    }

    if (query?.search && query.search.trim()) {
      const searchTerm = `%${query.search.trim()}%`;
      dbQuery = dbQuery.or(`title.ilike.${searchTerm},request.ilike.${searchTerm}`);
    }

    dbQuery = dbQuery.order('created_at', { ascending: false });

    const { data, error } = await dbQuery;

    if (error) {
      if (
        error.message?.includes("Could not find the table 'public.prayer_requests'") ||
        error.message?.includes('relation "public.prayer_requests" does not exist')
      ) {
        logger.warn('Prayer requests table not initialized yet in Supabase:', error.message);
        return [];
      }
      logger.error('Error fetching prayer requests:', error);
      throw internal('Failed to fetch prayer requests: ' + error.message);
    }

    const items = (data || []) as PrayerRequestItem[];

    // Security Filter: Regular members can only view CHURCH visibility OR their own requests
    if (!isElevated) {
      return items.filter(
        (item) => item.user_id === userId || item.visibility === 'CHURCH'
      );
    }

    return items;
  }

  /**
   * Get single prayer request by ID with security checks
   */
  async getPrayerRequestById(
    orgId: string,
    userId: string,
    roleName: string,
    id: string
  ): Promise<PrayerRequestItem> {
    const isElevated = this.isElevatedRole(roleName);

    const { data, error } = await supabaseAdmin
      .from('prayer_requests')
      .select('*, profiles:user_id(id, full_name, avatar_url)')
      .eq('id', id)
      .single();

    if (error || !data) {
      throw notFound('Prayer request not found');
    }

    if (data.organization_id !== orgId) {
      throw forbidden('Access denied: Prayer request belongs to another organization');
    }

    // Security visibility check
    if (!isElevated && data.user_id !== userId && data.visibility !== 'CHURCH') {
      throw forbidden('Access denied: Confidential prayer request');
    }

    return data as PrayerRequestItem;
  }

  /**
   * Create a new prayer request
   */
  async createPrayerRequest(
    orgId: string,
    userId: string,
    input: CreatePrayerInput
  ): Promise<PrayerRequestItem> {
    const nowIso = new Date().toISOString();

    const payload = {
      organization_id: orgId,
      user_id: userId,
      title: input.title,
      request: input.request,
      visibility: input.visibility || 'PRAYER_TEAM',
      status: 'ACTIVE',
      created_at: nowIso,
      updated_at: nowIso,
    };

    const { data, error } = await supabaseAdmin
      .from('prayer_requests')
      .insert(payload)
      .select('*, profiles:user_id(id, full_name, avatar_url)')
      .single();

    if (error || !data) {
      if (
        error?.message?.includes("Could not find the table 'public.prayer_requests'") ||
        error?.message?.includes('relation "public.prayer_requests" does not exist')
      ) {
        throw internal('Database table missing. Please run database/migrations/012_prayer_requests.sql in your Supabase SQL Editor.');
      }
      logger.error('Failed to create prayer request:', error);
      throw internal('Failed to create prayer request: ' + (error?.message || 'Database error'));
    }

    // Write audit log
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'prayer.created',
        entity_type: 'prayer_request',
        entity_id: data.id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for prayer creation:', auditErr);
    }

    return data as PrayerRequestItem;
  }

  /**
   * Update prayer request
   */
  async updatePrayerRequest(
    orgId: string,
    userId: string,
    roleName: string,
    id: string,
    input: UpdatePrayerInput
  ): Promise<PrayerRequestItem> {
    const existing = await this.getPrayerRequestById(orgId, userId, roleName, id);
    const isElevated = this.isElevatedRole(roleName);

    // Only creator or admin/prayer team can edit
    if (!isElevated && existing.user_id !== userId) {
      throw forbidden('You can only edit your own prayer request');
    }

    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (input.title !== undefined) updatePayload.title = input.title;
    if (input.request !== undefined) updatePayload.request = input.request;
    if (input.visibility !== undefined) updatePayload.visibility = input.visibility;

    const { data, error } = await supabaseAdmin
      .from('prayer_requests')
      .update(updatePayload)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select('*, profiles:user_id(id, full_name, avatar_url)')
      .single();

    if (error || !data) {
      logger.error('Failed to update prayer request:', error);
      throw internal('Failed to update prayer request: ' + (error?.message || 'Database error'));
    }

    // Write audit log
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'prayer.updated',
        entity_type: 'prayer_request',
        entity_id: data.id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for prayer update:', auditErr);
    }

    return data as PrayerRequestItem;
  }

  /**
   * Mark prayer request as ANSWERED
   */
  async markAsAnswered(
    orgId: string,
    userId: string,
    roleName: string,
    id: string
  ): Promise<PrayerRequestItem> {
    const existing = await this.getPrayerRequestById(orgId, userId, roleName, id);
    const isElevated = this.isElevatedRole(roleName);

    if (!isElevated && existing.user_id !== userId) {
      throw forbidden('You can only mark your own prayer request as answered');
    }

    const nowIso = new Date().toISOString();

    const { data, error } = await supabaseAdmin
      .from('prayer_requests')
      .update({
        status: 'ANSWERED',
        answered_at: nowIso,
        answered_by: userId,
        updated_at: nowIso,
      })
      .eq('id', id)
      .eq('organization_id', orgId)
      .select('*, profiles:user_id(id, full_name, avatar_url)')
      .single();

    if (error || !data) {
      logger.error('Failed to mark prayer request answered:', error);
      throw internal('Failed to mark prayer request answered: ' + (error?.message || 'Database error'));
    }

    // Write audit log
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'prayer.answered',
        entity_type: 'prayer_request',
        entity_id: data.id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for prayer answered:', auditErr);
    }

    return data as PrayerRequestItem;
  }

  /**
   * Archive prayer request (Admin / Prayer Team only)
   */
  async archivePrayerRequest(
    orgId: string,
    userId: string,
    roleName: string,
    id: string
  ): Promise<PrayerRequestItem> {
    const isElevated = this.isElevatedRole(roleName);
    if (!isElevated) {
      throw forbidden('Only authorized admins or prayer team members can archive prayer requests');
    }

    await this.getPrayerRequestById(orgId, userId, roleName, id);
    const nowIso = new Date().toISOString();

    const { data, error } = await supabaseAdmin
      .from('prayer_requests')
      .update({
        status: 'ARCHIVED',
        updated_at: nowIso,
      })
      .eq('id', id)
      .eq('organization_id', orgId)
      .select('*, profiles:user_id(id, full_name, avatar_url)')
      .single();

    if (error || !data) {
      logger.error('Failed to archive prayer request:', error);
      throw internal('Failed to archive prayer request: ' + (error?.message || 'Database error'));
    }

    // Write audit log
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'prayer.archived',
        entity_type: 'prayer_request',
        entity_id: data.id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for prayer archive:', auditErr);
    }

    return data as PrayerRequestItem;
  }

  /**
   * Delete prayer request
   */
  async deletePrayerRequest(
    orgId: string,
    userId: string,
    roleName: string,
    id: string
  ): Promise<boolean> {
    const existing = await this.getPrayerRequestById(orgId, userId, roleName, id);
    const isElevated = this.isElevatedRole(roleName);

    if (!isElevated && existing.user_id !== userId) {
      throw forbidden('You can only delete your own prayer request');
    }

    const { error } = await supabaseAdmin
      .from('prayer_requests')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) {
      logger.error('Failed to delete prayer request:', error);
      throw internal('Failed to delete prayer request: ' + error.message);
    }

    // Write audit log
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'prayer.deleted',
        entity_type: 'prayer_request',
        entity_id: id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for prayer deletion:', auditErr);
    }

    return true;
  }
}

export const prayerService = new PrayerService();

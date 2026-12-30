import { supabaseAdmin } from '../../config/supabase';
import { CreateAnnouncementInput, UpdateAnnouncementInput } from './announcement.schema';
import { notFound, internal, forbidden } from '../../utils/errors';
import { logger } from '../../utils/logger';

export interface AnnouncementItem {
  id: string;
  organization_id: string;
  title: string;
  message: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string;
}

export class AnnouncementService {
  /**
   * Get all active (unexpired) announcements for the authorized organization
   * Filter: expires_at > NOW()
   * Sorted: created_at DESC (Newest first)
   */
  async getAnnouncements(orgId: string): Promise<AnnouncementItem[]> {
    const nowIso = new Date().toISOString();

    const { data, error } = await supabaseAdmin
      .from('announcements')
      .select('*')
      .eq('organization_id', orgId)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false });

    if (error) {
      if (
        error.message?.includes("Could not find the table 'public.announcements'") ||
        error.message?.includes('relation "public.announcements" does not exist')
      ) {
        logger.warn('Announcements table not initialized yet in Supabase:', error.message);
        return [];
      }
      logger.error('Error fetching announcements:', error);
      throw internal('Failed to fetch announcements: ' + error.message);
    }

    return (data || []) as AnnouncementItem[];
  }

  /**
   * Get single announcement by ID
   * Strict organization scope check
   */
  async getAnnouncementById(orgId: string, id: string): Promise<AnnouncementItem> {
    const { data, error } = await supabaseAdmin
      .from('announcements')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) {
      throw notFound('Announcement not found');
    }

    // Organization scope security check
    if (data.organization_id !== orgId) {
      throw forbidden('Access denied: Announcement belongs to another organization');
    }

    return data as AnnouncementItem;
  }

  /**
   * Create new announcement
   * Ordinary announcements expire after seven days.
   */
  async createAnnouncement(
    orgId: string,
    userId: string,
    input: CreateAnnouncementInput,
    meetingId?: string,
    meetingExpiry?: number
  ): Promise<AnnouncementItem> {
    const now = new Date();
    const createdAtIso = now.toISOString();
    
    const expiresAtDate = new Date(meetingExpiry ?? now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const expiresAtIso = expiresAtDate.toISOString();

    const payload = {
      ...(meetingId ? { id: meetingId } : {}),
      organization_id: orgId,
      title: input.title,
      message: input.message,
      created_by: userId || null,
      created_at: createdAtIso,
      updated_at: createdAtIso,
      expires_at: expiresAtIso,
    };

    const { data, error } = await supabaseAdmin
      .from('announcements')
      .insert(payload)
      .select('*')
      .single();

    if (error || !data) {
      if (
        error?.message?.includes("Could not find the table 'public.announcements'") ||
        error?.message?.includes('relation "public.announcements" does not exist')
      ) {
        throw internal('Database table missing. Please run database/migrations/011_announcements.sql in your Supabase SQL Editor.');
      }
      logger.error('Failed to create announcement:', error);
      throw internal('Failed to create announcement: ' + (error?.message || 'Database error'));
    }

    // Write audit log
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'announcement.created',
        entity_type: 'announcement',
        entity_id: data.id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for announcement creation:', auditErr);
    }

    return data as AnnouncementItem;
  }

  /**
   * Edit existing announcement
   * Preserves original expires_at, created_at, created_by, and organization_id
   */
  async updateAnnouncement(
    orgId: string,
    userId: string,
    id: string,
    input: UpdateAnnouncementInput
  ): Promise<AnnouncementItem> {
    // 1. Verify existence & org security scope
    const existing = await this.getAnnouncementById(orgId, id);

    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (input.title !== undefined) updatePayload.title = input.title;
    if (input.message !== undefined) updatePayload.message = input.message;

    const { data, error } = await supabaseAdmin
      .from('announcements')
      .update(updatePayload)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error || !data) {
      logger.error('Failed to update announcement:', error);
      throw internal('Failed to update announcement: ' + (error?.message || 'Database error'));
    }

    // Write audit log
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'announcement.updated',
        entity_type: 'announcement',
        entity_id: data.id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for announcement update:', auditErr);
    }

    return data as AnnouncementItem;
  }

  /**
   * Delete announcement
   * Organization-scoped deletion
   */
  async deleteAnnouncement(orgId: string, userId: string, id: string): Promise<boolean> {
    // 1. Verify existence & org security scope
    await this.getAnnouncementById(orgId, id);

    const { error } = await supabaseAdmin
      .from('announcements')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) {
      logger.error('Failed to delete announcement:', error);
      throw internal('Failed to delete announcement: ' + error.message);
    }

    // Write audit log
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'announcement.deleted',
        entity_type: 'announcement',
        entity_id: id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for announcement deletion:', auditErr);
    }

    return true;
  }
}

export const announcementService = new AnnouncementService();

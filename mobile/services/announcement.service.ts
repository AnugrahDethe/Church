import { authenticatedFetch } from '../lib/supabase';
import { CONFIG } from '../constants/config';

export interface Announcement {
  id: string;
  organization_id: string;
  title: string;
  message: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string;
}

export interface CreateAnnouncementPayload {
  title: string;
  message: string;
}

export interface UpdateAnnouncementPayload {
  title?: string;
  message?: string;
}

class AnnouncementService {
  /**
   * Get active (unexpired) announcements for authorized church
   */
  async getAnnouncements(orgId: string, api = CONFIG.API_URL): Promise<Announcement[]> {
    const response = await authenticatedFetch(
      `${api}/announcements`,
      { method: 'GET' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch announcements');
    }

    return (json.data || []) as Announcement[];
  }

  /**
   * Get single announcement details by ID
   */
  async getAnnouncementById(orgId: string, id: string): Promise<Announcement> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/announcements/${id}`,
      { method: 'GET' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch announcement details');
    }

    return json.data as Announcement;
  }

  /**
   * Create new announcement (Admin)
   */
  async createAnnouncement(
    orgId: string,
    payload: CreateAnnouncementPayload
  ): Promise<Announcement> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/announcements`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to create announcement');
    }

    return json.data as Announcement;
  }

  /**
   * Edit announcement (Admin)
   */
  async updateAnnouncement(
    orgId: string,
    id: string,
    payload: UpdateAnnouncementPayload
  ): Promise<Announcement> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/announcements/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to update announcement');
    }

    return json.data as Announcement;
  }

  /**
   * Delete announcement (Admin)
   */
  async deleteAnnouncement(orgId: string, id: string): Promise<boolean> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/announcements/${id}`,
      { method: 'DELETE' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to delete announcement');
    }

    return true;
  }
}

export const announcementService = new AnnouncementService();

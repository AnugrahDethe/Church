import { authenticatedFetch } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { Organization } from '../types/auth.types';

export class OrganizationService {
  /**
   * Create a new church organization
   */
  async createOrganization(name: string, country: string = 'IN'): Promise<Organization> {
    const response = await authenticatedFetch(`${CONFIG.API_URL}/organizations`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
      },
      body: JSON.stringify({ name, country }),
    });

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to create organization');
    }

    return json.data as Organization;
  }
}

export const organizationService = new OrganizationService();

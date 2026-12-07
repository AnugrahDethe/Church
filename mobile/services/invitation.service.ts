import { authenticatedFetch } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { Organization, Membership } from '../types/auth.types';

export interface ValidateCodeResponse {
  organization: Organization;
  invitationId: string;
}

export class InvitationService {
  /**
   * Validate code before login (public)
   */
  async validateCode(code: string): Promise<ValidateCodeResponse> {
    const response = await fetch(`${CONFIG.API_URL}/invitations/validate/${code}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Invalid invite code');
    }

    return json.data as ValidateCodeResponse;
  }

  /**
   * Join church using code (authenticated)
   */
  async joinWithCode(code: string): Promise<Membership> {
    const response = await authenticatedFetch(`${CONFIG.API_URL}/invitations/join`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
      },
      body: JSON.stringify({ code }),
    });

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to join church');
    }

    return json.data as Membership;
  }
}

export const invitationService = new InvitationService();

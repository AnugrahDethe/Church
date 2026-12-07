import { Router } from 'express';
import { invitationController } from './invitation.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization, requirePermission } from '../../middleware/org.middleware';

const router = Router();

// Public: validate code to show church details before signup/login
router.get('/validate/:code', invitationController.validate);

// Authenticated: Join church with code
router.post('/join', requireAuth, invitationController.join);

// Authenticated + Org Context: Generate new invite (Admin only)
router.post(
  '/generate', 
  requireAuth, 
  requireOrganization, 
  requirePermission('invitations.manage'), 
  invitationController.generate
);

export default router;

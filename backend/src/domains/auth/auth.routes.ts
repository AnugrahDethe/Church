import { Router } from 'express';
import { authController } from './auth.controller';
import { requireAuth } from '../../middleware/auth.middleware';

const router = Router();

// Returns user profile + all memberships and roles. Called on app launch.
router.get('/session-bootstrap', requireAuth, authController.bootstrap);

export default router;

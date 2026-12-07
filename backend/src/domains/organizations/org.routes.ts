import { Router } from 'express';
import { orgController } from './org.controller';
import { requireAuth } from '../../middleware/auth.middleware';

const router = Router();

// Create a new church organization
router.post('/', requireAuth, orgController.create);

export default router;

import { Router } from 'express';
import { memberController } from './member.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization, requirePermission } from '../../middleware/org.middleware';

const router = Router();

// All member routes require org context
router.use(requireAuth, requireOrganization);

router.get('/', requirePermission('members.read'), memberController.list);
router.get('/:id', requirePermission('members.read'), memberController.get);
router.patch('/:id/role', requirePermission('members.update'), memberController.updateRole);

export default router;

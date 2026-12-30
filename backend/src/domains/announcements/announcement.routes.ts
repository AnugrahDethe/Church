import { meetingRoutes } from './meeting.routes';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { announcementController } from './announcement.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization, requirePermission } from '../../middleware/org.middleware';

const router = Router();

// All announcement routes require authenticated user + active organization context
router.use(requireAuth, requireOrganization);
router.use('/meetings', rateLimit({
  windowMs: 60000, max: 30, keyGenerator: req => req.user!.id,
  standardHeaders: true, legacyHeaders: false,
}), meetingRoutes);

// List active announcements (accessible to all active organization members)
router.get('/', announcementController.list);

// Get specific announcement details by ID
router.get('/:id', announcementController.get);

// Create announcement (Admin / Authorized personnel only)
router.post(
  '/',
  requirePermission('announcements.create'),
  announcementController.create
);

// Edit announcement (Admin / Authorized personnel only)
router.patch(
  '/:id',
  requirePermission('announcements.update'),
  announcementController.update
);

// Delete announcement (Admin / Authorized personnel only)
router.delete(
  '/:id',
  requirePermission('announcements.delete'),
  announcementController.delete
);

export default router;

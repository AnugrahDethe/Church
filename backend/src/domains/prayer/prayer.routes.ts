import { Router } from 'express';
import { prayerController } from './prayer.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization } from '../../middleware/org.middleware';

const router = Router();

// All prayer routes require authenticated user + active organization context
router.use(requireAuth, requireOrganization);

// List prayer requests according to visibility & permissions
router.get('/', prayerController.list);

// Get single prayer request by ID
router.get('/:id', prayerController.get);

// Submit new prayer request
router.post('/', prayerController.create);

// Update prayer request
router.patch('/:id', prayerController.update);

// Mark prayer request as answered
router.post('/:id/answered', prayerController.markAnswered);

// Archive prayer request (Admin / Prayer team)
router.post('/:id/archive', prayerController.archive);

// Delete prayer request
router.delete('/:id', prayerController.delete);

export default router;

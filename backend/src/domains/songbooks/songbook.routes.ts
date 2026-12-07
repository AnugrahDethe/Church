import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization, requirePermission } from '../../middleware/org.middleware';
import { songbookController } from './songbook.controller';

const router = Router();

// Keep PDF purely in memory during parsing (never save PDF to disk) with unlimited file size
const upload = multer({
  storage: multer.memoryStorage(),
});

router.use(requireAuth, requireOrganization);

router.get('/', songbookController.list);
router.get('/jobs', songbookController.listJobs);
router.get('/jobs/:jobId', songbookController.getJob);
router.get('/:id', songbookController.getOne);
router.post(
  '/upload-pdf',
  requirePermission('songs.manage'),
  upload.single('file'),
  songbookController.uploadPdf
);
router.delete('/:id', requirePermission('songs.manage'), songbookController.remove);

export default router;

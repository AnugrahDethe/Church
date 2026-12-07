import { Router } from 'express';
import { offeringController } from './offering.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization, requirePermission } from '../../middleware/org.middleware';

const router = Router();

// All offering routes require authenticated user + active organization context
router.use(requireAuth, requireOrganization);

// Excel Export (must be placed before /:id)
router.get(
  '/export/excel',
  requirePermission('finance.offering_collection.view'),
  offeringController.exportExcel
);

// CSV Export (must be placed before /:id)
router.get(
  '/export/csv',
  requirePermission('finance.offering_collection.view'),
  offeringController.exportCsv
);

// List & Filter Offerings
router.get(
  '/',
  requirePermission('finance.offering_collection.view'),
  offeringController.list
);

// Get Offering Details by ID
router.get(
  '/:id',
  requirePermission('finance.offering_collection.view'),
  offeringController.get
);

// Record New Offering Collection
router.post(
  '/',
  requirePermission('finance.offering_collection.create'),
  offeringController.create
);

// Update Offering Collection
router.patch(
  '/:id',
  requirePermission('finance.offering_collection.edit'),
  offeringController.update
);

// Delete Offering Collection
router.delete(
  '/:id',
  requirePermission('finance.offering_collection.delete'),
  offeringController.delete
);

export default router;

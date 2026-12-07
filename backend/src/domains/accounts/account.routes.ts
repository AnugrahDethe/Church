import { Router } from 'express';
import { accountController } from './account.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization, requirePermission } from '../../middleware/org.middleware';

const router = Router();

// All account routes require authenticated user + active organization context
router.use(requireAuth, requireOrganization);

// Export Combined Excel (Credit vs Debit in one Workbook)
router.get(
  '/export/combined-excel',
  requirePermission('finance.offering_collection.view'),
  accountController.exportCombinedExcel
);

// Export Combined CSV (Credit vs Debit side-by-side in one CSV)
router.get(
  '/export/combined-csv',
  requirePermission('finance.offering_collection.view'),
  accountController.exportCombinedCsv
);

// Overview Summary Metrics (Total Inflow, Total Outflow, Net Balance)
router.get(
  '/overview',
  requirePermission('finance.offering_collection.view'),
  accountController.getOverview
);

// Delete / Reset All Cash and Debit records for the organization
router.post(
  '/clear-all-records',
  requirePermission('finance.offering_collection.delete'),
  accountController.clearAllRecords
);

export default router;

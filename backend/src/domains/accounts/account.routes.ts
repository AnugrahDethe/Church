import { Router } from 'express';
import { accountController } from './account.controller';
import { financeReset } from './finance-reset';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization, requirePermission } from '../../middleware/org.middleware';

const router = Router();

// All account routes require authenticated user + active organization context
router.use(requireAuth, requireOrganization);
router.use('/reset', financeReset);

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

export default router;

import { Router } from 'express';
import { debitController } from './debit.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization, requirePermission } from '../../middleware/org.middleware';

const router = Router();

// Public route for opening full size receipt image directly from Excel hyperlinks or browser
router.get('/receipt-image/:reference', debitController.getReceiptImage);

// All other debit routes require authenticated user + active organization context
router.use(requireAuth, requireOrganization);

// Excel Export (must be before /:id)
router.get(
  '/export/excel',
  requirePermission('finance.debit.view'),
  debitController.exportExcel
);

// CSV Export (must be before /:id)
router.get(
  '/export/csv',
  requirePermission('finance.debit.view'),
  debitController.exportCsv
);

// List & Filter Debits
router.get(
  '/',
  requirePermission('finance.debit.view'),
  debitController.list
);

// Get Debit Details by ID
router.get(
  '/:id',
  requirePermission('finance.debit.view'),
  debitController.get
);

// Record New Debit Expense
router.post(
  '/',
  requirePermission('finance.debit.create'),
  debitController.create
);

// Attach / Replace Receipt for an existing debit by reference
router.post(
  '/:reference/receipt',
  requirePermission('finance.debit.create'),
  debitController.uploadReceipt
);

export default router;

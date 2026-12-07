import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requireOrganization } from '../../middleware/org.middleware';
import { reportsController } from './reports.controller';

const router = Router();

// Middleware: Require auth and active organization
router.use(requireAuth);
router.use(requireOrganization);

// Summary & KPI
router.get('/summary', reportsController.getSummary.bind(reportsController));

// Year-to-Year trend & Financial Years trend
router.get('/yearly', reportsController.getYearlyTrend.bind(reportsController));
router.get('/financial-years', reportsController.getFinancialYearsTrend.bind(reportsController));

// Monthly trend
router.get('/monthly', reportsController.getMonthlyTrend.bind(reportsController));

// Detailed breakdowns
router.get('/offering/locations', reportsController.getLocationBreakdown.bind(reportsController));
router.get('/debit/payment-methods', reportsController.getPaymentMethodBreakdown.bind(reportsController));
router.get('/debit/expenses', reportsController.getExpenseBreakdown.bind(reportsController));

// Dynamic year / FY filters
router.get('/filters/available-years', reportsController.getAvailableFilters.bind(reportsController));

// Exports
router.get('/export/excel', reportsController.exportExcel.bind(reportsController));
router.get('/export/csv', reportsController.exportCsv.bind(reportsController));

export default router;

import { Request, Response, NextFunction } from 'express';
import { reportsService } from './reports.service';
import { reportQuerySchema } from './reports.schema';
import { badRequest, unauthorized } from '../../utils/errors';
import { supabaseAdmin } from '../../config/supabase';
import { buildFinancialReportXlsx, buildFinancialReportCsv } from './reports.excel.generator';

export class ReportsController {
  /**
   * Helper to extract authenticated org ID from middleware or query token
   */
  private getOrgId(req: Request): string {
    const orgId = req.organizationId || (req.query.orgId as string);
    if (!orgId) {
      throw badRequest('Organization ID is missing');
    }
    return orgId;
  }

  /**
   * GET /api/v1/reports/summary
   */
  async getSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const query = reportQuerySchema.parse(req.query);
      const summary = await reportsService.getFinancialSummary(orgId, query);
      return res.status(200).json({
        status: 'success',
        data: summary,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/yearly
   */
  async getYearlyTrend(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const yearly = await reportsService.getYearlyTrend(orgId);
      return res.status(200).json({
        status: 'success',
        data: yearly,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/financial-years
   */
  async getFinancialYearsTrend(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const fyTrend = await reportsService.getFinancialYearsTrend(orgId);
      return res.status(200).json({
        status: 'success',
        data: fyTrend,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/monthly
   */
  async getMonthlyTrend(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const query = reportQuerySchema.parse(req.query);
      const monthly = await reportsService.getMonthlyTrend(orgId, query);
      return res.status(200).json({
        status: 'success',
        data: monthly,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/offering/locations
   */
  async getLocationBreakdown(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const query = reportQuerySchema.parse(req.query);
      const locations = await reportsService.getLocationBreakdown(orgId, query);
      return res.status(200).json({
        status: 'success',
        data: locations,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/debit/payment-methods
   */
  async getPaymentMethodBreakdown(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const query = reportQuerySchema.parse(req.query);
      const methods = await reportsService.getPaymentMethodBreakdown(orgId, query);
      return res.status(200).json({
        status: 'success',
        data: methods,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/debit/expenses
   */
  async getExpenseBreakdown(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const query = reportQuerySchema.parse(req.query);
      const expenses = await reportsService.getExpenseBreakdown(orgId, query);
      return res.status(200).json({
        status: 'success',
        data: expenses,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/filters/available-years
   */
  async getAvailableFilters(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const filters = await reportsService.getAvailableFilters(orgId);
      return res.status(200).json({
        status: 'success',
        data: filters,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/export/excel
   */
  async exportExcel(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const query = reportQuerySchema.parse(req.query);

      // Fetch org details for name
      const { data: org } = await supabaseAdmin
        .from('organizations')
        .select('name')
        .eq('id', orgId)
        .single();

      const churchName = org?.name || 'Church Financial Accounts';

      const summary = await reportsService.getFinancialSummary(orgId, query);
      const yearly = await reportsService.getYearlyTrend(orgId);
      const monthly = await reportsService.getMonthlyTrend(orgId, query);
      const locations = await reportsService.getLocationBreakdown(orgId, query);
      const paymentMethods = await reportsService.getPaymentMethodBreakdown(orgId, query);
      const expenses = await reportsService.getExpenseBreakdown(orgId, query);

      const buffer = buildFinancialReportXlsx({
        churchName,
        summary,
        yearly,
        monthly,
        locations,
        paymentMethods,
        expenses,
        rawOfferings: [],
        rawDebits: [],
      });

      const dateStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `Financial_Report_${summary.period_label.replace(/[^a-zA-Z0-9]/g, '_')}_${dateStamp}.xlsx`;

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/export/csv
   */
  async exportCsv(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = this.getOrgId(req);
      const query = reportQuerySchema.parse(req.query);

      const { data: org } = await supabaseAdmin
        .from('organizations')
        .select('name')
        .eq('id', orgId)
        .single();

      const churchName = org?.name || 'Church Financial Accounts';

      const summary = await reportsService.getFinancialSummary(orgId, query);
      const yearly = await reportsService.getYearlyTrend(orgId);
      const monthly = await reportsService.getMonthlyTrend(orgId, query);
      const locations = await reportsService.getLocationBreakdown(orgId, query);
      const paymentMethods = await reportsService.getPaymentMethodBreakdown(orgId, query);
      const expenses = await reportsService.getExpenseBreakdown(orgId, query);

      const csvContent = buildFinancialReportCsv({
        churchName,
        summary,
        yearly,
        monthly,
        locations,
        paymentMethods,
        expenses,
        rawOfferings: [],
        rawDebits: [],
      });

      const dateStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `Financial_Report_${summary.period_label.replace(/[^a-zA-Z0-9]/g, '_')}_${dateStamp}.csv`;

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.status(200).send(csvContent);
    } catch (err) {
      next(err);
    }
  }
}

export const reportsController = new ReportsController();

import { Request, Response, NextFunction } from 'express';
import { supabaseAdmin } from '../../config/supabase';
import { accountService } from './account.service';

export class AccountController {
  async getOverview(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const overview = await accountService.getAccountsOverview(orgId);

      res.status(200).json({
        status: 'success',
        data: overview,
      });
    } catch (error) {
      next(error);
    }
  }

  async clearAllRecords(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const result = await accountService.clearAllRecords(orgId);

      res.status(200).json({
        status: 'success',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async exportCombinedExcel(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { buffer, filename, contentType } =
        await accountService.exportCombinedStatementToSpreadsheet(orgId);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  }

  async exportCombinedCsv(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { buffer, filename, contentType } =
        await accountService.exportCombinedStatementToCsv(orgId);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DEBUG: Check what's in the DB (remove before production)
   */
  async debugData(req: Request, res: Response, next: NextFunction) {
    try {
      const { data: offerings } = await supabaseAdmin
        .from('offering_collections')
        .select('id, organization_id, total_amount, collection_date, created_at')
        .order('created_at', { ascending: false })
        .limit(20);

      const { data: debits } = await supabaseAdmin
        .from('debit_expenses')
        .select('id, organization_id, amount, debit_date, created_at')
        .order('created_at', { ascending: false })
        .limit(20);

      const { data: orgs } = await supabaseAdmin
        .from('organizations')
        .select('id, name');

      res.json({
        offerings_count: offerings?.length || 0,
        debits_count: debits?.length || 0,
        organizations: orgs,
        recent_offerings: offerings,
        recent_debits: debits,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const accountController = new AccountController();

import { downloadPersisted } from './receipt-storage';
import { supabaseAdmin } from '../../config/supabase';
import { receiptOrigin, validReceiptLink } from '../debits/receipt-download';
import { Request, Response, NextFunction } from 'express';
import { debitService, getStoredReceipt } from './debit.service';
import {
  createDebitSchema,
  updateDebitSchema,
  debitQuerySchema,
} from './debit.schema';

export class DebitController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const query = debitQuerySchema.parse(req.query);
      const debits = await debitService.getDebits(orgId, query);

      res.status(200).json({
        status: 'success',
        results: debits.length,
        data: debits,
      });
    } catch (error) {
      next(error);
    }
  }

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { id } = req.params;
      const idStr = Array.isArray(id) ? id[0] : (id as string);

      const debit = await debitService.getDebitById(orgId, idStr);

      res.status(200).json({
        status: 'success',
        data: debit,
      });
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user!.id;
      const body = createDebitSchema.parse(req.body);

      const debit = await debitService.createDebit(orgId, userId, body);

      res.status(201).json({
        status: 'success',
        message: 'Debit expense recorded successfully',
        data: debit,
      });
    } catch (error) {
      next(error);
    }
  }

  async exportExcel(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { buffer, filename, contentType } =
        await debitService.exportDebitsToSpreadsheet(orgId, receiptOrigin(req));

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  }

  async exportCsv(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { buffer, filename, contentType } =
        await debitService.exportDebitsToCsv(orgId);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  }
  async uploadReceipt(req: Request, res: Response, next: NextFunction) {
    try {
      const { reference } = req.params;
      const { receipt_image } = req.body;

      if (!receipt_image || !receipt_image.trim()) {
        res.status(400).json({ status: 'error', message: 'receipt_image (base64) is required' });
        return;
      }

      const org = req.organizationId!;
      const { data, error } = await supabaseAdmin.from('debit_expenses').select('id')
        .eq('organization_id', org).eq('debit_reference', reference).single();
      if (error || !data) {
        res.status(404).json({ message: 'Debit not found' });
        return;
      }
      await debitService.storeReceiptImage(org, data.id, receipt_image);

      res.status(200).json({
        status: 'success',
        message: `Receipt stored for debit ${reference}`,
      });
    } catch (error) {
      next(error);
    }
  }

  async getReceiptImage(req: Request, res: Response, next: NextFunction) {
    try {
      const ref = Array.isArray(req.params.reference) ? req.params.reference[0] : req.params.reference;
      const remote = req.query.id !== undefined;
      const receipt = remote ? await downloadPersisted(ref, req.query) : getStoredReceipt(ref);
      if (!receipt || (!remote && !validReceiptLink(ref, receipt.buffer, req.query.sig))) {
        res.status(404).send('Receipt image not found');
        return;
      }
      const mime = receipt.extension === 'jpg' ? 'image/jpeg' : `image/${receipt.extension}`;
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'private, no-store');
      res.attachment(`${ref}.${receipt.extension}`);
      res.send(receipt.buffer);
    } catch (error) {
      next(error);
    }
  }
}

export const debitController = new DebitController();

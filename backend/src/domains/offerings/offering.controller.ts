import { Request, Response, NextFunction } from 'express';
import { offeringService } from './offering.service';
import {
  createOfferingSchema,
  updateOfferingSchema,
  offeringQuerySchema,
} from './offering.schema';

export class OfferingController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const query = offeringQuerySchema.parse(req.query);
      const offerings = await offeringService.getOfferings(orgId, query);

      res.status(200).json({
        status: 'success',
        results: offerings.length,
        data: offerings,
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

      const offering = await offeringService.getOfferingById(orgId, idStr);

      res.status(200).json({
        status: 'success',
        data: offering,
      });
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user!.id;
      const body = createOfferingSchema.parse(req.body);

      const offering = await offeringService.createOffering(orgId, userId, body);

      res.status(201).json({
        status: 'success',
        message: 'Offering collection recorded successfully',
        data: offering,
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user!.id;
      const { id } = req.params;
      const idStr = Array.isArray(id) ? id[0] : (id as string);
      const body = updateOfferingSchema.parse(req.body);

      const updated = await offeringService.updateOffering(orgId, userId, idStr, body);

      res.status(200).json({
        status: 'success',
        message: 'Offering collection updated successfully',
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user!.id;
      const { id } = req.params;
      const idStr = Array.isArray(id) ? id[0] : (id as string);

      const result = await offeringService.deleteOffering(orgId, userId, idStr);

      res.status(200).json({
        status: 'success',
        message: 'Offering collection deleted successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async exportExcel(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { buffer, filename, contentType } =
        await offeringService.exportOfferingsToSpreadsheet(orgId);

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
        await offeringService.exportOfferingsToCsv(orgId);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  }
}

export const offeringController = new OfferingController();

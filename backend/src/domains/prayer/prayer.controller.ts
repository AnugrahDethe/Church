import { Request, Response, NextFunction } from 'express';
import { prayerService } from './prayer.service';
import {
  createPrayerSchema,
  updatePrayerSchema,
  prayerQuerySchema,
} from './prayer.schema';

export class PrayerController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';
      const roleName = req.role?.name || '';
      const query = prayerQuerySchema.parse(req.query);

      const items = await prayerService.getPrayerRequests(orgId, userId, roleName, query);

      res.status(200).json({
        status: 'success',
        results: items.length,
        data: items,
      });
    } catch (error) {
      next(error);
    }
  }

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';
      const roleName = req.role?.name || '';
      const { id } = req.params as { id: string };

      const item = await prayerService.getPrayerRequestById(orgId, userId, roleName, id);

      res.status(200).json({
        status: 'success',
        data: item,
      });
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';

      const input = createPrayerSchema.parse(req.body);

      const item = await prayerService.createPrayerRequest(orgId, userId, input);

      res.status(201).json({
        status: 'success',
        message: 'Prayer request submitted successfully',
        data: item,
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';
      const roleName = req.role?.name || '';
      const { id } = req.params as { id: string };

      const input = updatePrayerSchema.parse(req.body);

      const item = await prayerService.updatePrayerRequest(orgId, userId, roleName, id, input);

      res.status(200).json({
        status: 'success',
        message: 'Prayer request updated successfully',
        data: item,
      });
    } catch (error) {
      next(error);
    }
  }

  async markAnswered(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';
      const roleName = req.role?.name || '';
      const { id } = req.params as { id: string };

      const item = await prayerService.markAsAnswered(orgId, userId, roleName, id);

      res.status(200).json({
        status: 'success',
        message: 'Prayer request marked as answered',
        data: item,
      });
    } catch (error) {
      next(error);
    }
  }

  async archive(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';
      const roleName = req.role?.name || '';
      const { id } = req.params as { id: string };

      const item = await prayerService.archivePrayerRequest(orgId, userId, roleName, id);

      res.status(200).json({
        status: 'success',
        message: 'Prayer request archived successfully',
        data: item,
      });
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';
      const roleName = req.role?.name || '';
      const { id } = req.params as { id: string };

      await prayerService.deletePrayerRequest(orgId, userId, roleName, id);

      res.status(200).json({
        status: 'success',
        message: 'Prayer request deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}

export const prayerController = new PrayerController();

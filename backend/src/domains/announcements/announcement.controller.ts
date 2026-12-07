import { Request, Response, NextFunction } from 'express';
import { announcementService } from './announcement.service';
import {
  createAnnouncementSchema,
  updateAnnouncementSchema,
} from './announcement.schema';

export class AnnouncementController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const announcements = await announcementService.getAnnouncements(orgId);

      res.status(200).json({
        status: 'success',
        results: announcements.length,
        data: announcements,
      });
    } catch (error) {
      next(error);
    }
  }

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { id } = req.params as { id: string };

      const announcement = await announcementService.getAnnouncementById(orgId, id);

      res.status(200).json({
        status: 'success',
        data: announcement,
      });
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';

      const input = createAnnouncementSchema.parse(req.body);

      const announcement = await announcementService.createAnnouncement(orgId, userId, input);

      res.status(201).json({
        status: 'success',
        message: 'Announcement created successfully',
        data: announcement,
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';
      const { id } = req.params as { id: string };

      const input = updateAnnouncementSchema.parse(req.body);

      const announcement = await announcementService.updateAnnouncement(orgId, userId, id, input);

      res.status(200).json({
        status: 'success',
        message: 'Announcement updated successfully',
        data: announcement,
      });
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user?.id || '';
      const { id } = req.params as { id: string };

      await announcementService.deleteAnnouncement(orgId, userId, id);

      res.status(200).json({
        status: 'success',
        message: 'Announcement deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}

export const announcementController = new AnnouncementController();

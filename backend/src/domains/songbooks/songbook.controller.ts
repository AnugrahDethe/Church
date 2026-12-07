import { Request, Response, NextFunction } from 'express';
import { songbookService } from './songbook.service';

export class SongbookController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const data = await songbookService.listSongbooks(orgId);
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }

  async listJobs(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const data = songbookService.listJobs(orgId);
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }

  async getJob(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const jobId = Array.isArray(req.params.jobId) ? req.params.jobId[0] : req.params.jobId;
      const data = songbookService.getJob(orgId, jobId);
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }

  async getOne(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const data = await songbookService.getSongbook(orgId, id);
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }

  async uploadPdf(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const userId = req.user!.id;
      const { title, subtitle, language, pdfBase64, filename } = req.body;

      const job = songbookService.startPdfImportJob(orgId, userId, {
        title,
        subtitle,
        language,
        pdfBuffer: req.file?.buffer,
        pdfBase64,
        filename: req.file?.originalname || filename,
      });

      res.status(202).json({ status: 'success', data: job });
    } catch (error) {
      next(error);
    }
  }

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      await songbookService.deleteSongbook(orgId, id);
      res.status(200).json({ status: 'success', message: 'Songbook deleted' });
    } catch (error) {
      next(error);
    }
  }
}

export const songbookController = new SongbookController();

import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { orgService } from './org.service';
import { badRequest } from '../../utils/errors';

const createOrgSchema = z.object({
  name: z.string().min(3).max(100),
  country: z.string().length(2).default('IN'),
});

export class OrgController {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createOrgSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(badRequest(parsed.error.errors[0].message));
      }

      const org = await orgService.createOrganization({
        name: parsed.data.name,
        country: parsed.data.country,
        userId: req.user!.id
      });

      res.status(201).json({
        status: 'success',
        data: org
      });
    } catch (error) {
      next(error);
    }
  }

  // Future: get settings, update org, etc.
}

export const orgController = new OrgController();

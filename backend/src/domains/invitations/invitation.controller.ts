import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { invitationService } from './invitation.service';
import { badRequest } from '../../utils/errors';

const generateSchema = z.object({
  roleId: z.string().uuid().optional(),
  note: z.string().optional()
});

const joinSchema = z.object({
  code: z.string().min(6).max(10)
});

export class InvitationController {
  
  async generate(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = generateSchema.safeParse(req.body);
      if (!parsed.success) return next(badRequest(parsed.error.errors[0].message));

      const orgId = req.organizationId!;
      const userId = req.user!.id;

      const invite = await invitationService.generateInvite(orgId, userId, parsed.data.roleId, parsed.data.note);

      res.status(201).json({ status: 'success', data: invite });
    } catch (error) {
      next(error);
    }
  }

  async validate(req: Request, res: Response, next: NextFunction) {
    try {
      const { code } = req.params;
      if (!code) return next(badRequest('Code is required'));

      const codeString = Array.isArray(code) ? code[0] : (code as string);
      const data = await invitationService.validateCode(codeString.toUpperCase());
      
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }

  async join(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = joinSchema.safeParse(req.body);
      if (!parsed.success) return next(badRequest('Invalid code format'));

      const userId = req.user!.id;
      const membership = await invitationService.joinWithCode(userId, parsed.data.code.toUpperCase());

      res.status(200).json({ status: 'success', data: membership });
    } catch (error) {
      next(error);
    }
  }
}

export const invitationController = new InvitationController();

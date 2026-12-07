import { Request, Response, NextFunction } from 'express';
import { memberService } from './member.service';

export class MemberController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const members = await memberService.getMembers(orgId);
      
      res.status(200).json({ status: 'success', data: members });
    } catch (error) {
      next(error);
    }
  }

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { id } = req.params;
      
      const idString = Array.isArray(id) ? id[0] : (id as string);
      const member = await memberService.getMemberById(orgId, idString);
      
      res.status(200).json({ status: 'success', data: member });
    } catch (error) {
      next(error);
    }
  }

  async updateRole(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.organizationId!;
      const { id } = req.params;
      const { role } = req.body;

      if (!role) {
        return res.status(400).json({ status: 'error', message: 'Role is required' });
      }

      const idString = Array.isArray(id) ? id[0] : (id as string);
      const updatedMember = await memberService.updateMemberRole(orgId, idString, role);

      res.status(200).json({ status: 'success', data: updatedMember });
    } catch (error) {
      next(error);
    }
  }
}

export const memberController = new MemberController();

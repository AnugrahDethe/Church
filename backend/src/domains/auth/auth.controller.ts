import { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service';

export class AuthController {
  async bootstrap(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const data = await authService.getSessionBootstrap(userId);
      
      res.status(200).json({
        status: 'success',
        data
      });
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();

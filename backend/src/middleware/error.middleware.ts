import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (err instanceof ZodError) {
    const errorDetails = err.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
    logger.warn(`Validation Error on ${req.method} ${req.path}: ${errorDetails}`);
    return res.status(400).json({
      status: 'error',
      message: `Validation error: ${errorDetails}`,
      errors: err.issues,
    });
  }

  if (err instanceof AppError) {
    if (!err.isOperational) {
      logger.error('Unexpected AppError:', err);
    } else {
      logger.warn(`Operational Error: ${err.message}`, { path: req.path, method: req.method });
    }
    
    return res.status(err.statusCode).json({
      status: 'error',
      message: err.message,
    });
  }

  // Fallback for unhandled errors
  logger.error('Unhandled Error:', err);
  return res.status(500).json({
    status: 'error',
    message: err.message || 'Internal server error',
  });
};

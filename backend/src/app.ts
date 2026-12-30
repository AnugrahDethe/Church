import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './middleware/error.middleware';
import { globalLimiter } from './middleware/rate-limit';
import { logger } from './utils/logger';

// Domains
import authRoutes from './domains/auth/auth.routes';
import orgRoutes from './domains/organizations/org.routes';
import invitationRoutes from './domains/invitations/invitation.routes';
import memberRoutes from './domains/members/member.routes';
import bibleRoutes from './domains/bible/bible.routes';
import offeringRoutes from './domains/offerings/offering.routes';
import debitRoutes from './domains/debits/debit.routes';
import accountRoutes from './domains/accounts/account.routes';
import announcementRoutes from './domains/announcements/announcement.routes';
import prayerRoutes from './domains/prayer/prayer.routes';
import reportRoutes from './domains/reports/reports.routes';
import songbookRoutes from './domains/songbooks/songbook.routes';

const app = express();

// Security HTTP headers
app.use(helmet({
  crossOriginResourcePolicy: false,
  crossOriginOpenerPolicy: false,
}));

app.use('/faithly/room', (req, res, next) => {
  // WebKit can require an explicit WebSocket source even for the page's own host.
  const host = req.get('host');
  if (!host || !/^[a-z0-9.-]+(:[0-9]{1,5})?$/i.test(host)) return res.sendStatus(400);
  res.set('Content-Security-Policy', [
    "default-src 'none'", "script-src 'self'", "style-src 'unsafe-inline'",
    "media-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'",
    "connect-src 'self' wss://" + host,
  ].join('; '));
  next();
}, express.static('meeting', { index: 'index.html' }));

// CORS
app.use(cors({
  origin: (origin, callback) => callback(null, true),
  credentials: true,
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-organization-id', 'Accept', 'Origin', 'X-Requested-With'],
  exposedHeaders: ['Content-Disposition', 'Content-Type'],
}));
app.options('*', cors());

// Body parser (allow 25mb for receipt images and PDF songbook uploads)
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Logging
app.use(morgan('combined', {
  stream: { write: (message) => logger.http(message.trim()) }
}));

// Rate limiting
app.use('/api', globalLimiter);

// Health check (lightweight endpoint for Render & UptimeRobot keep-awake pings)
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    message: 'Server is healthy',
    timestamp: new Date().toISOString(),
  });
});

// API Routes (to be mounted)
const apiRouter = express.Router();

// Mount domains
apiRouter.use('/auth', authRoutes);
apiRouter.use('/organizations', orgRoutes);
apiRouter.use('/invitations', invitationRoutes);
apiRouter.use('/members', memberRoutes);
apiRouter.use('/bible', bibleRoutes);
apiRouter.use('/offerings', offeringRoutes);
apiRouter.use('/debits', debitRoutes);
apiRouter.use('/accounts', accountRoutes);
apiRouter.use('/announcements', announcementRoutes);
apiRouter.use('/prayer-requests', prayerRoutes);
// Mount financial accounts reports domain
apiRouter.use('/reports', reportRoutes);
apiRouter.use('/songbooks', songbookRoutes);

app.use(`/api/${env.API_VERSION}`, apiRouter);

// 404 handler
app.all('*', (req: Request, res: Response) => {
  res.status(404).json({
    status: 'error',
    message: `Can't find ${req.originalUrl} on this server!`
  });
});

// Global error handler
app.use(errorHandler);

export default app;

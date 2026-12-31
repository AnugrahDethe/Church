import express, { Request, Response } from 'express';
import { readFileSync } from 'node:fs';
import rateLimit from 'express-rate-limit';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './middleware/error.middleware';
import { globalLimiter } from './middleware/rate-limit';
import { logger } from './utils/logger';

// Domains
import { emailConfirmation } from './domains/auth/email-confirmation';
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

app.use('/auth/verified', emailConfirmation);

const meetingShell = readFileSync('meeting/index.html', 'utf8');
app.use('/faithly/room', (req, res, next) => {
  // WebKit can require an explicit WebSocket source even for the page's own host.
  const host = req.get('host');
  if (!host || !/^[a-z0-9.-]+(:[0-9]{1,5})?$/i.test(host)) return res.sendStatus(400);
  const large = req.path === '/large.html';
  const media = large ? process.env.LIVEKIT_URL || '' : '';
  if (large && (process.env.MEETING_PROVIDER !== 'sfu' || !/^wss:\/\/[a-z0-9.-]+(:[0-9]{1,5})?\/?$/i.test(media))) {
    return res.sendStatus(503);
  }
  res.set('Content-Security-Policy', [
    "default-src 'none'", "script-src 'self'", "style-src 'unsafe-inline'",
    "media-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'",
    "connect-src 'self' wss://" + host + (large ? ' ' + media.replace(/\/$/, '') + ' ' + media.replace(/^wss:/,'https:').replace(/\/$/,'') : ''),
  ].join('; '));
  if (large) {
    return res.set('Cache-Control', 'no-store').type('html').send(meetingShell.replace(
      '<script src="room.js"></script>',
      '<script src="client.js"></script><script src="large.js" data-server="' + media + '"></script>'
    ));
  }
  if (req.path === '/client.js') return res.sendFile(require.resolve('livekit-client'));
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
// Many attendees share a single church Wi-Fi address. Apply a per-account
// limit after authentication in addition to a shared meeting traffic limit.
const meetingTraffic = rateLimit({ windowMs: 60000, max: 1500, standardHeaders: true, legacyHeaders: false });
app.use('/api', (req, res, next) => {
  const path = '/' + env.API_VERSION + '/announcements/meetings';
  return (req.path === path || req.path.startsWith(path + '/') ? meetingTraffic : globalLimiter)(req, res, next);
});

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

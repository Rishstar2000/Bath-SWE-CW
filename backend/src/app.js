import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { errorBody, errorHandler } from './lib/http.js';
import { api } from './routes/index.js';
import { liveAdapter, setPriceAdapter } from './services/food/prices.js';
import { liveConfigured } from './services/food/livePrices.js';

// D6: switching to live prices is configuration only. The planner and list never change.
if (liveConfigured()) setPriceAdapter(liveAdapter());

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') ?? true }));
  app.use(express.json({ limit: '100kb' }));
  // Per-client limit on the whole API (DoS control, 4.5).
  app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }));
  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json(errorBody(404, 'Not found')));
  app.use(errorHandler);
  return app;
}

export default createApp();

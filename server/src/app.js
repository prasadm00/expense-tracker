import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import mongoose from 'mongoose';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { INVESTMENT_TYPES, PAYMENT_METHODS, CURRENCIES } from './constants.js';
import { requireAuth, requireOwner, requireXhrHeader } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import txRoutes from './routes/transactions.js';
import invRoutes from './routes/investments.js';
import budgetRoutes from './routes/budgets.js';
import dashRoutes from './routes/dashboard.js';
import adminRoutes from './routes/admin.js';
import categoryRoutes from './routes/categories.js';
import recurringRoutes from './routes/recurring.js';
import loanRoutes from './routes/loans.js';
import platformRoutes from './routes/platforms.js';
import networthRoutes from './routes/networth.js';
import reportRoutes from './routes/reports.js';
import statsRoutes from './routes/stats.js';
import { categoryLists } from './utils/categories.js';
import { ASSET_CATEGORIES, LIABILITY_CATEGORIES, FREQUENCIES } from './constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Render's proxy: needed for correct client IPs / rate limiting

  app.use(helmet({
    hsts: config.isProd ? { maxAge: 63072000, includeSubDomains: true } : false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: config.isProd ? [] : null,
      },
    },
  }));
  app.use(compression());
  if (!config.isTest) app.use(morgan(config.isProd ? 'combined' : 'dev'));
  // The CSV import routes parse their own (larger) body after authentication.
  const smallJson = express.json({ limit: '50kb' });
  app.use((req, res, next) => (req.path.startsWith('/api/transactions/import') ? next() : smallJson(req, res, next)));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'up' : 'down' }));

  app.use('/api', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.isTest ? 100000 : 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests' },
  }));
  app.use('/api', requireXhrHeader);

  app.use('/api/auth', authRoutes);
  app.get('/api/meta', requireAuth, async (req, res, next) => {
    try {
      const lists = await categoryLists(req.user._id);
      res.json({
        expenseCategories: lists.expense, incomeCategories: lists.income, customCategories: lists.custom,
        investmentTypes: INVESTMENT_TYPES, paymentMethods: PAYMENT_METHODS, currencies: CURRENCIES,
        frequencies: FREQUENCIES, assetCategories: ASSET_CATEGORIES, liabilityCategories: LIABILITY_CATEGORIES,
      });
    } catch (e) { next(e); }
  });
  app.use('/api/transactions', requireAuth, txRoutes);
  app.use('/api/investments', requireAuth, invRoutes);
  app.use('/api/platforms', requireAuth, platformRoutes);
  app.use('/api/budgets', requireAuth, budgetRoutes);
  app.use('/api/categories', requireAuth, categoryRoutes);
  app.use('/api/recurring', requireAuth, recurringRoutes);
  app.use('/api/loans', requireAuth, loanRoutes);
  app.use('/api/networth', requireAuth, networthRoutes);
  app.use('/api/reports', requireAuth, reportRoutes);
  app.use('/api/stats', requireAuth, statsRoutes);
  app.use('/api/dashboard', requireAuth, dashRoutes);
  app.use('/api/admin', requireAuth, requireOwner, adminRoutes);
  app.use('/api', notFound);

  const dist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(dist)) {
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(dist, { maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}

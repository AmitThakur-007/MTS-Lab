import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import authRoutes from './routes/auth';
import usersRoutes from './routes/users';
import repairsRoutes from './routes/repairs';
import repairTransfersRoutes from './routes/repairTransfers';
import customersRoutes from './routes/customers';
import inventoryRoutes from './routes/inventory';
import couriersRoutes from './routes/couriers';
import batteryWarrantiesRoutes from './routes/batteryWarranties';
import attendanceRoutes from './routes/attendance';
import repairDamageRoutes from './routes/repairDamage';
import repairPricesRoutes from './routes/repairPrices';
import slidesRoutes from './routes/slides';
import slidesCmsRoutes, { publicPromotionalBannersRouter } from './routes/slidesCms';
import productsRoutes from './routes/products';
import shopRoutes, { publicShopRouter } from './routes/shop';
import notificationsRoutes from './routes/notifications';
import dashboardRoutes from './routes/dashboard';
import revenueRoutes from './routes/revenue';
import superAdminRoutes from './routes/superAdmin';
import securityRoutes from './routes/security';
import uploadRoutes from './routes/upload';
import eventsRoutes from './routes/events';
import publicRoutes from './routes/public';
import seoRoutes from './routes/seo';
import smsRoutes from './routes/sms';
import technicianManagerRoutes from './routes/technicianManager';
import jobsRoutes from './routes/jobs';
import { getSystemThemeConfigAsync } from './services/systemThemeService';
import { config, supabaseAdmin } from './config/supabase';
import { telemetryMiddleware } from './services/telemetryService';
import { createCompressionMiddleware } from './middleware/compression';
import { csrfProtectionMiddleware } from './utils/securityHelpers';
import { isLocalSnapshotEnabled } from './utils/localSnapshot';

export const HASHED_ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const HTML_REVALIDATE_CACHE_CONTROL = 'public, max-age=0, must-revalidate';

export function isAssetsPath(reqPath: string): boolean {
  return reqPath === '/assets' || reqPath.startsWith('/assets/');
}

export function missingAssetHandler(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (!isAssetsPath(req.path)) return next();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(404).type('text/plain').send('Asset not found.');
}

export function createStaticDistMiddleware(distPath: string) {
  return express.static(distPath, {
    setHeaders: (res, filePath) => {
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.endsWith('.html')) {
        res.setHeader('Cache-Control', HTML_REVALIDATE_CACHE_CONTROL);
      } else if (normalized.includes('/assets/images/')) {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=2592000');
      } else if (normalized.includes('/assets/')) {
        res.setHeader('Cache-Control', HASHED_ASSET_CACHE_CONTROL);
      }
    },
  });
}

export function createSpaFallbackHandler(distPath: string) {
  return (req: express.Request, res: express.Response) => {
    if (isAssetsPath(req.path)) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(404).type('text/plain').send('Asset not found.');
    }
    res.setHeader('Cache-Control', HTML_REVALIDATE_CACHE_CONTROL);
    return res.sendFile(path.join(distPath, 'index.html'));
  };
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(telemetryMiddleware);
  app.use(createCompressionMiddleware());
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));
  app.use(cookieParser());

  // Build live-site CSP (Report-Only) from verified origins; no 'unsafe-eval' or wildcards
  let supabaseHttpsOrigin = '';
  let supabaseWssOrigin = '';
  if (config.supabaseUrl) {
    try {
      const parsedSupabase = new URL(config.supabaseUrl);
      if (parsedSupabase.protocol === 'https:' || parsedSupabase.protocol === 'http:') {
        supabaseHttpsOrigin = parsedSupabase.origin;
        const wsProtocol = parsedSupabase.protocol === 'https:' ? 'wss:' : 'ws:';
        supabaseWssOrigin = `${wsProtocol}//${parsedSupabase.host}`;
      }
    } catch (_) {}
  }

  const cspReportOnlyDirectives = [
    "default-src 'self'",
    "script-src 'self' 'sha256-RXMAgBKaU4RZ1+jD0cw0010dGGpmBqEa/mmIU+TGETo='",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://res.cloudinary.com${supabaseHttpsOrigin ? ` ${supabaseHttpsOrigin}` : ''}`,
    "font-src 'self' data:",
    `connect-src 'self' https://res.cloudinary.com${supabaseHttpsOrigin ? ` ${supabaseHttpsOrigin}` : ''}${supabaseWssOrigin ? ` ${supabaseWssOrigin}` : ''}`,
    `frame-src 'self' https://www.openstreetmap.org https://res.cloudinary.com${supabaseHttpsOrigin ? ` ${supabaseHttpsOrigin}` : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
    "form-action 'self'",
  ].join('; ');

  // Production Security Headers
  app.use((req, res, next) => {
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    const isAiStudioPreviewHost =
      reqHost.includes('.run.app') || reqHost.includes('aistudio.google.com');

    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (isAiStudioPreviewHost) {
      res.setHeader(
        'Content-Security-Policy',
        "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com"
      );
    } else {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Content-Security-Policy-Report-Only', cspReportOnlyDirectives);
    }
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Asynchronously pre-hydrate system theme from persistent store
  getSystemThemeConfigAsync().catch(() => {});

  const staticMediaCacheOptions: Parameters<typeof express.static>[1] = {
    maxAge: '7d',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=2592000');
    },
  };

  // Static uploads directory (mkdir only in non-production local dev)
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (isLocalSnapshotEnabled() && !fs.existsSync(uploadsDir)) {
    try {
      fs.mkdirSync(uploadsDir, { recursive: true });
    } catch (_) {}
  }
  if (fs.existsSync(uploadsDir)) {
    app.use('/uploads', express.static(uploadsDir, staticMediaCacheOptions));
  }
  app.use('/uploads', (_req, res) => {
    res.status(404).json({ error: 'Uploaded asset not found.' });
  });

  // Static assets/images directory (read-only in production/serverless)
  const publicAssetsImagesDir = path.join(process.cwd(), 'public', 'assets', 'images');
  if (isLocalSnapshotEnabled() && !fs.existsSync(publicAssetsImagesDir)) {
    try {
      fs.mkdirSync(publicAssetsImagesDir, { recursive: true });
    } catch (_) {}
  }
  if (fs.existsSync(publicAssetsImagesDir)) {
    app.use('/assets/images', express.static(publicAssetsImagesDir, staticMediaCacheOptions));
    app.use('/public/assets/images', express.static(publicAssetsImagesDir, staticMediaCacheOptions));
  }

  // Enforce CSRF protection (Origin/Referer, Sec-Fetch-Site, and cookie-auth checks) on API mutations
  app.use('/api', csrfProtectionMiddleware);

  // Mount API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/user', usersRoutes);
  app.use('/api/staff', usersRoutes);
  app.use('/api/staffs', usersRoutes);
  app.use('/api/security', securityRoutes);
  app.use('/api/repairs', repairsRoutes);
  app.use('/api/repair', repairsRoutes);
  app.use('/api/repair-transfers', repairTransfersRoutes);
  app.use('/api/repair-transfer', repairTransfersRoutes);
  app.use('/api/customers', customersRoutes);
  app.use('/api/customer', customersRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/couriers', couriersRoutes);
  app.use('/api/courier', couriersRoutes);
  app.use('/api/battery-warranties', batteryWarrantiesRoutes);
  app.use('/api/battery-warranty', batteryWarrantiesRoutes);
  app.use('/api/warranties', batteryWarrantiesRoutes);
  app.use('/api/warranty', batteryWarrantiesRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/repair-damage', repairDamageRoutes);
  app.use('/api/repair-prices', repairPricesRoutes);
  app.use('/api/public/repair-prices', repairPricesRoutes);
  app.use('/api/slides', slidesRoutes);
  app.use('/api/admin/slides', slidesRoutes);
  app.use('/api/admin/slides-cms', slidesCmsRoutes);
  app.use('/api/slides-cms', slidesCmsRoutes);
  app.use('/api/public/promotional-banners', publicPromotionalBannersRouter);
  app.use('/api/products', productsRoutes);
  app.use('/api/public/products', productsRoutes);
  app.use('/api/shop', shopRoutes);
  app.use('/api/public/shop', publicShopRouter);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/revenue', revenueRoutes);
  app.use('/api/finance', revenueRoutes);
  app.use('/api/admin', superAdminRoutes);
  app.use('/api/team', superAdminRoutes);
  app.use('/api/share', superAdminRoutes);
  app.use('/api/access-requests', securityRoutes);
  app.use('/api/approved-devices', securityRoutes);
  app.use('/api/upload', uploadRoutes);
  app.use('/api/events', eventsRoutes);
  app.use('/api/sms', smsRoutes);
  app.use('/api/technician-manager', technicianManagerRoutes);
  app.use('/api/technicians-manager', technicianManagerRoutes);
  app.use('/api/jobs', jobsRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api', publicRoutes);

  // Mount SEO router for crawler-readable HTML and sitemap.xml
  app.use('/', seoRoutes);

  // Operational System Health Check
  app.get('/api/health', async (_req, res) => {
    let dbStatus = config.isSupabaseConfigured ? 'connected' : 'unconfigured';
    if (config.isSupabaseConfigured) {
      try {
        const { error } = await supabaseAdmin.from('User').select('id').limit(1);
        if (error) dbStatus = 'degraded';
      } catch (_) {
        dbStatus = 'unavailable';
      }
    }

    const isHealthy = dbStatus === 'connected';
    const isDetailedHealth = process.env.NODE_ENV !== 'production';
    const mem = process.memoryUsage();
    return res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? 'healthy' : 'degraded',
      database: dbStatus,
      ...(isDetailedHealth
        ? {
            uptimeSeconds: Math.floor(process.uptime()),
            memory: {
              rssMb: Math.round(mem.rss / 1024 / 1024),
              heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
            },
            environment: process.env.NODE_ENV || 'development',
          }
        : {}),
      timestamp: new Date().toISOString(),
    });
  });

  // Global API 404 Handler (ensures frontend receives JSON instead of HTML error pages)
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      success: false,
      error: 'NotFound',
      message: `API route ${req.method} ${req.path} not found.`,
    });
  });

  // Never fall through missing /assets/ requests to HTML inside the Vercel serverless handler
  if (process.env.VERCEL) {
    app.use(missingAssetHandler);
  }

  // Centralized Production Error Handling Middleware
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error(`[EXPRESS API ERROR] ${req.method} ${req.url}:`, err?.message || err);
    if (res.headersSent) {
      return next(err);
    }
    const statusCode = typeof err?.status === 'number' && err.status >= 400 && err.status <= 599 ? err.status : 500;
    const isProd = process.env.NODE_ENV === 'production';
    return res.status(statusCode).json({
      success: false,
      error: isProd && statusCode >= 500 ? 'InternalServerError' : err?.name || 'InternalServerError',
      message:
        isProd && statusCode >= 500
          ? 'An unexpected internal server error occurred.'
          : err?.message || 'An unexpected internal server error occurred.',
      status: statusCode,
    });
  });

  return app;
}

export default createApp();


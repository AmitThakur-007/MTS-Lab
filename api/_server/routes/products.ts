import { Router, Request, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize, normalizeRole } from '../middleware/rbac';
import {
  createShopProduct,
  deleteShopProduct,
  getShopProductById,
  listShopProducts,
  updateShopProduct,
} from '../services/shopStorage';
import { getShopCapabilitiesForRole } from '../../../src/types/shop';
import { serverCache, sendJsonWithEtag } from '../services/serverCache';

const router = Router();
const SHOP_ACCESS_ROLES = ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'];
const SHOP_ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN'];

// GET /api/products (authenticated staff) & GET /api/public/products (public published-only)
router.get(
  '/',
  (req: Request, res: Response, next) => {
    if (req.baseUrl.includes('/public')) {
      return next();
    }
    return authenticate(req as AuthRequest, res, () =>
      authorize(SHOP_ACCESS_ROLES)(req as AuthRequest, res, next)
    );
  },
  async (req: Request, res: Response) => {
    try {
      const isPublicRequest = req.baseUrl.includes('/public');
      const { category, search, status } = req.query;

      if (isPublicRequest) {
        const cacheKey = `shop-public:v1products:${String(category || '')}:${String(search || '').slice(0, 80)}`;
        const { value: products, status: cacheStatus } = await serverCache.getOrSet(
          cacheKey,
          { namespace: 'shop-public', ttlMs: 30_000, staleTtlMs: 120_000 },
          () =>
            listShopProducts({
              publicOnly: true,
              category: category && category !== 'ALL' ? String(category) : undefined,
              search: search ? String(search) : undefined,
            })
        );
        return sendJsonWithEtag(req, res, products, {
          cacheControl: 'public, max-age=0, must-revalidate',
          cacheStatus,
        });
      }

      const products = await listShopProducts({
        publicOnly: false,
        status: status ? String(status) : undefined,
        category: category && category !== 'ALL' ? String(category) : undefined,
        search: search ? String(search) : undefined,
      });

      res.setHeader('Cache-Control', 'private, no-cache');
      return res.json(products);
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to retrieve products.' });
    }
  }
);

// POST /api/products
router.post('/', authenticate, authorize(SHOP_ACCESS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const role = normalizeRole(req.user?.role);
    const caps = getShopCapabilitiesForRole(role);
    const requestedStatus = req.body?.status ? String(req.body.status).trim().toUpperCase() : 'DRAFT';

    if (!caps.canPublishProducts && requestedStatus !== 'DRAFT') {
      return res.status(403).json({
        error: 'Only Super Admin or Admin can publish, unpublish, or archive products.',
      });
    }

    const created = await createShopProduct(
      { ...req.body, status: caps.canPublishProducts ? requestedStatus : 'DRAFT' },
      req.user || {}
    );
    return res.status(201).json(created);
  } catch (err: any) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) console.error('[CREATE PRODUCT ERROR]', err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create product.' });
  }
});

// PUT /api/products/:id
router.put('/:id', authenticate, authorize(SHOP_ACCESS_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const role = normalizeRole(req.user?.role);
    const caps = getShopCapabilitiesForRole(role);
    const existing = await getShopProductById(req.params.id, false);
    if (!existing) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const payload = { ...req.body };
    if (!caps.canPublishProducts) {
      if (req.body?.status && String(req.body.status).trim().toUpperCase() !== existing.status) {
        return res.status(403).json({
          error: 'Only Super Admin or Admin can publish, unpublish, or archive products.',
        });
      }
      delete payload.status;
    }

    const updated = await updateShopProduct(req.params.id, payload, req.user || {});
    return res.json(updated);
  } catch (err: any) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) console.error('[UPDATE PRODUCT ERROR]', err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update product record.' });
  }
});

// DELETE /api/products/:id
router.delete('/:id', authenticate, authorize(SHOP_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    await deleteShopProduct(req.params.id, req.user || {});
    return res.json({ success: true, message: 'Product deleted.' });
  } catch (err: any) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) console.error('[DELETE PRODUCT ERROR]', err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete product.' });
  }
});

export default router;

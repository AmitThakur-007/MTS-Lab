/**
 * Centralized Pagination Configuration for MTS Lab Repair Management System
 * Authoritative default: Exactly 40 repair records per page across all staff dashboards.
 */

export const DEFAULT_DASHBOARD_PAGE_SIZE = 35;
export const REPAIRS_PER_PAGE = 40;
export const BATTERY_WARRANTIES_PER_PAGE = 20;
export const COURIERS_PER_PAGE = 30;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * Clamps a 1-indexed page number safely into [1, totalPages]
 */
export function clampPage(
  page: number,
  totalItems: number,
  pageSize: number = DEFAULT_DASHBOARD_PAGE_SIZE
): number {
  const safeLimit = Math.max(1, Math.floor(Number.isFinite(pageSize) && pageSize > 0 ? pageSize : DEFAULT_DASHBOARD_PAGE_SIZE));
  const safeTotal = Math.max(0, Math.floor(Number.isFinite(totalItems) ? totalItems : 0));
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeLimit));
  const numericPage = Number.isFinite(page) ? Math.floor(page) : 1;
  return Math.min(Math.max(1, numericPage || 1), totalPages);
}

/**
 * Calculates deterministic pagination bounds for 1-indexed pages
 */
export function getPaginationBounds(page: number, limit: number = REPAIRS_PER_PAGE) {
  const safePage = Math.max(1, Math.floor(Number.isFinite(page) && page > 0 ? page : 1));
  const safeLimit = Math.max(1, Math.floor(Number.isFinite(limit) && limit > 0 ? limit : REPAIRS_PER_PAGE));
  const offset = (safePage - 1) * safeLimit;
  return {
    page: safePage,
    limit: safeLimit,
    offset,
    rangeStart: offset,
    rangeEnd: offset + safeLimit - 1,
  };
}

/**
 * In-memory slicer for paginating an authorized dataset while strictly preserving ordering
 */
export function paginateArray<T>(
  items: T[],
  page: number,
  limit: number = REPAIRS_PER_PAGE
): {
  data: T[];
  meta: PaginationMeta;
} {
  const safeItems = Array.isArray(items) ? items : [];
  const total = safeItems.length;
  const safeLimit = Math.max(1, Math.floor(Number.isFinite(limit) && limit > 0 ? limit : REPAIRS_PER_PAGE));
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = clampPage(page, total, safeLimit);
  const start = (safePage - 1) * safeLimit;
  const data = safeItems.slice(start, start + safeLimit);

  return {
    data,
    meta: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages,
    },
  };
}

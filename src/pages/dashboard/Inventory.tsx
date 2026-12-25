import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Package, 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  ArrowUpRight, 
  ArrowDownLeft, 
  History, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  Layers, 
  Tag, 
  MapPin, 
  Building2, 
  Wrench, 
  Smartphone, 
  Clock, 
  Filter, 
  Grid, 
  List, 
  Loader2, 
  RotateCcw, 
  Check, 
  X, 
  Folder, 
  FolderPlus, 
  ChevronRight, 
  SlidersHorizontal, 
  Boxes, 
  ShieldAlert, 
  Info, 
  Sliders, 
  MoveRight, 
  Archive, 
  RefreshCw, 
  ArrowUpDown, 
  CheckSquare, 
  Square,
  Barcode,
  ExternalLink,
  ChevronLeft,
  FileText,
  Tv,
  Laptop,
  Tablet
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle 
} from '@/components/ui/dialog';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useDashboardCache } from '@/store/dashboardCache';
import { toast } from 'sonner';
import { formatNPR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useRealtimeSync } from '@/services/realtime';
import { syncEntityToSupabase as syncEntityToRtdb, deleteEntityFromSupabase as deleteEntityFromRtdb, syncEntityToSupabase, deleteEntityFromSupabase } from '@/lib/supabase';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { format } from 'date-fns';
import { InventoryFilesManager } from '@/components/inventory/InventoryFilesManager';
import { StatCardSkeleton, TableSkeleton, FilterBarSkeleton } from '@/components/common/SkeletonLoaders';
import { SkeletonRegion } from '@/components/common/SkeletonShapes';
import { Skeleton } from '@/components/ui/skeleton';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';

const REPAIR_CATEGORIES = [
  'Displays',
  'Batteries',
  'Charging Ports',
  'Cameras',
  'Back Panels',
  'Flex Cables',
  'IC / Chips',
  'Speakers',
  'Microphones',
  'Connectors',
  'Screws',
  'Adhesives',
  'Repair Tools',
  'Cleaning Materials',
  'Spare Parts',
  'Consumables',
  'Accessories',
  'Other'
];

const UNIT_OPTIONS = [
  'Piece',
  'Set',
  'Box',
  'Meter',
  'Gram',
  'Bottle',
  'Roll',
  'Pack'
];

export interface InventoryItemData {
  id: string;
  name: string;
  brand?: string | null;
  model?: string | null;
  sku?: string | null;
  category: string;
  subcategory?: string | null;
  compatibility?: string | null;
  unit: string;
  currentStock: number;
  minStockLevel: number;
  maxStockLevel?: number | null;
  purchasePrice?: number | null;
  sellingPrice?: number | null;
  supplier?: string | null;
  storageLocation?: string | null;
  description?: string | null;
  notes?: string | null;
  imageUrl?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  transactions?: any[];
}

export interface CustomInventoryFolder {
  id: string;
  brand: string;
  model?: string | null;
  category?: string | null;
  subcategory?: string | null;
  createdAt?: string;
}

export function getDeviceType(item: any): 'Smartphone' | 'Tablet' | 'iPad' | 'Laptop' | 'TV' | 'Other' {
  const combined = `${item.name || ''} ${item.model || ''} ${item.subcategory || ''} ${item.category || ''} ${item.compatibility || ''}`.toLowerCase();
  
  if (combined.includes('ipad')) return 'iPad';
  if (combined.includes('tablet') || combined.includes('tab ') || combined.includes('tab-')) return 'Tablet';
  if (combined.includes('laptop') || combined.includes('macbook') || combined.includes('notebook') || combined.includes('thinkpad')) return 'Laptop';
  if (combined.includes('tv') || combined.includes('television') || combined.includes('smart tv') || combined.includes('oled tv') || combined.includes('led tv')) return 'TV';
  if (
    combined.includes('phone') || 
    combined.includes('iphone') || 
    combined.includes('galaxy s') || 
    combined.includes('galaxy a') || 
    combined.includes('galaxy z') || 
    combined.includes('galaxy note') ||
    combined.includes('pixel') || 
    combined.includes('redmi') || 
    combined.includes('xiaomi') || 
    combined.includes('oneplus') || 
    combined.includes('oppo') || 
    combined.includes('vivo') || 
    combined.includes('realme') || 
    combined.includes('huawei') ||
    combined.includes('smartphone') ||
    (item.category && ['Displays', 'Batteries', 'Charging Ports', 'Cameras', 'Back Panels', 'Flex Cables'].includes(item.category) && !combined.includes('laptop') && !combined.includes('tv'))
  ) {
    return 'Smartphone';
  }
  
  return 'Other';
}

export default function Inventory() {
  const { token, user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isAdmin = isSuperAdmin || user?.role === 'ADMIN';
  const isManager = user?.role === 'MANAGER';
  const isReceptionist = user?.role === 'RECEPTIONIST';
  const isInventoryManager = user?.role === 'INVENTORY_MANAGER';
  const isTechnician = user?.role === 'TECHNICIAN' || user?.role === 'LEAD_TECHNICIAN';

  const canManage = isSuperAdmin || isAdmin || isManager || isReceptionist || isInventoryManager || isTechnician;
  const canDelete = isSuperAdmin || isAdmin || isManager || isInventoryManager;

  // Data states
  const [items, setItems] = useState<InventoryItemData[]>([]);
  const [customFolders, setCustomFolders] = useState<CustomInventoryFolder[]>([]);
  const [stats, setStats] = useState<{
    totalProducts: number;
    totalStockUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalValuation: number;
    totalSellingValuation?: number;
    potentialProfit?: number;
    profitMargin?: number;
    archivedProductsCount?: number;
    archivedValuation?: number;
    deviceCounts?: Record<string, number>;
    recentTxCount: number;
  }>({
    totalProducts: 0,
    totalStockUnits: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    totalValuation: 0,
    totalSellingValuation: 0,
    potentialProfit: 0,
    profitMargin: 0,
    archivedProductsCount: 0,
    archivedValuation: 0,
    deviceCounts: { Smartphone: 0, Tablet: 0, iPad: 0, Laptop: 0, TV: 0, Other: 0 },
    recentTxCount: 0
  });
  const [categories, setCategories] = useState<string[]>(REPAIR_CATEGORIES);
  const [suppliersList, setSuppliersList] = useState<string[]>([]);
  const [locationsList, setLocationsList] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [itemsError, setItemsError] = useState<LoadErrorState | null>(null);
  const [statsError, setStatsError] = useState<LoadErrorState | null>(null);
  const fetchSeqRef = useRef(0);
  const itemsLoadedRef = useRef(false);
  const lastUserIdRef = useRef<string | undefined>(user?.id);

  // Hierarchy Navigation state
  // null at root -> displays Brand folders
  // brand set, model null -> displays Model folders for that brand
  // brand & model set, category null -> displays Category folders for that model
  // brand, model, category set -> displays individual Inventory Items in that category
  const [navPath, setNavPath] = useState<{
    brand: string | null;
    model: string | null;
    category: string | null;
  }>({
    brand: null,
    model: null,
    category: null
  });

  // Multi-Selection State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'ARCHIVED'>('ALL');
  const [deviceFilter, setDeviceFilter] = useState<'ALL' | 'Smartphone' | 'Tablet' | 'iPad' | 'Laptop' | 'TV' | 'Other'>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [sortBy, setSortBy] = useState<'updatedAt' | 'name' | 'stock' | 'price' | 'sku'>('updatedAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [folderTab, setFolderTab] = useState<'PARTS' | 'FILES'>('PARTS');

  // Independent pagination state (35 per page) across hierarchy levels, search, and audit log modal
  const [searchResultsPage, setSearchResultsPage] = useState(1);
  const [brandsPage, setBrandsPage] = useState(1);
  const [modelsPage, setModelsPage] = useState(1);
  const [categoriesPage, setCategoriesPage] = useState(1);
  const [itemsPage, setItemsPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);

  // Modals state
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [isEditItemOpen, setIsEditItemOpen] = useState(false);
  const [isStockInOpen, setIsStockInOpen] = useState(false);
  const [isStockOutOpen, setIsStockOutOpen] = useState(false);
  const [isAdjustStockOpen, setIsAdjustStockOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isRenameFolderOpen, setIsRenameFolderOpen] = useState(false);
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [isDeleteFolderOpen, setIsDeleteFolderOpen] = useState(false);
  const [isRestoreFolderOpen, setIsRestoreFolderOpen] = useState(false);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);

  // Selected Target for Modals
  const [selectedItem, setSelectedItem] = useState<InventoryItemData | null>(null);
  const [itemHistory, setItemHistory] = useState<any[]>([]);
  const [folderToEdit, setFolderToEdit] = useState<{
    level: 'brand' | 'model' | 'category';
    name: string;
    parentBrand?: string | null;
    parentModel?: string | null;
  } | null>(null);
  const [folderToRestore, setFolderToRestore] = useState<{
    level: 'brand' | 'model' | 'category';
    name: string;
    brand: string;
    model?: string | null;
    category?: string | null;
    count?: number;
  } | null>(null);

  // Form States
  const [folderLevel, setFolderLevel] = useState<'brand' | 'model' | 'category'>('brand');
  const [folderFormData, setFolderFormData] = useState({
    brand: '',
    model: '',
    category: ''
  });

  const [itemFormData, setItemFormData] = useState({
    name: '',
    brand: '',
    model: '',
    sku: '',
    category: 'Displays',
    subcategory: '',
    compatibility: '',
    unit: 'Piece',
    currentStock: '0',
    minStockLevel: '5',
    maxStockLevel: '',
    purchasePrice: '',
    sellingPrice: '',
    supplier: '',
    storageLocation: '',
    description: '',
    notes: '',
    imageUrl: '',
    status: 'ACTIVE'
  });

  const [stockInForm, setStockInForm] = useState({
    quantity: '1',
    purchasePrice: '',
    supplier: '',
    reference: '',
    notes: ''
  });

  const [stockOutForm, setStockOutForm] = useState({
    quantity: '1',
    reason: 'Used for Customer Repair',
    repairNumber: '',
    notes: ''
  });

  const [adjustStockForm, setAdjustStockForm] = useState({
    newStock: '0',
    reason: 'Physical Inventory Audit',
    notes: ''
  });

  // Double-click guards & idempotency keys (preserved on retry for identical payload)
  const stockActionInFlightRef = useRef(false);
  const createItemKeyRef = useRef<{ key: string; sig: string } | null>(null);
  const editItemKeyRef = useRef<{ key: string; sig: string } | null>(null);
  const stockInKeyRef = useRef<{ key: string; sig: string } | null>(null);
  const stockOutKeyRef = useRef<{ key: string; sig: string } | null>(null);
  const adjustStockKeyRef = useRef<{ key: string; sig: string } | null>(null);

  const createIdempotencyKey = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `inv-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  };

  const getOrCreateIdempotencyKey = (
    ref: React.MutableRefObject<{ key: string; sig: string } | null>,
    signature: string
  ) => {
    if (ref.current && ref.current.sig === signature) {
      return ref.current.key;
    }
    const nextKey = createIdempotencyKey();
    ref.current = { key: nextKey, sig: signature };
    return nextKey;
  };

  const [renameFolderName, setRenameFolderName] = useState('');

  const [moveTarget, setMoveTarget] = useState({
    targetBrand: '',
    targetModel: '',
    targetCategory: ''
  });

  // Fetch Inventory Data
  const fetchData = async (isBackground = false) => {
    const seq = ++fetchSeqRef.current;
    const keepExistingVisible = isBackground || itemsLoadedRef.current;
    if (keepExistingVisible) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setItemsError(null);
    setStatsError(null);
    try {
      const [itemsRes, statsRes, catRes, foldersRes, supRes, locRes] = await Promise.allSettled([
        api.get('/inventory?status=ALL'),
        api.get('/inventory/stats'),
        api.get('/inventory/categories'),
        api.get('/inventory/folders?status=ALL'),
        api.get('/inventory/suppliers'),
        api.get('/inventory/locations'),
      ]);

      if (seq !== fetchSeqRef.current) return;

      const rejected = [itemsRes, statsRes, catRes, foldersRes, supRes, locRes]
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map((r) => r.reason);

      if (!useAuthStore.getState().token || rejected.some(isSessionExpiredError)) {
        return;
      }

      if (itemsRes.status === 'fulfilled' && Array.isArray(itemsRes.value)) {
        setItems(itemsRes.value);
        setItemsLoaded(true);
        itemsLoadedRef.current = true;
      } else if (itemsRes.status === 'rejected') {
        setItemsError(toLoadErrorState(itemsRes.reason));
      }

      if (statsRes.status === 'fulfilled' && statsRes.value && typeof statsRes.value.totalProducts === 'number') {
        setStats(statsRes.value);
        setStatsLoaded(true);
      } else if (statsRes.status === 'rejected') {
        setStatsError(toLoadErrorState(statsRes.reason));
      }

      if (catRes.status === 'fulfilled' && Array.isArray(catRes.value) && catRes.value.length > 0) {
        const catNames = catRes.value.map((c: any) => c.name);
        setCategories(Array.from(new Set([...REPAIR_CATEGORIES, ...catNames])));
      }
      if (foldersRes.status === 'fulfilled' && Array.isArray(foldersRes.value)) {
        setCustomFolders(foldersRes.value);
      }
      if (supRes.status === 'fulfilled' && Array.isArray(supRes.value)) {
        setSuppliersList(supRes.value);
      }
      if (locRes.status === 'fulfilled' && Array.isArray(locRes.value)) {
        setLocationsList(locRes.value);
      }

      if (itemsRes.status === 'fulfilled' && Array.isArray(itemsRes.value)) {
        useDashboardCache.getState().setInventory({
          items: itemsRes.value,
          stats:
            statsRes.status === 'fulfilled' &&
            statsRes.value &&
            typeof statsRes.value.totalProducts === 'number'
              ? statsRes.value
              : undefined,
          categories:
            catRes.status === 'fulfilled' && Array.isArray(catRes.value)
              ? catRes.value.map((c: any) => c.name)
              : undefined,
          folders:
            foldersRes.status === 'fulfilled' && Array.isArray(foldersRes.value)
              ? foldersRes.value
              : undefined,
          suppliers:
            supRes.status === 'fulfilled' && Array.isArray(supRes.value)
              ? supRes.value
              : undefined,
          locations:
            locRes.status === 'fulfilled' && Array.isArray(locRes.value)
              ? locRes.value
              : undefined,
        }, user?.id);
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.error('[INVENTORY FETCH ERROR]', err);
      setItemsError(toLoadErrorState(err));
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      fetchSeqRef.current += 1;
      itemsLoadedRef.current = false;
      setItems([]);
      setCustomFolders([]);
      setItemsLoaded(false);
      setStatsLoaded(false);
      setItemsError(null);
      setStatsError(null);
      setSelectedIds([]);
    }
    const cached = useDashboardCache.getState().inventory;
    const isCachedValid = cached.userId === user?.id && cached.items && cached.items.length > 0;
    if (isCachedValid) {
      setItems(cached.items);
      setItemsLoaded(true);
      itemsLoadedRef.current = true;
      if (cached.stats) {
        setStats(cached.stats);
        setStatsLoaded(true);
      }
      if (cached.categories && cached.categories.length > 0) {
        setCategories(Array.from(new Set([...REPAIR_CATEGORIES, ...cached.categories])));
      }
      if (cached.folders && cached.folders.length > 0) setCustomFolders(cached.folders);
      if (cached.suppliers && cached.suppliers.length > 0) setSuppliersList(cached.suppliers);
      if (cached.locations && cached.locations.length > 0) setLocationsList(cached.locations);
      setLoading(false);
      // Revalidate in background if stale
      if (useDashboardCache.getState().isStale('inventory', user?.id, 120 * 1000)) {
        fetchData(true);
      }
    } else {
      fetchData(false);
    }
  }, [token, user?.id]);

  // Real-Time Database Synchronization across dashboards
  useRealtimeSync(['inventory'], () => {
    fetchData(true);
  });

  // ==========================================
  // HIERARCHY COMPUTATION
  // ==========================================

  // All active items (or archived if filter is selected, filtered by device type)
  const activeItems = useMemo(() => {
    let list = items;
    if (stockFilter === 'ARCHIVED') {
      list = list.filter(i => i.status === 'ARCHIVED');
    } else {
      list = list.filter(i => i.status !== 'ARCHIVED');
    }
    if (deviceFilter !== 'ALL') {
      list = list.filter(i => getDeviceType(i) === deviceFilter);
    }
    return list;
  }, [items, stockFilter, deviceFilter]);

  // 1. Unique Brands (Level 0)
  const brandList = useMemo(() => {
    const safeCustomFolders = Array.isArray(customFolders) ? customFolders : [];
    const safeActiveItems = Array.isArray(activeItems) ? activeItems : [];
    const brandsMap = new Map<string, { brand: string; modelCount: Set<string>; itemCount: number; totalUnits: number; hasLowStock: boolean }>();

    // Include custom folders matching the active / archive state
    safeCustomFolders.forEach(f => {
      if (f && f.brand) {
        const isFolderArchived = (f as any).status === 'ARCHIVED';
        if (stockFilter === 'ARCHIVED' && !isFolderArchived) return;
        if (stockFilter !== 'ARCHIVED' && isFolderArchived) return;

        const b = f.brand.trim();
        if (!brandsMap.has(b)) {
          brandsMap.set(b, { brand: b, modelCount: new Set(), itemCount: 0, totalUnits: 0, hasLowStock: false });
        }
        if (f.model) brandsMap.get(b)!.modelCount.add(f.model.trim());
      }
    });

    // Aggregate from items
    safeActiveItems.forEach(item => {
      if (!item) return;
      const b = (item.brand || 'Other').trim();
      if (!brandsMap.has(b)) {
        brandsMap.set(b, { brand: b, modelCount: new Set(), itemCount: 0, totalUnits: 0, hasLowStock: false });
      }
      const data = brandsMap.get(b)!;
      if (item.model) data.modelCount.add(item.model.trim());
      data.itemCount += 1;
      data.totalUnits += (item.currentStock || 0);
      if (item.currentStock > 0 && item.currentStock <= item.minStockLevel) {
        data.hasLowStock = true;
      }
    });

    return Array.from(brandsMap.values()).map(v => ({
      brand: v.brand,
      modelCount: v.modelCount.size,
      itemCount: v.itemCount,
      totalUnits: v.totalUnits,
      hasLowStock: v.hasLowStock
    })).sort((a, b) => a.brand.localeCompare(b.brand));
  }, [activeItems, customFolders, stockFilter]);

  // 2. Unique Models for selected Brand (Level 1)
  const modelList = useMemo(() => {
    if (!navPath.brand) return [];
    const safeCustomFolders = Array.isArray(customFolders) ? customFolders : [];
    const safeActiveItems = Array.isArray(activeItems) ? activeItems : [];
    const modelsMap = new Map<string, { model: string; categoryCount: Set<string>; itemCount: number; totalUnits: number; hasLowStock: boolean }>();

    // From custom folders
    safeCustomFolders.forEach(f => {
      if (f && f.brand && f.brand.toLowerCase() === navPath.brand?.toLowerCase() && f.model) {
        const isFolderArchived = (f as any).status === 'ARCHIVED';
        if (stockFilter === 'ARCHIVED' && !isFolderArchived) return;
        if (stockFilter !== 'ARCHIVED' && isFolderArchived) return;

        const m = f.model.trim();
        if (!modelsMap.has(m)) {
          modelsMap.set(m, { model: m, categoryCount: new Set(), itemCount: 0, totalUnits: 0, hasLowStock: false });
        }
        if (f.category) modelsMap.get(m)!.categoryCount.add(f.category.trim());
      }
    });

    // From items
    safeActiveItems.forEach(item => {
      if (!item) return;
      if ((item.brand || 'Other').toLowerCase() === navPath.brand?.toLowerCase()) {
        const m = (item.model || 'Universal / All').trim();
        if (!modelsMap.has(m)) {
          modelsMap.set(m, { model: m, categoryCount: new Set(), itemCount: 0, totalUnits: 0, hasLowStock: false });
        }
        const data = modelsMap.get(m)!;
        if (item.category) data.categoryCount.add(item.category.trim());
        data.itemCount += 1;
        data.totalUnits += (item.currentStock || 0);
        if (item.currentStock > 0 && item.currentStock <= item.minStockLevel) {
          data.hasLowStock = true;
        }
      }
    });

    return Array.from(modelsMap.values()).map(v => ({
      model: v.model,
      categoryCount: v.categoryCount.size,
      itemCount: v.itemCount,
      totalUnits: v.totalUnits,
      hasLowStock: v.hasLowStock
    })).sort((a, b) => a.model.localeCompare(b.model));
  }, [activeItems, customFolders, navPath.brand, stockFilter]);

  // 3. Unique Categories for selected Brand & Model (Level 2)
  const categoryList = useMemo(() => {
    if (!navPath.brand || !navPath.model) return [];
    const safeCustomFolders = Array.isArray(customFolders) ? customFolders : [];
    const safeActiveItems = Array.isArray(activeItems) ? activeItems : [];
    const catsMap = new Map<string, { category: string; itemCount: number; totalUnits: number; hasLowStock: boolean }>();

    const targetBrand = (navPath.brand || '').trim().toLowerCase();
    const targetModel = (navPath.model || '').trim().toLowerCase();

    // From custom folders
    safeCustomFolders.forEach(f => {
      if (f && f.brand && f.brand.trim().toLowerCase() === targetBrand && f.category) {
        const isFolderArchived = (f as any).status === 'ARCHIVED';
        if (stockFilter === 'ARCHIVED' && !isFolderArchived) return;
        if (stockFilter !== 'ARCHIVED' && isFolderArchived) return;

        const fModel = (f.model || '').trim().toLowerCase();
        if (!fModel || fModel === targetModel || fModel === 'universal / all' || targetModel === 'universal / all') {
          const c = f.category.trim();
          if (!catsMap.has(c)) {
            catsMap.set(c, { category: c, itemCount: 0, totalUnits: 0, hasLowStock: false });
          }
        }
      }
    });

    // From items
    safeActiveItems.forEach(item => {
      if (!item) return;
      const itemBrand = (item.brand || 'Other').trim().toLowerCase();
      const itemModel = (item.model || 'Universal / All').trim().toLowerCase();

      if (
        itemBrand === targetBrand &&
        (itemModel === targetModel || itemModel === 'universal / all' || targetModel === 'universal / all')
      ) {
        const c = (item.category || 'Spare Parts').trim();
        if (!catsMap.has(c)) {
          catsMap.set(c, { category: c, itemCount: 0, totalUnits: 0, hasLowStock: false });
        }
        const data = catsMap.get(c)!;
        data.itemCount += 1;
        data.totalUnits += (item.currentStock || 0);
        if (item.currentStock > 0 && item.currentStock <= item.minStockLevel) {
          data.hasLowStock = true;
        }
      }
    });

    return Array.from(catsMap.values()).sort((a, b) => a.category.localeCompare(b.category));
  }, [activeItems, customFolders, navPath.brand, navPath.model, stockFilter]);

  // 4. Current Folder Items (Level 3+)
  const currentFolderItems = useMemo(() => {
    if (!navPath.brand || !navPath.model || !navPath.category) return [];
    return activeItems.filter(item => {
      const matchBrand = (item.brand || 'Other').toLowerCase() === navPath.brand?.toLowerCase();
      const matchModel = (item.model || 'Universal / All').toLowerCase() === navPath.model?.toLowerCase();
      const matchCat = (item.category || 'Spare Parts').toLowerCase() === navPath.category?.toLowerCase();
      if (!matchBrand || !matchModel || !matchCat) return false;

      // Stock filter
      if (stockFilter === 'IN_STOCK') return item.currentStock > 0;
      if (stockFilter === 'LOW_STOCK') return item.currentStock > 0 && item.currentStock <= item.minStockLevel;
      if (stockFilter === 'OUT_OF_STOCK') return item.currentStock <= 0;

      return true;
    }).sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortBy === 'stock') cmp = (a.currentStock || 0) - (b.currentStock || 0);
      else if (sortBy === 'price') cmp = (a.purchasePrice || 0) - (b.purchasePrice || 0);
      else if (sortBy === 'sku') cmp = (a.sku || '').localeCompare(b.sku || '');
      else cmp = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      return sortOrder === 'desc' ? -cmp : cmp;
    });
  }, [activeItems, navPath, stockFilter, sortBy, sortOrder]);

  // 5. Global Search Results across entire hierarchy
  const searchResults = useMemo(() => {
    if (!searchTerm.trim()) return [];
    const q = searchTerm.toLowerCase().trim();

    return activeItems.filter(item => {
      const matchName = item.name?.toLowerCase().includes(q);
      const matchBrand = item.brand?.toLowerCase().includes(q);
      const matchModel = item.model?.toLowerCase().includes(q);
      const matchSku = item.sku?.toLowerCase().includes(q);
      const matchCompat = item.compatibility?.toLowerCase().includes(q);
      const matchCat = item.category?.toLowerCase().includes(q);
      const matchSub = item.subcategory?.toLowerCase().includes(q);
      const matchLoc = item.storageLocation?.toLowerCase().includes(q);
      const matchSup = item.supplier?.toLowerCase().includes(q);
      const matchDesc = item.description?.toLowerCase().includes(q);
      return matchName || matchBrand || matchModel || matchSku || matchCompat || matchCat || matchSub || matchLoc || matchSup || matchDesc;
    }).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [activeItems, searchTerm]);

  // Paginated slices (35 items per page per container)
  const paginatedSearchResults = useMemo(
    () => paginateArray(searchResults, searchResultsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [searchResults, searchResultsPage]
  );
  const paginatedBrands = useMemo(
    () => paginateArray(brandList, brandsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [brandList, brandsPage]
  );
  const paginatedModels = useMemo(
    () => paginateArray(modelList, modelsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [modelList, modelsPage]
  );
  const paginatedCategories = useMemo(
    () => paginateArray(categoryList, categoriesPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [categoryList, categoriesPage]
  );
  const paginatedFolderItems = useMemo(
    () => paginateArray(currentFolderItems, itemsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [currentFolderItems, itemsPage]
  );
  const paginatedItemHistory = useMemo(
    () => paginateArray(itemHistory, historyPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [itemHistory, historyPage]
  );

  // Reset pagination on search, filter, sort, or hierarchy path changes
  useEffect(() => {
    setSearchResultsPage(1);
  }, [searchTerm, stockFilter, deviceFilter]);

  useEffect(() => {
    setBrandsPage(1);
    setModelsPage(1);
    setCategoriesPage(1);
    setItemsPage(1);
  }, [stockFilter, deviceFilter]);

  useEffect(() => {
    setModelsPage(1);
    setCategoriesPage(1);
    setItemsPage(1);
  }, [navPath.brand, navPath.model, navPath.category]);

  useEffect(() => {
    setItemsPage(1);
  }, [sortBy, sortOrder]);

  // Auto-clamp current pages when deletions, archives, or background refreshes shrink lists
  useEffect(() => {
    setSearchResultsPage(p => clampPage(p, searchResults.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [searchResults.length]);

  useEffect(() => {
    setBrandsPage(p => clampPage(p, brandList.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [brandList.length]);

  useEffect(() => {
    setModelsPage(p => clampPage(p, modelList.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [modelList.length]);

  useEffect(() => {
    setCategoriesPage(p => clampPage(p, categoryList.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [categoryList.length]);

  useEffect(() => {
    setItemsPage(p => clampPage(p, currentFolderItems.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [currentFolderItems.length]);

  useEffect(() => {
    setHistoryPage(p => clampPage(p, itemHistory.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [itemHistory.length]);

  // ==========================================
  // NAVIGATION HANDLERS
  // ==========================================

  const handleSelectBrand = (brand: string) => {
    setNavPath({ brand, model: null, category: null });
    setSelectedIds([]);
  };

  const handleSelectModel = (model: string) => {
    setNavPath(prev => ({ ...prev, model, category: null }));
    setSelectedIds([]);
  };

  const handleSelectCategory = (category: string) => {
    setNavPath(prev => ({ ...prev, category }));
    setSelectedIds([]);
  };

  const handleGoBack = () => {
    if (navPath.category) {
      setNavPath(prev => ({ ...prev, category: null }));
    } else if (navPath.model) {
      setNavPath(prev => ({ ...prev, model: null }));
    } else if (navPath.brand) {
      setNavPath({ brand: null, model: null, category: null });
    }
    setSelectedIds([]);
  };

  const handleJumpToItemLocation = (item: InventoryItemData) => {
    setNavPath({
      brand: item.brand || 'Other',
      model: item.model || 'Universal / All',
      category: item.category || 'Spare Parts'
    });
    setSearchTerm('');
  };

  // ==========================================
  // SELECTION HANDLERS
  // ==========================================

  const handleToggleSelectId = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllCurrent = () => {
    if (navPath.category) {
      const visibleIds = paginatedFolderItems.data.map(i => i.id);
      setSelectedIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    } else if (searchTerm.trim()) {
      const visibleIds = paginatedSearchResults.data.map(i => i.id);
      setSelectedIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  // ==========================================
  // MODAL OPENERS
  // ==========================================

  const handleOpenNewFolder = (overrideLevel?: 'brand' | 'model' | 'category') => {
    let targetLevel: 'brand' | 'model' | 'category' = 'brand';
    if (overrideLevel) {
      targetLevel = overrideLevel;
    } else if (navPath.brand && navPath.model) {
      targetLevel = 'category';
    } else if (navPath.brand) {
      targetLevel = 'model';
    } else {
      targetLevel = 'brand';
    }

    setFolderLevel(targetLevel);
    setFolderFormData({
      brand: navPath.brand || '',
      model: navPath.model || '',
      category: ''
    });
    setIsNewFolderOpen(true);
  };

  const handleOpenAddItem = () => {
    setItemFormData({
      name: '',
      brand: navPath.brand || '',
      model: navPath.model || '',
      sku: '',
      category: navPath.category || 'Displays',
      subcategory: '',
      compatibility: navPath.model ? `${navPath.brand || ''} ${navPath.model}`.trim() : '',
      unit: 'Piece',
      currentStock: '0',
      minStockLevel: '5',
      maxStockLevel: '',
      purchasePrice: '',
      sellingPrice: '',
      supplier: '',
      storageLocation: '',
      description: '',
      notes: '',
      imageUrl: '',
      status: 'ACTIVE'
    });
    createItemKeyRef.current = null;
    setIsAddItemOpen(true);
  };

  const handleOpenEditItem = (item: InventoryItemData) => {
    setSelectedItem(item);
    setItemFormData({
      name: item.name || '',
      brand: item.brand || '',
      model: item.model || '',
      sku: item.sku || '',
      category: item.category || 'Displays',
      subcategory: item.subcategory || '',
      compatibility: item.compatibility || '',
      unit: item.unit || 'Piece',
      currentStock: String(item.currentStock ?? 0),
      minStockLevel: String(item.minStockLevel ?? 5),
      maxStockLevel: item.maxStockLevel ? String(item.maxStockLevel) : '',
      purchasePrice: item.purchasePrice !== null && item.purchasePrice !== undefined ? String(item.purchasePrice) : '',
      sellingPrice: item.sellingPrice !== null && item.sellingPrice !== undefined ? String(item.sellingPrice) : '',
      supplier: item.supplier || '',
      storageLocation: item.storageLocation || '',
      description: item.description || '',
      notes: item.notes || '',
      imageUrl: item.imageUrl || '',
      status: item.status || 'ACTIVE'
    });
    editItemKeyRef.current = null;
    setIsEditItemOpen(true);
  };

  const handleOpenStockIn = (item: InventoryItemData) => {
    setSelectedItem(item);
    setStockInForm({
      quantity: '1',
      purchasePrice: item.purchasePrice ? String(item.purchasePrice) : '',
      supplier: item.supplier || '',
      reference: '',
      notes: ''
    });
    stockInKeyRef.current = null;
    setIsStockInOpen(true);
  };

  const handleOpenStockOut = (item: InventoryItemData) => {
    setSelectedItem(item);
    setStockOutForm({
      quantity: '1',
      reason: 'Used for Customer Repair',
      repairNumber: '',
      notes: ''
    });
    stockOutKeyRef.current = null;
    setIsStockOutOpen(true);
  };

  const handleOpenAdjustStock = (item: InventoryItemData) => {
    setSelectedItem(item);
    setAdjustStockForm({
      newStock: String(item.currentStock ?? 0),
      reason: 'Physical Inventory Audit',
      notes: ''
    });
    adjustStockKeyRef.current = null;
    setIsAdjustStockOpen(true);
  };

  const handleOpenDetails = (item: InventoryItemData) => {
    setSelectedItem(item);
    setIsDetailsOpen(true);
  };

  const handleOpenHistory = async (item: InventoryItemData) => {
    setSelectedItem(item);
    setHistoryPage(1);
    setIsHistoryOpen(true);
    try {
      const details = await api.get(`/inventory/${item.id}`);
      if (details && Array.isArray(details.transactions)) {
        setItemHistory(details.transactions);
      }
    } catch {
      setItemHistory(item.transactions || []);
    }
  };

  const handleOpenRenameFolder = (level: 'brand' | 'model' | 'category', name: string) => {
    setFolderToEdit({
      level,
      name,
      parentBrand: navPath.brand,
      parentModel: navPath.model
    });
    setRenameFolderName(name);
    setIsRenameFolderOpen(true);
  };

  const handleOpenDeleteFolder = (level: 'brand' | 'model' | 'category', name: string) => {
    setFolderToEdit({
      level,
      name,
      parentBrand: navPath.brand,
      parentModel: navPath.model
    });
    setIsDeleteFolderOpen(true);
  };

  const handleOpenMoveSelected = () => {
    if (selectedIds.length === 0) return;
    setMoveTarget({
      targetBrand: navPath.brand || '',
      targetModel: navPath.model || '',
      targetCategory: navPath.category || ''
    });
    setIsMoveModalOpen(true);
  };

  // ==========================================
  // FORM SUBMISSION HANDLERS
  // ==========================================

  // Save New Folder
  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const b = folderFormData.brand.trim();
    const m = folderFormData.model.trim();
    const c = folderFormData.category.trim();

    if (!b) {
      toast.error('Brand name is required');
      return;
    }

    if (folderLevel === 'model' && !m) {
      toast.error('Device Model name is required');
      return;
    }

    if (folderLevel === 'category' && !c) {
      toast.error('Part Category name is required');
      return;
    }

    const payload = {
      brand: b,
      model: m || (folderLevel === 'category' ? (navPath.model || 'Universal / All') : null),
      category: c || null
    };

    setSubmitting(true);
    try {
      await api.post('/inventory/folders', payload);
      const createdTarget = folderLevel === 'category' ? payload.category : folderLevel === 'model' ? payload.model : payload.brand;
      toast.success(`✓ ${folderLevel === 'category' ? 'Category' : folderLevel === 'model' ? 'Model' : 'Brand'} folder "${createdTarget}" created successfully.`);
      setIsNewFolderOpen(false);
      await fetchData(true);
    } catch (err: any) {
      toast.error(err.message || 'Failed to create folder');
    } finally {
      setSubmitting(false);
    }
  };

  // Save New Item
  const handleCreateItemSubmit = async (addAnother: boolean = false) => {
    if (stockActionInFlightRef.current) return;
    if (!itemFormData.name.trim()) {
      toast.error('Part / Product Name is required.');
      return;
    }
    if (!itemFormData.brand.trim()) {
      toast.error('Brand is required.');
      return;
    }

    const sig = JSON.stringify({
      name: itemFormData.name.trim(),
      brand: itemFormData.brand.trim(),
      currentStock: String(itemFormData.currentStock ?? '0').trim(),
      sku: itemFormData.sku.trim(),
    });
    const idempotencyKey = getOrCreateIdempotencyKey(createItemKeyRef, sig);

    stockActionInFlightRef.current = true;
    setSubmitting(true);
    try {
      const created = await api.post('/inventory', { ...itemFormData, idempotencyKey });
      if (created && created.id) {
        await syncEntityToRtdb('inventory', created.id, created);
      }
      createItemKeyRef.current = null;
      toast.success(`✓ Part "${created.name}" added to stock.`);
      if (addAnother) {
        setItemFormData(prev => ({
          ...prev,
          name: '',
          sku: '',
          description: '',
          notes: ''
        }));
      } else {
        setIsAddItemOpen(false);
      }
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create inventory item');
    } finally {
      stockActionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  // Save Edit Item
  const handleEditItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || stockActionInFlightRef.current) return;

    // Only send currentStock when actually edited so metadata edits cannot overwrite concurrent stock changes.
    const { currentStock, ...metadataPayload } = itemFormData;
    const stockChanged = String(currentStock ?? '').trim() !== String(selectedItem.currentStock ?? 0);
    const payload: Record<string, any> = stockChanged
      ? { ...metadataPayload, currentStock }
      : { ...metadataPayload };

    if (stockChanged) {
      const sig = JSON.stringify({ itemId: selectedItem.id, currentStock: String(currentStock ?? '').trim() });
      payload.idempotencyKey = getOrCreateIdempotencyKey(editItemKeyRef, sig);
    }

    stockActionInFlightRef.current = true;
    setSubmitting(true);
    try {
      const updated = await api.patch(`/inventory/${selectedItem.id}`, payload);
      if (updated && updated.id) {
        await syncEntityToRtdb('inventory', updated.id, updated);
      }
      editItemKeyRef.current = null;
      toast.success(`✓ Part "${updated.name}" updated.`);
      setIsEditItemOpen(false);
      setSelectedItem(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update item specifications');
    } finally {
      stockActionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  // Submit Stock In
  const handleStockInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || stockActionInFlightRef.current) return;

    const qty = parseInt(stockInForm.quantity);
    if (isNaN(qty) || qty <= 0) {
      toast.error('Please enter a valid stock intake quantity.');
      return;
    }

    const sig = JSON.stringify({ itemId: selectedItem.id, qty });
    const idempotencyKey = getOrCreateIdempotencyKey(stockInKeyRef, sig);

    stockActionInFlightRef.current = true;
    setSubmitting(true);
    try {
      const res = await api.post(`/inventory/${selectedItem.id}/stock-in`, {
        ...stockInForm,
        idempotencyKey,
      });
      if (res && res.item) {
        await syncEntityToRtdb('inventory', res.item.id, res.item);
      }
      stockInKeyRef.current = null;
      toast.success(`✓ Added +${qty} ${selectedItem.unit}s to stock.`);
      setIsStockInOpen(false);
      setSelectedItem(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to intake stock');
    } finally {
      stockActionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  // Submit Stock Out
  const handleStockOutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || stockActionInFlightRef.current) return;

    const qty = parseInt(stockOutForm.quantity);
    if (isNaN(qty) || qty <= 0) {
      toast.error('Please enter a valid deduction quantity.');
      return;
    }

    if (qty > selectedItem.currentStock) {
      toast.error(`Insufficient stock! Available stock is only ${selectedItem.currentStock} ${selectedItem.unit}(s).`);
      return;
    }

    const sig = JSON.stringify({ itemId: selectedItem.id, qty });
    const idempotencyKey = getOrCreateIdempotencyKey(stockOutKeyRef, sig);

    stockActionInFlightRef.current = true;
    setSubmitting(true);
    try {
      const res = await api.post(`/inventory/${selectedItem.id}/stock-out`, {
        ...stockOutForm,
        idempotencyKey,
      });
      if (res && res.item) {
        await syncEntityToRtdb('inventory', res.item.id, res.item);
      }
      stockOutKeyRef.current = null;
      toast.success(`✓ Deducted -${qty} ${selectedItem.unit}s from stock.`);
      setIsStockOutOpen(false);
      setSelectedItem(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to deduct stock');
    } finally {
      stockActionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  // Submit Stock Adjustment
  const handleAdjustStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || stockActionInFlightRef.current) return;

    const targetStock = parseInt(adjustStockForm.newStock);
    if (isNaN(targetStock) || targetStock < 0) {
      toast.error('Please enter a valid non-negative physical stock count.');
      return;
    }

    const sig = JSON.stringify({ itemId: selectedItem.id, newStock: targetStock });
    const idempotencyKey = getOrCreateIdempotencyKey(adjustStockKeyRef, sig);

    stockActionInFlightRef.current = true;
    setSubmitting(true);
    try {
      const res = await api.post(`/inventory/${selectedItem.id}/adjust-stock`, {
        ...adjustStockForm,
        idempotencyKey,
      });
      if (res && res.item) {
        await syncEntityToRtdb('inventory', res.item.id, res.item);
      }
      adjustStockKeyRef.current = null;
      toast.success(`✓ Physical stock adjusted to ${targetStock} ${selectedItem.unit}s.`);
      setIsAdjustStockOpen(false);
      setSelectedItem(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to adjust stock');
    } finally {
      stockActionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  // Rename Folder Submit
  const handleRenameFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderToEdit || !renameFolderName.trim()) return;

    setSubmitting(true);
    try {
      await api.post('/inventory/rename-folder', {
        level: folderToEdit.level,
        oldName: folderToEdit.name,
        newName: renameFolderName.trim(),
        parentBrand: folderToEdit.parentBrand,
        parentModel: folderToEdit.parentModel
      });

      toast.success(`✓ Renamed ${folderToEdit.level} to "${renameFolderName.trim()}".`);
      
      // Update nav path if we renamed the active folder
      if (folderToEdit.level === 'brand' && navPath.brand === folderToEdit.name) {
        setNavPath(prev => ({ ...prev, brand: renameFolderName.trim() }));
      } else if (folderToEdit.level === 'model' && navPath.model === folderToEdit.name) {
        setNavPath(prev => ({ ...prev, model: renameFolderName.trim() }));
      } else if (folderToEdit.level === 'category' && navPath.category === folderToEdit.name) {
        setNavPath(prev => ({ ...prev, category: renameFolderName.trim() }));
      }

      setIsRenameFolderOpen(false);
      setFolderToEdit(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to rename folder');
    } finally {
      setSubmitting(false);
    }
  };

  // Move Selected Items Submit
  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0 || !moveTarget.targetBrand.trim()) {
      toast.error('Target brand is required');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/inventory/move', {
        itemIds: selectedIds,
        targetBrand: moveTarget.targetBrand.trim(),
        targetModel: moveTarget.targetModel ? moveTarget.targetModel.trim() : null,
        targetCategory: moveTarget.targetCategory ? moveTarget.targetCategory.trim() : 'Spare Parts'
      });

      toast.success(`✓ Moved ${selectedIds.length} items successfully.`);
      setIsMoveModalOpen(false);
      setSelectedIds([]);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to move items');
    } finally {
      setSubmitting(false);
    }
  };

  // Delete / Archive Folder Submit
  const handleDeleteFolderSubmit = async (permanent: boolean = false) => {
    if (!folderToEdit) return;

    setSubmitting(true);
    try {
      let b = folderToEdit.level === 'brand' ? folderToEdit.name : (folderToEdit.parentBrand || navPath.brand || '');
      let m = folderToEdit.level === 'model' ? folderToEdit.name : (folderToEdit.level === 'category' ? (folderToEdit.parentModel || navPath.model || undefined) : undefined);
      let c = folderToEdit.level === 'category' ? folderToEdit.name : undefined;

      const res = await api.post('/inventory/delete-folder', {
        brand: b,
        model: m,
        category: c,
        permanent: permanent && canDelete
      });

      toast.success(`✓ ${permanent ? 'Deleted' : 'Archived'} folder and ${res.affectedCount} contained items.`);

      // Reset path back if we deleted the current path
      if (folderToEdit.level === 'brand') {
        setNavPath({ brand: null, model: null, category: null });
      } else if (folderToEdit.level === 'model') {
        setNavPath(prev => ({ ...prev, model: null, category: null }));
      } else if (folderToEdit.level === 'category') {
        setNavPath(prev => ({ ...prev, category: null }));
      }

      setIsDeleteFolderOpen(false);
      setFolderToEdit(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete folder');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Restore Folder Modal
  const handleOpenRestoreFolder = (
    level: 'brand' | 'model' | 'category',
    name: string,
    brand: string,
    model?: string | null,
    category?: string | null,
    count?: number
  ) => {
    setFolderToRestore({
      level,
      name,
      brand,
      model: model || null,
      category: category || null,
      count
    });
    setIsRestoreFolderOpen(true);
  };

  // Restore Folder Submit (Cascades to all contained parts)
  const handleRestoreFolderSubmit = async () => {
    if (!folderToRestore || !folderToRestore.brand) return;

    setSubmitting(true);
    try {
      const res = await api.post('/inventory/restore-folder', {
        brand: folderToRestore.brand,
        model: folderToRestore.model || undefined,
        category: folderToRestore.category || undefined
      });

      toast.success(`✓ Restored folder "${folderToRestore.name}" and ${res.restoredCount || 0} contained parts to Active inventory.`);
      setIsRestoreFolderOpen(false);
      setFolderToRestore(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to restore folder');
    } finally {
      setSubmitting(false);
    }
  };

  // Bulk Restore Selected Items
  const handleBulkRestoreSubmit = async () => {
    if (selectedIds.length === 0) return;

    setSubmitting(true);
    try {
      const res = await api.post('/inventory/bulk-restore', { ids: selectedIds });
      toast.success(`✓ Restored ${res.count || selectedIds.length} parts to Active inventory.`);
      setSelectedIds([]);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to restore selected items');
    } finally {
      setSubmitting(false);
    }
  };

  // Bulk Archive Selected Items
  const handleBulkArchiveSubmit = async () => {
    if (selectedIds.length === 0) return;

    setSubmitting(true);
    try {
      await api.post('/inventory/bulk-archive', { ids: selectedIds });
      toast.success(`✓ Archived ${selectedIds.length} items.`);
      setSelectedIds([]);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to archive selected items');
    } finally {
      setSubmitting(false);
    }
  };

  // Bulk Status Toggle (ACTIVE / INACTIVE)
  const handleBulkStatusToggle = async (status: 'ACTIVE' | 'INACTIVE') => {
    if (selectedIds.length === 0) return;

    setSubmitting(true);
    try {
      await api.post('/inventory/bulk-status', { ids: selectedIds, status });
      toast.success(`✓ Set status to ${status} for ${selectedIds.length} items.`);
      setSelectedIds([]);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update item status');
    } finally {
      setSubmitting(false);
    }
  };

  // Restore Single Item
  const handleRestoreItem = async (item: InventoryItemData) => {
    try {
      await api.post(`/inventory/${item.id}/restore`, {});
      toast.success(`✓ Restored "${item.name}" to active inventory.`);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to restore item');
    }
  };

  // Archive Single Item
  const handleArchiveSingleItem = async (item: InventoryItemData) => {
    if (!window.confirm(`Archive part "${item.name}"? Historical stock transaction records will be safely preserved.`)) {
      return;
    }
    try {
      await api.delete(`/inventory/${item.id}`);
      await deleteEntityFromRtdb('inventory', item.id);
      toast.success(`✓ Part "${item.name}" archived.`);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to archive item');
    }
  };

  // ==========================================
  // RENDER SECURITY CHECK
  // ==========================================

  if (!canManage && !isTechnician) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
        <ShieldAlert className="h-16 w-16 text-[var(--bad)]" />
        <h2 className="text-2xl font-black text-[var(--ink)]">Restricted Access</h2>
        <p className="text-[var(--ink-2)] max-w-md">Internal Inventory Management is restricted to authorized office personnel and technicians.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <SkeletonRegion
        label="Loading internal inventory..."
        ariaLabel="Loading internal inventory"
        className="space-y-6 pb-32 min-w-0 w-full motion-reduce:animate-none"
      >
        {/* Header Skeleton */}
        <div
          aria-hidden="true"
          className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Skeleton className="h-11 w-11 rounded-2xl shrink-0" />
            <div className="space-y-2 min-w-0">
              <Skeleton className="h-8 w-56 max-w-full rounded-xl" />
              <Skeleton className="h-4 w-72 max-w-full rounded" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Skeleton className="h-10 w-28 rounded-xl" />
            <Skeleton className="h-10 w-36 rounded-xl" />
          </div>
        </div>

        {/* 4 Stat Cards Skeleton */}
        <div
          aria-hidden="true"
          className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0"
        >
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>

        {/* Filter Bar Skeleton */}
        <FilterBarSkeleton decorativeOnly />

        {/* Content Skeleton: Matches loaded Card Grid (default) or Table view */}
        {viewMode === 'table' ? (
          <div
            aria-hidden="true"
            className="mts-surface-card bg-[var(--surface)] rounded-3xl border border-[var(--line)] p-4 sm:p-6 shadow-[var(--shadow)] min-w-0"
          >
            <TableSkeleton rows={8} columns={8} decorativeOnly />
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 min-w-0"
          >
            {Array.from({ length: 8 }).map((_, idx) => (
              <Card
                key={idx}
                className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow)] overflow-hidden flex flex-col justify-between min-w-0"
              >
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <Skeleton className="h-12 w-12 rounded-2xl shrink-0" />
                    <Skeleton className="h-5 w-20 rounded-md shrink-0" />
                  </div>
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-3/4 max-w-full" />
                    <Skeleton className="h-3 w-1/2 max-w-full" />
                  </div>
                  <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between gap-2">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-4 w-14" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </SkeletonRegion>
    );
  }

  return (
    <div className="min-w-0 w-full space-y-6 pb-32">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 min-w-0">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] flex items-center justify-center shadow-lg shadow-black/10 shrink-0">
              <Package className="h-5 w-5 shrink-0" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl md:text-3xl font-black tracking-tight text-[var(--ink)]">Internal Inventory Hub</h1>
                <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[10px] uppercase shrink-0">
                  Production
                </Badge>
              </div>
              <p className="text-[var(--ink-2)] font-medium text-xs md:text-sm">Hierarchical smartphone parts catalog, physical stock tracking &amp; repair consumption</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          <DashboardRefreshButton
            onRefresh={() => fetchData(true)}
            isRefreshing={refreshing}
            showLiveBadge={false}
            showLastUpdated={false}
            size="sm"
            label="Sync Stock"
          />

          {canManage && (
            <>
              <Button
                variant="outline"
                onClick={() => handleOpenNewFolder()}
                className="rounded-2xl h-11 border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--raised)] font-bold text-xs md:text-sm shadow-xs"
              >
                <FolderPlus className="mr-2 h-4 w-4 text-[var(--warn)] shrink-0" />
                + New Folder
              </Button>

              <Button 
                onClick={handleOpenAddItem}
                className="rounded-2xl h-11 bg-[var(--brand-fill)] text-[var(--on-brand)] hover:bg-[var(--brand-fill-hover)] font-bold text-xs md:text-sm shadow-xl shadow-black/10 flex items-center gap-2"
              >
                <Plus className="h-4 w-4 shrink-0" />
                + Add Part / Item
              </Button>
            </>
          )}
        </div>
      </div>

      {statsError && (
        <ErrorState
          inline
          title={statsLoaded ? "Couldn't refresh inventory stats" : "Couldn't load inventory stats"}
          message={statsError.message}
          onRetry={statsError.forbidden ? undefined : () => fetchData(statsLoaded || itemsLoaded)}
          isRetrying={loading || refreshing}
        />
      )}

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <Card className="rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs">
          <CardContent className="p-4 md:p-5 flex flex-col justify-between">
            <span className="text-[11px] font-black tracking-wider uppercase text-[var(--ink-3)]">Total Parts</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl md:text-3xl font-black text-[var(--ink)]">
                {!statsLoaded && statsError ? '—' : stats.totalProducts}
              </span>
              <Badge className="bg-[var(--raised)] text-[var(--ink-2)] border-none font-bold text-[10px]">Catalog</Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs">
          <CardContent className="p-4 md:p-5 flex flex-col justify-between">
            <span className="text-[11px] font-black tracking-wider uppercase text-[var(--ink-3)]">Physical Units</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl md:text-3xl font-black text-[var(--ink)]">
                {!statsLoaded && statsError ? '—' : stats.totalStockUnits}
              </span>
              <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[10px]">On Hand</Badge>
            </div>
          </CardContent>
        </Card>

        <Card 
          onClick={() => setStockFilter(stockFilter === 'LOW_STOCK' ? 'ALL' : 'LOW_STOCK')}
          className={cn(
            "rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs cursor-pointer transition-all hover:scale-[1.02]",
            stockFilter === 'LOW_STOCK' && "border-[var(--warn)]/50 ring-2 ring-[var(--warn)]/30 bg-[var(--warn-soft)]"
          )}
        >
          <CardContent className="p-4 md:p-5 flex flex-col justify-between">
            <span className="text-[11px] font-black tracking-wider uppercase text-[var(--warn)]">Low Stock Alert</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl md:text-3xl font-black text-[var(--warn)]">
                {!statsLoaded && statsError ? '—' : stats.lowStockCount}
              </span>
              <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-none font-bold text-[10px] flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" />
                Alert
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card 
          onClick={() => setStockFilter(stockFilter === 'OUT_OF_STOCK' ? 'ALL' : 'OUT_OF_STOCK')}
          className={cn(
            "rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs cursor-pointer transition-all hover:scale-[1.02]",
            stockFilter === 'OUT_OF_STOCK' && "border-[var(--bad)]/50 ring-2 ring-[var(--bad)]/30 bg-[var(--bad-soft)]"
          )}
        >
          <CardContent className="p-4 md:p-5 flex flex-col justify-between">
            <span className="text-[11px] font-black tracking-wider uppercase text-[var(--bad)]">Out of Stock</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl md:text-3xl font-black text-[var(--bad)]">
                {!statsLoaded && statsError ? '—' : stats.outOfStockCount}
              </span>
              <Badge className="bg-[var(--bad-soft)] text-[var(--bad)] border-none font-bold text-[10px] flex items-center gap-1">
                <XCircle className="h-3 w-3" />
                Empty
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="col-span-2 sm:col-span-1 rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs">
          <CardContent className="p-4 md:p-5 flex flex-col justify-between h-full">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black tracking-wider uppercase text-[var(--brand)]">Stock Valuation</span>
              {statsLoaded && stats.profitMargin !== undefined && stats.profitMargin > 0 && (
                <span className="text-[10px] font-extrabold text-[var(--ok)] bg-[var(--ok-soft)] px-1.5 py-0.5 rounded-full border border-[var(--ok)]/30">
                  +{stats.profitMargin}% margin
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-col">
              <span className="text-xl md:text-2xl font-black text-[var(--ink)] truncate">
                {!statsLoaded && statsError ? '—' : stats.totalValuation > 0 ? formatNPR(stats.totalValuation) : 'N/A'}
              </span>
              <div className="flex items-center justify-between text-[10px] text-[var(--ink-2)] font-medium mt-1">
                <span>Cost Basis</span>
                {statsLoaded && stats.totalSellingValuation && stats.totalSellingValuation > 0 && (
                  <span className="text-[var(--brand)] font-bold">
                    Retail: {formatNPR(stats.totalSellingValuation)}
                  </span>
                )}
              </div>
              {statsLoaded && stats.archivedProductsCount !== undefined && stats.archivedProductsCount > 0 && (
                <div className="mt-1 pt-1 border-t border-[var(--line)] flex items-center justify-between text-[10px] text-[var(--ink-3)]">
                  <span>Archived ({stats.archivedProductsCount})</span>
                  <span>{formatNPR(stats.archivedValuation || 0)}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Switcher Tabs: Parts Inventory vs Technical Documentation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 bg-[var(--raised)] rounded-2xl border border-[var(--line)] w-fit">
          <button
            type="button"
            onClick={() => setFolderTab('PARTS')}
            className={cn(
              "px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2",
              folderTab === 'PARTS'
                ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                : "text-[var(--ink-2)] hover:text-[var(--ink)]"
            )}
          >
            <Boxes className="h-4 w-4 text-[var(--ink-2)]" />
            <span>Spare Parts & Stock</span>
            <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--raised)] text-[var(--ink-2)]">
              {!statsLoaded && statsError ? '—' : stats.totalProducts}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFolderTab('FILES')}
            className={cn(
              "px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2",
              folderTab === 'FILES'
                ? "bg-[var(--surface)] text-[var(--brand)] shadow-xs"
                : "text-[var(--ink-2)] hover:text-[var(--ink)]"
            )}
          >
            <FileText className="h-4 w-4 text-[var(--brand)]" />
            <span>Technical Files & Schematics</span>
          </button>
        </div>

        <div className="text-xs text-[var(--ink-2)] font-medium flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" />
          <span>Folder Context: <strong className="text-[var(--ink)] font-bold">{navPath.category ? `${navPath.brand} > ${navPath.model} > ${navPath.category}` : navPath.model ? `${navPath.brand} > ${navPath.model}` : navPath.brand || 'All Brands & Devices'}</strong></span>
        </div>
      </div>

      {/* Breadcrumb Navigation & Action Bar */}
      <Card className="rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs overflow-hidden">
        <CardContent className="p-3.5 md:p-5 space-y-4">
          <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center">
            {/* Breadcrumb Trail */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1 text-xs md:text-sm">
              <button
                onClick={() => { setNavPath({ brand: null, model: null, category: null }); setSearchTerm(''); }}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-extrabold transition-all shrink-0 cursor-pointer",
                  !navPath.brand && !searchTerm.trim()
                    ? "bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-xs" 
                    : "text-[var(--ink-2)] hover:bg-[var(--raised)]"
                )}
              >
                <Boxes className="h-4 w-4" />
                <span>All Brands</span>
              </button>

              {navPath.brand && (
                <>
                  <ChevronRight className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                  <button
                    onClick={() => setNavPath(prev => ({ ...prev, model: null, category: null }))}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-extrabold transition-all shrink-0",
                      navPath.brand && !navPath.model
                        ? "bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-xs" 
                        : "text-[var(--ink-2)] hover:bg-[var(--raised)]"
                    )}
                  >
                    <Folder className="h-3.5 w-3.5 text-[var(--warn)]" />
                    <span>{navPath.brand}</span>
                  </button>
                </>
              )}

              {navPath.model && (
                <>
                  <ChevronRight className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                  <button
                    onClick={() => setNavPath(prev => ({ ...prev, category: null }))}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-extrabold transition-all shrink-0",
                      navPath.model && !navPath.category
                        ? "bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-xs" 
                        : "text-[var(--ink-2)] hover:bg-[var(--raised)]"
                    )}
                  >
                    <Smartphone className="h-3.5 w-3.5 text-[var(--brand)]" />
                    <span>{navPath.model}</span>
                  </button>
                </>
              )}

              {navPath.category && (
                <>
                  <ChevronRight className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-black bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-xs shrink-0">
                    <Layers className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{navPath.category}</span>
                  </span>
                </>
              )}

              {(navPath.brand || navPath.model || navPath.category) && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={handleGoBack}
                  className="rounded-xl ml-2 text-[var(--ink-2)] hover:bg-[var(--raised)] font-bold shrink-0"
                >
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                  Up Level
                </Button>
              )}
            </div>

            {/* View Mode & Sorters */}
            {folderTab === 'PARTS' && (
              <div className="flex items-center gap-2 justify-end">
                {navPath.category && (
                  <>
                    <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
                      <SelectTrigger className="h-10 rounded-2xl border-[var(--line)] w-32 text-xs font-bold bg-[var(--raised)]">
                        <SelectValue placeholder="Sort By" />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl">
                        <SelectItem value="updatedAt">Recently Updated</SelectItem>
                        <SelectItem value="name">Part Name</SelectItem>
                        <SelectItem value="stock">Stock Level</SelectItem>
                        <SelectItem value="price">Purchase Cost</SelectItem>
                        <SelectItem value="sku">SKU Code</SelectItem>
                      </SelectContent>
                    </Select>

                    <Tooltip content={sortOrder === 'asc' ? 'Ascending' : 'Descending'} side="top">
                      <Button
                        size="icon-sm"
                        variant="outline"
                        onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                        aria-label={sortOrder === 'asc' ? 'Sort ascending' : 'Sort descending'}
                        className="rounded-2xl h-10 w-10 border-[var(--line)] bg-[var(--raised)]"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5 text-[var(--ink-2)]" />
                      </Button>
                    </Tooltip>
                  </>
                )}

                {/* View Toggle */}
                <div className="flex items-center bg-[var(--raised)] p-1 rounded-2xl border border-[var(--line)]">
                  <Tooltip content="Grid View" side="top">
                    <button
                      onClick={() => setViewMode('grid')}
                      aria-label="Grid View"
                      className={cn(
                        "p-2 rounded-xl transition-all cursor-pointer",
                        viewMode === 'grid' ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs font-bold" : "text-[var(--ink-3)] hover:text-[var(--ink-2)]"
                      )}
                    >
                      <Grid className="h-4 w-4" />
                    </button>
                  </Tooltip>
                  <Tooltip content="Table View" side="top">
                    <button
                      onClick={() => setViewMode('table')}
                      aria-label="Table View"
                      className={cn(
                        "p-2 rounded-xl transition-all cursor-pointer",
                        viewMode === 'table' ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs font-bold" : "text-[var(--ink-3)] hover:text-[var(--ink-2)]"
                      )}
                    >
                      <List className="h-4 w-4" />
                    </button>
                  </Tooltip>
                </div>
              </div>
            )}
          </div>

          {/* Universal Search Bar & Quick Stock Status Filters */}
          {folderTab === 'PARTS' && (
            <div className="space-y-3">
              <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center min-w-0">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)] shrink-0" />
                  <Input
                    placeholder="Universal Search across part name, brand, model, SKU, compatibility, supplier, location..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 h-11 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-sm focus:bg-[var(--surface)]"
                  />
                  {searchTerm && (
                    <button 
                      onClick={() => setSearchTerm('')} 
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)] text-xs font-bold"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Stock Status Filter Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {[
                    { id: 'ALL', label: 'All Items' },
                    { id: 'IN_STOCK', label: 'In Stock' },
                    { id: 'LOW_STOCK', label: 'Low Stock Alerts' },
                    { id: 'OUT_OF_STOCK', label: 'Out of Stock' },
                    { id: 'ARCHIVED', label: `Archived (${!statsLoaded && statsError ? '—' : (stats.archivedProductsCount || 0)})` }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setStockFilter(tab.id as any)}
                      className={cn(
                        "px-3 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap border shrink-0",
                        stockFilter === tab.id 
                          ? "bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--brand-fill)] shadow-xs" 
                          : "bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)]"
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Device Type Quick Filter Bar */}
              <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-[var(--ink-3)] mr-1 flex items-center gap-1">
                  <Filter className="h-3 w-3 shrink-0" />
                  Device:
                </span>
                {[
                  { id: 'ALL', label: 'All Hardware', icon: Boxes, count: !statsLoaded && statsError ? undefined : stats.totalProducts },
                  { id: 'Smartphone', label: 'Smartphones', icon: Smartphone, count: !statsLoaded && statsError ? undefined : (stats.deviceCounts?.Smartphone || 0) },
                  { id: 'Tablet', label: 'Tablets', icon: Tablet, count: !statsLoaded && statsError ? undefined : (stats.deviceCounts?.Tablet || 0) },
                  { id: 'iPad', label: 'iPads', icon: Tablet, count: !statsLoaded && statsError ? undefined : (stats.deviceCounts?.iPad || 0) },
                  { id: 'Laptop', label: 'Laptops', icon: Laptop, count: !statsLoaded && statsError ? undefined : (stats.deviceCounts?.Laptop || 0) },
                  { id: 'TV', label: 'TVs & Displays', icon: Tv, count: !statsLoaded && statsError ? undefined : (stats.deviceCounts?.TV || 0) },
                  { id: 'Other', label: 'Other / Misc', icon: Package, count: !statsLoaded && statsError ? undefined : (stats.deviceCounts?.Other || 0) }
                ].map(dev => {
                  const Icon = dev.icon;
                  const isSelected = deviceFilter === dev.id;
                  return (
                    <button
                      key={dev.id}
                      onClick={() => setDeviceFilter(dev.id as any)}
                      className={cn(
                        "px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border",
                        isSelected
                          ? "bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--line-strong)] shadow-xs"
                          : "bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)] hover:border-[var(--line-strong)]"
                      )}
                    >
                      <Icon className={cn("h-3.5 w-3.5 shrink-0", isSelected ? "text-white" : "text-[var(--ink-3)]")} />
                      <span>{dev.label}</span>
                      {dev.count !== undefined && (
                        <span className={cn(
                          "ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold",
                          isSelected ? "bg-white/20 text-white" : "bg-[var(--raised)] text-[var(--ink-2)]"
                        )}>
                          {dev.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ========================================================= */}
      {/* TECHNICAL DOCUMENTATION & FILES VIEW */}
      {/* ========================================================= */}
      {folderTab === 'FILES' ? (
        <Card className="rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs p-5 md:p-6">
          <div className="mb-4 pb-3 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-[var(--ink)] flex items-center gap-2">
                <FileText className="h-5 w-5 text-[var(--brand)]" />
                Technical Documentation & Schematics
              </h3>
              <p className="text-xs text-[var(--ink-2)] mt-0.5">
                Service manuals, pinouts, boardviews, and component datasheets for{' '}
                <span className="font-bold text-[var(--ink)]">
                  {navPath.category ? `${navPath.brand} > ${navPath.model} > ${navPath.category}` :
                   navPath.model ? `${navPath.brand} > ${navPath.model}` :
                   navPath.brand ? navPath.brand : 'All Brands & Hardware'}
                </span>
              </p>
            </div>
            {navPath.brand && (
              <Badge className="bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30 font-bold text-xs px-2.5 py-1 w-fit">
                Filtered by {navPath.brand} {navPath.model ? `› ${navPath.model}` : ''}
              </Badge>
            )}
          </div>
          <InventoryFilesManager
            brand={navPath.brand}
            model={navPath.model}
            category={navPath.category}
            canManage={canManage}
            canDelete={canDelete}
            categoriesList={categories}
          />
        </Card>
      ) : (
        <>
          {itemsError && itemsLoaded && (
            <ErrorState
              inline
              title="Couldn't refresh inventory"
              message={itemsError.message}
              onRetry={itemsError.forbidden ? undefined : () => fetchData(true)}
              isRetrying={refreshing}
            />
          )}

      {/* ========================================================= */}
      {/* 1. SEARCH RESULTS VIEW (If Search active) */}
      {/* ========================================================= */}
      {searchTerm.trim() ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-wider text-[var(--ink-2)]">
              Search Results ({!itemsLoaded && itemsError ? '—' : searchResults.length} matches found)
            </h3>
            {searchResults.length > 0 && (
              <div className="flex items-center gap-2">
                <Button size="xs" variant="outline" onClick={handleSelectAllCurrent} className="rounded-xl text-xs font-bold border-[var(--line)]">
                  <CheckSquare className="h-3.5 w-3.5 mr-1" /> Select All
                </Button>
                {selectedIds.length > 0 && (
                  <Button size="xs" variant="ghost" onClick={handleClearSelection} className="rounded-xl text-xs text-[var(--bad)] font-bold">
                    Clear Selection
                  </Button>
                )}
              </div>
            )}
          </div>

          {itemsError && !itemsLoaded && items.length === 0 ? (
            <ErrorState
              compact
              title="Couldn't load inventory"
              message={itemsError.message}
              onRetry={itemsError.forbidden ? undefined : () => fetchData(false)}
            />
          ) : searchResults.length === 0 ? (
            <Card className="rounded-3xl border-dashed border-2 border-[var(--line)] bg-[var(--surface)] p-12 text-center">
              <div className="max-w-md mx-auto space-y-3">
                <Package className="h-12 w-12 text-[var(--ink-3)] mx-auto" />
                <h3 className="text-lg font-bold text-[var(--ink)]">No Inventory Parts Found</h3>
                <p className="text-[var(--ink-2)] text-xs">No parts match "{searchTerm}". Try a different keyword or catalog a new part.</p>
                <Button onClick={handleOpenAddItem} className="rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-xs mt-2">
                  <Plus className="mr-2 h-4 w-4" /> Add Part
                </Button>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {paginatedSearchResults.data.map(item => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    isSelected={selectedIds.includes(item.id)}
                    onToggleSelect={() => handleToggleSelectId(item.id)}
                    onOpenStockIn={() => handleOpenStockIn(item)}
                    onOpenStockOut={() => handleOpenStockOut(item)}
                    onOpenAdjust={() => handleOpenAdjustStock(item)}
                    onOpenEdit={() => handleOpenEditItem(item)}
                    onOpenHistory={() => handleOpenHistory(item)}
                    onOpenDetails={() => handleOpenDetails(item)}
                    onArchive={() => handleArchiveSingleItem(item)}
                    onRestore={() => handleRestoreItem(item)}
                    onJumpLocation={() => handleJumpToItemLocation(item)}
                    canManage={canManage}
                    canDelete={canDelete}
                  />
                ))}
              </div>
              <Pagination
                currentPage={paginatedSearchResults.meta.page}
                totalItems={searchResults.length}
                pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                onPageChange={setSearchResultsPage}
                itemLabel="part"
                itemsLabel="parts"
                hideNavigationOnSinglePage
              />
            </div>
          )}
        </div>
      ) : (
        /* ========================================================= */
        /* 2. HIERARCHICAL FOLDERS & ITEMS VIEW */
        /* ========================================================= */
        <div className="space-y-6">
          {/* LEVEL 0: BRAND FOLDERS (At Root) */}
          {!navPath.brand && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-[var(--ink)]">Smartphone Brands ({!itemsLoaded && itemsError ? '—' : brandList.length})</h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium">Select a brand folder to explore supported device models and spare parts</p>
                </div>
              </div>

              {itemsError && !itemsLoaded && items.length === 0 ? (
                <ErrorState
                  compact
                  title="Couldn't load inventory"
                  message={itemsError.message}
                  onRetry={itemsError.forbidden ? undefined : () => fetchData(false)}
                />
              ) : brandList.length === 0 ? (
                <Card className="rounded-3xl border-dashed border-2 border-[var(--line)] bg-[var(--surface)] p-12 text-center">
                  <Folder className="h-12 w-12 text-[var(--ink-3)] mx-auto mb-3" />
                  <h3 className="text-lg font-bold text-[var(--ink)]">No Brand Folders Available</h3>
                  <p className="text-[var(--ink-2)] text-xs mt-1">Create your first brand folder to organize parts.</p>
                  <Button onClick={() => handleOpenNewFolder('brand')} className="rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-xs mt-4">
                    <FolderPlus className="mr-2 h-4 w-4" /> Create Brand Folder
                  </Button>
                </Card>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {paginatedBrands.data.map(b => (
                      <Card
                        key={b.brand}
                        onClick={() => handleSelectBrand(b.brand)}
                        className="rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs hover:shadow-md hover:border-[var(--line-strong)] transition-all cursor-pointer group flex flex-col justify-between overflow-hidden"
                      >
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="h-12 w-12 rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn)]/30 flex items-center justify-center text-[var(--warn)] group-hover:scale-110 transition-transform">
                              <Folder className="h-6 w-6 fill-amber-400 text-[var(--warn)]" />
                            </div>
                            {b.hasLowStock && (
                              <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-none font-bold text-[10px] flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3" /> Low Stock
                              </Badge>
                            )}
                          </div>

                          <div className="mt-4">
                            <h4 className="font-extrabold text-[var(--ink)] text-base group-hover:text-[var(--ink)] transition-colors">{b.brand}</h4>
                            <div className="flex items-center gap-2 mt-1 text-xs text-[var(--ink-2)]">
                              <span>{b.modelCount} Model{b.modelCount === 1 ? '' : 's'}</span>
                              <span>•</span>
                              <span>{b.itemCount} Part{b.itemCount === 1 ? '' : 's'}</span>
                            </div>
                          </div>

                          <div className="mt-4 pt-3 border-t border-[var(--line)] flex items-center justify-between text-xs">
                            <span className="text-[var(--ink-3)] font-semibold">Physical Units</span>
                            <span className="font-black text-[var(--ink)]">{b.totalUnits} pcs</span>
                          </div>
                        </CardContent>

                        {canManage && (
                          <div className="px-5 py-2.5 bg-[var(--raised)] border-t border-[var(--line)] flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                            {stockFilter === 'ARCHIVED' ? (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => handleOpenRestoreFolder('brand', b.brand, b.brand, null, null, b.itemCount)}
                                className="rounded-xl border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)] hover:bg-[var(--ok-soft)] font-bold text-xs flex items-center gap-1.5"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Restore Folder
                              </Button>
                            ) : (
                              <>
                                <Tooltip content="Rename Brand" side="top">
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    onClick={() => handleOpenRenameFolder('brand', b.brand)}
                                    aria-label="Rename Brand"
                                    className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--line)]"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                </Tooltip>
                                {canDelete && (
                                  <Tooltip content="Delete Brand Folder" side="top">
                                    <Button
                                      size="icon-xs"
                                      variant="ghost"
                                      onClick={() => handleOpenDeleteFolder('brand', b.brand)}
                                      aria-label="Delete Brand Folder"
                                      className="rounded-xl text-rose-400 hover:text-[var(--bad)] hover:bg-[var(--bad-soft)]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </Tooltip>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </Card>
                    ))}
                  </div>
                  <Pagination
                    currentPage={paginatedBrands.meta.page}
                    totalItems={brandList.length}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={setBrandsPage}
                    itemLabel="brand"
                    itemsLabel="brands"
                    hideNavigationOnSinglePage
                  />
                </div>
              )}
            </div>
          )}

          {/* LEVEL 1: MODEL FOLDERS (Inside Selected Brand) */}
          {navPath.brand && !navPath.model && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-[var(--ink)]">{navPath.brand} Models ({!itemsLoaded && itemsError ? '—' : modelList.length})</h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium">Select a device model to manage parts & stock</p>
                </div>
                {canManage && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenNewFolder('model')}
                    className="rounded-2xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] font-bold text-xs shadow-xs"
                  >
                    <FolderPlus className="mr-1.5 h-3.5 w-3.5 text-[var(--warn)]" />
                    + New Model
                  </Button>
                )}
              </div>

              {itemsError && !itemsLoaded && items.length === 0 ? (
                <ErrorState
                  compact
                  title="Couldn't load inventory"
                  message={itemsError.message}
                  onRetry={itemsError.forbidden ? undefined : () => fetchData(false)}
                />
              ) : modelList.length === 0 ? (
                <Card className="rounded-3xl border-dashed border-2 border-[var(--line)] bg-[var(--surface)] p-12 text-center">
                  <Smartphone className="h-12 w-12 text-[var(--ink-3)] mx-auto mb-3" />
                  <h3 className="text-lg font-bold text-[var(--ink)]">No Models for {navPath.brand}</h3>
                  <p className="text-[var(--ink-2)] text-xs mt-1">Create a model folder (e.g. Galaxy S23 Ultra, iPhone 14 Pro) to add components.</p>
                  <Button onClick={() => handleOpenNewFolder('model')} className="rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-xs mt-4">
                    <FolderPlus className="mr-2 h-4 w-4" /> Create Model Folder
                  </Button>
                </Card>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {paginatedModels.data.map(m => (
                      <Card
                        key={m.model}
                        onClick={() => handleSelectModel(m.model)}
                        className="rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs hover:shadow-md hover:border-[var(--line-strong)] transition-all cursor-pointer group flex flex-col justify-between overflow-hidden"
                      >
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="h-12 w-12 rounded-2xl bg-[var(--brand-soft)] border border-[var(--brand)]/30 flex items-center justify-center text-[var(--brand)] group-hover:scale-110 transition-transform">
                              <Smartphone className="h-6 w-6" />
                            </div>
                            {m.hasLowStock && (
                              <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-none font-bold text-[10px] flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3" /> Low Stock
                              </Badge>
                            )}
                          </div>

                          <div className="mt-4">
                            <h4 className="font-extrabold text-[var(--ink)] text-base group-hover:text-[var(--ink)] transition-colors">{m.model}</h4>
                            <div className="flex items-center gap-2 mt-1 text-xs text-[var(--ink-2)]">
                              <span>{m.categoryCount} Categories</span>
                              <span>•</span>
                              <span>{m.itemCount} Parts</span>
                            </div>
                          </div>

                          <div className="mt-4 pt-3 border-t border-[var(--line)] flex items-center justify-between text-xs">
                            <span className="text-[var(--ink-3)] font-semibold">Available Units</span>
                            <span className="font-black text-[var(--ink)]">{m.totalUnits} pcs</span>
                          </div>
                        </CardContent>

                        {canManage && (
                          <div className="px-5 py-2.5 bg-[var(--raised)] border-t border-[var(--line)] flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                            {stockFilter === 'ARCHIVED' ? (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => handleOpenRestoreFolder('model', m.model, navPath.brand || '', m.model, null, m.itemCount)}
                                className="rounded-xl border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)] hover:bg-[var(--ok-soft)] font-bold text-xs flex items-center gap-1.5"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Restore Folder
                              </Button>
                            ) : (
                              <>
                                <Tooltip content="Rename Model" side="top">
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    onClick={() => handleOpenRenameFolder('model', m.model)}
                                    aria-label="Rename Model"
                                    className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--line)]"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                </Tooltip>
                                {canDelete && (
                                  <Tooltip content="Delete Model Folder" side="top">
                                    <Button
                                      size="icon-xs"
                                      variant="ghost"
                                      onClick={() => handleOpenDeleteFolder('model', m.model)}
                                      aria-label="Delete Model Folder"
                                      className="rounded-xl text-rose-400 hover:text-[var(--bad)] hover:bg-[var(--bad-soft)]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </Tooltip>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </Card>
                    ))}
                  </div>
                  <Pagination
                    currentPage={paginatedModels.meta.page}
                    totalItems={modelList.length}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={setModelsPage}
                    itemLabel="model"
                    itemsLabel="models"
                    hideNavigationOnSinglePage
                  />
                </div>
              )}
            </div>
          )}

          {/* LEVEL 2: CATEGORY FOLDERS (Inside Selected Model) */}
          {navPath.brand && navPath.model && !navPath.category && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-[var(--ink)]">{navPath.brand} {navPath.model} Categories ({!itemsLoaded && itemsError ? '—' : categoryList.length})</h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium">Select a part category to view parts and perform stock operations</p>
                </div>
                {canManage && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenNewFolder('category')}
                    className="rounded-2xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] font-bold text-xs shadow-xs"
                  >
                    <FolderPlus className="mr-1.5 h-3.5 w-3.5 text-[var(--warn)]" />
                    + New Category
                  </Button>
                )}
              </div>

              {itemsError && !itemsLoaded && items.length === 0 ? (
                <ErrorState
                  compact
                  title="Couldn't load inventory"
                  message={itemsError.message}
                  onRetry={itemsError.forbidden ? undefined : () => fetchData(false)}
                />
              ) : categoryList.length === 0 ? (
                <Card className="rounded-3xl border-dashed border-2 border-[var(--line)] bg-[var(--surface)] p-12 text-center">
                  <Layers className="h-12 w-12 text-[var(--ink-3)] mx-auto mb-3" />
                  <h3 className="text-lg font-bold text-[var(--ink)]">No Categories Found for {navPath.model}</h3>
                  <p className="text-[var(--ink-2)] text-xs mt-1">Create a category folder or add a new part.</p>
                  <div className="flex justify-center gap-3 mt-4">
                    <Button onClick={() => handleOpenNewFolder('category')} variant="outline" className="rounded-2xl font-bold text-xs">
                      <FolderPlus className="mr-2 h-4 w-4 text-[var(--warn)]" /> Create Category
                    </Button>
                    <Button onClick={handleOpenAddItem} className="rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-xs">
                      <Plus className="mr-2 h-4 w-4" /> Add Part
                    </Button>
                  </div>
                </Card>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {paginatedCategories.data.map(c => (
                      <Card
                        key={c.category}
                        onClick={() => handleSelectCategory(c.category)}
                        className="rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs hover:shadow-md hover:border-[var(--line-strong)] transition-all cursor-pointer group flex flex-col justify-between overflow-hidden"
                      >
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="h-12 w-12 rounded-2xl bg-[var(--ok-soft)] border border-[var(--ok)]/30 flex items-center justify-center text-[var(--ok)] group-hover:scale-110 transition-transform">
                              <Layers className="h-6 w-6" />
                            </div>
                            {c.hasLowStock && (
                              <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-none font-bold text-[10px] flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3" /> Low Stock
                              </Badge>
                            )}
                          </div>

                          <div className="mt-4">
                            <h4 className="font-extrabold text-[var(--ink)] text-base group-hover:text-[var(--ink)] transition-colors">{c.category}</h4>
                            <div className="flex items-center gap-2 mt-1 text-xs text-[var(--ink-2)]">
                              <span>{c.itemCount} Item{c.itemCount === 1 ? '' : 's'}</span>
                            </div>
                          </div>

                          <div className="mt-4 pt-3 border-t border-[var(--line)] flex items-center justify-between text-xs">
                            <span className="text-[var(--ink-3)] font-semibold">Current Stock</span>
                            <span className="font-black text-[var(--ink)]">{c.totalUnits} pcs</span>
                          </div>
                        </CardContent>

                        {canManage && (
                          <div className="px-5 py-2.5 bg-[var(--raised)] border-t border-[var(--line)] flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                            {stockFilter === 'ARCHIVED' ? (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => handleOpenRestoreFolder('category', c.category, navPath.brand || '', navPath.model, c.category, c.itemCount)}
                                className="rounded-xl border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)] hover:bg-[var(--ok-soft)] font-bold text-xs flex items-center gap-1.5"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Restore Folder
                              </Button>
                            ) : (
                              <>
                                <Tooltip content="Rename Category" side="top">
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    onClick={() => handleOpenRenameFolder('category', c.category)}
                                    aria-label="Rename Category"
                                    className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--line)]"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                </Tooltip>
                                {canDelete && (
                                  <Tooltip content="Delete Category Folder" side="top">
                                    <Button
                                      size="icon-xs"
                                      variant="ghost"
                                      onClick={() => handleOpenDeleteFolder('category', c.category)}
                                      aria-label="Delete Category Folder"
                                      className="rounded-xl text-rose-400 hover:text-[var(--bad)] hover:bg-[var(--bad-soft)]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </Tooltip>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </Card>
                    ))}
                  </div>
                  <Pagination
                    currentPage={paginatedCategories.meta.page}
                    totalItems={categoryList.length}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={setCategoriesPage}
                    itemLabel="category"
                    itemsLabel="categories"
                    hideNavigationOnSinglePage
                  />
                </div>
              )}
            </div>
          )}

          {/* LEVEL 3+: INDIVIDUAL INVENTORY ITEMS (Inside Selected Category) */}
          {navPath.brand && navPath.model && navPath.category && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <h3 className="text-base font-black text-[var(--ink)]">
                    {navPath.brand} {navPath.model} &bull; {navPath.category} ({!itemsLoaded && itemsError ? '—' : currentFolderItems.length})
                  </h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium">Physical spare parts and restoration stock</p>
                </div>

                <div className="flex items-center gap-2">
                  <Button size="xs" variant="outline" onClick={handleSelectAllCurrent} className="rounded-xl text-xs font-bold">
                    <CheckSquare className="h-3.5 w-3.5 mr-1" /> Select All
                  </Button>
                  {selectedIds.length > 0 && (
                    <Button size="xs" variant="ghost" onClick={handleClearSelection} className="rounded-xl text-xs text-[var(--bad)] font-bold">
                      Clear Selection
                    </Button>
                  )}
                </div>
              </div>

              {itemsError && !itemsLoaded && items.length === 0 ? (
                <ErrorState
                  compact
                  title="Couldn't load inventory"
                  message={itemsError.message}
                  onRetry={itemsError.forbidden ? undefined : () => fetchData(false)}
                />
              ) : currentFolderItems.length === 0 ? (
                <Card className="rounded-3xl border-dashed border-2 border-[var(--line)] bg-[var(--surface)] p-12 text-center">
                  <Package className="h-12 w-12 text-[var(--ink-3)] mx-auto mb-3" />
                  <h3 className="text-lg font-bold text-[var(--ink)]">No Parts in {navPath.category}</h3>
                  <p className="text-[var(--ink-2)] text-xs mt-1">Catalog a new spare part for {navPath.brand} {navPath.model}.</p>
                  <Button onClick={handleOpenAddItem} className="rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-xs mt-4">
                    <Plus className="mr-2 h-4 w-4" /> Add First Part
                  </Button>
                </Card>
              ) : viewMode === 'table' ? (
                /* Table View */
                <Card className="rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs overflow-hidden min-w-0">
                  <div className="mts-table-scroll">
                    <Table className={isCollapsed ? "min-w-[760px] lg:min-w-0" : "min-w-[820px] xl:min-w-0"}>
                      <TableHeader className="bg-[var(--raised)]">
                        <TableRow className="border-[var(--line)]">
                          <TableHead className="w-12 text-center py-4"></TableHead>
                          <TableHead className="font-extrabold text-[var(--ink-2)] text-xs py-4">Part / Product Name</TableHead>
                          <TableHead className="font-extrabold text-[var(--ink-2)] text-xs py-4">SKU &amp; Specs</TableHead>
                          <TableHead className="font-extrabold text-[var(--ink-2)] text-xs py-4 text-center">Current Stock</TableHead>
                          <TableHead className="font-extrabold text-[var(--ink-2)] text-xs py-4 text-right">Purchase Cost</TableHead>
                          <TableHead className="font-extrabold text-[var(--ink-2)] text-xs py-4 text-right">Selling Price</TableHead>
                          <TableHead className="font-extrabold text-[var(--ink-2)] text-xs py-4 text-center">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedFolderItems.data.map(item => {
                          const isLow = item.currentStock > 0 && item.currentStock <= item.minStockLevel;
                          const isOut = item.currentStock <= 0;
                          const isSelected = selectedIds.includes(item.id);

                          return (
                            <TableRow key={item.id} className={cn("border-[var(--line)] transition-colors", isSelected ? "bg-[var(--brand-soft)]" : "hover:bg-[var(--raised)]")}>
                              <TableCell className="py-4 text-center">
                                <Tooltip content={`Select ${item.name}`} side="top" maxWidth={260}>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSelectId(item.id)}
                                    aria-label={`Select ${item.name}`}
                                    className="text-[var(--ink-3)] hover:text-[var(--ink)]"
                                  >
                                    {isSelected ? <CheckSquare className="h-4 w-4 text-[var(--brand)] shrink-0" /> : <Square className="h-4 w-4 shrink-0" />}
                                  </button>
                                </Tooltip>
                              </TableCell>

                              <TableCell className="py-4" onClick={() => handleOpenDetails(item)}>
                                <div className="cursor-pointer min-w-0">
                                  <Tooltip content={item.name} side="top" maxWidth={280}>
                                    <span className="font-bold text-[var(--ink)] text-sm block hover:underline break-words">{item.name}</span>
                                  </Tooltip>
                                  <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                    {item.storageLocation && (
                                      <span className="text-[10px] bg-[var(--raised)] text-[var(--ink-2)] px-1.5 py-0.5 rounded font-mono">
                                        <MapPin className="inline-block h-2.5 w-2.5 mr-0.5 shrink-0" />
                                        {item.storageLocation}
                                      </span>
                                    )}
                                    {item.supplier && (
                                      <span className="text-[10px] text-[var(--ink-3)]">Vendor: {item.supplier}</span>
                                    )}
                                  </div>
                                </div>
                              </TableCell>

                              <TableCell className="py-4">
                                {item.sku && <span className="text-[11px] font-mono font-bold text-[var(--ink-2)] block">{item.sku}</span>}
                                {item.compatibility && <span className="text-[10px] text-[var(--ink-3)] block">{item.compatibility}</span>}
                              </TableCell>

                              <TableCell className="py-4 text-center">
                                <div className="flex flex-col items-center">
                                  <span className={cn(
                                    "font-black text-base",
                                    isOut ? "text-[var(--bad)]" : isLow ? "text-[var(--warn)]" : "text-[var(--ink)]"
                                  )}>
                                    {item.currentStock} {item.unit || 'pc'}
                                  </span>
                                  {isOut ? (
                                    <Badge className="bg-[var(--bad-soft)] text-[var(--bad)] border-none font-extrabold text-[10px] mt-0.5">OUT OF STOCK</Badge>
                                  ) : isLow ? (
                                    <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-none font-extrabold text-[10px] mt-0.5">LOW ({item.minStockLevel})</Badge>
                                  ) : (
                                    <span className="text-[10px] text-[var(--ink-3)]">Min: {item.minStockLevel}</span>
                                  )}
                                </div>
                              </TableCell>

                              <TableCell className="py-4 text-right font-semibold text-xs text-[var(--ink-2)]">
                                {item.purchasePrice !== null && item.purchasePrice !== undefined ? formatNPR(item.purchasePrice) : <span className="text-[var(--ink-3)] font-normal">N/A</span>}
                              </TableCell>

                              <TableCell className="py-4 text-right font-semibold text-xs text-[var(--ink-2)]">
                                {item.sellingPrice !== null && item.sellingPrice !== undefined ? formatNPR(item.sellingPrice) : <span className="text-[var(--ink-3)] font-normal">N/A</span>}
                              </TableCell>

                              <TableCell className="py-4 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  {item.status === 'ARCHIVED' || stockFilter === 'ARCHIVED' ? (
                                    <Tooltip content="Restore Part to Active Stock" side="top">
                                      <Button
                                        size="xs"
                                        onClick={() => handleRestoreItem(item)}
                                        className="rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--ok)]/30 hover:bg-[var(--ok-soft)] font-bold flex items-center gap-1"
                                      >
                                        <RotateCcw className="h-3.5 w-3.5 mr-1 shrink-0" /> Restore Part
                                      </Button>
                                    </Tooltip>
                                  ) : (
                                    <>
                                      <Tooltip content="Stock In (+)" side="top">
                                        <Button
                                          size="xs"
                                          onClick={() => handleOpenStockIn(item)}
                                          className="rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 hover:bg-[var(--ok-soft)] font-bold"
                                        >
                                          <ArrowDownLeft className="h-3.5 w-3.5 mr-1 shrink-0" /> + Stock
                                        </Button>
                                      </Tooltip>

                                      <Tooltip content="Stock Out (-)" side="top">
                                        <Button
                                          size="xs"
                                          onClick={() => handleOpenStockOut(item)}
                                          disabled={item.currentStock <= 0}
                                          className="rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30 hover:bg-[var(--brand-soft)] font-bold disabled:opacity-40"
                                        >
                                          <ArrowUpRight className="h-3.5 w-3.5 mr-1 shrink-0" /> - Use
                                        </Button>
                                      </Tooltip>

                                      <Tooltip content="Physical Stock Adjustment" side="top">
                                        <Button
                                          size="icon-xs"
                                          variant="ghost"
                                          onClick={() => handleOpenAdjustStock(item)}
                                          aria-label="Physical Stock Adjustment"
                                          className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] shrink-0"
                                        >
                                          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                                        </Button>
                                      </Tooltip>

                                      <Tooltip content="Stock Movement Logs" side="top">
                                        <Button
                                          size="icon-xs"
                                          variant="ghost"
                                          onClick={() => handleOpenHistory(item)}
                                          aria-label="Stock Movement Logs"
                                          className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] shrink-0"
                                        >
                                          <History className="h-3.5 w-3.5 shrink-0" />
                                        </Button>
                                      </Tooltip>

                                      {canManage && (
                                        <Tooltip content="Edit Specs" side="top">
                                          <Button
                                            size="icon-xs"
                                            variant="ghost"
                                            onClick={() => handleOpenEditItem(item)}
                                            aria-label="Edit Specs"
                                            className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] shrink-0"
                                          >
                                            <Edit3 className="h-3.5 w-3.5 shrink-0" />
                                          </Button>
                                        </Tooltip>
                                      )}

                                      {canDelete && (
                                        <Tooltip content="Archive Part" side="top">
                                          <Button
                                            size="icon-xs"
                                            variant="ghost"
                                            onClick={() => handleArchiveSingleItem(item)}
                                            aria-label="Archive Part"
                                            className="rounded-xl text-rose-400 hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] shrink-0"
                                          >
                                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                                          </Button>
                                        </Tooltip>
                                      )}
                                    </>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              ) : (
                /* Grid View */
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {paginatedFolderItems.data.map(item => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      isSelected={selectedIds.includes(item.id)}
                      onToggleSelect={() => handleToggleSelectId(item.id)}
                      onOpenStockIn={() => handleOpenStockIn(item)}
                      onOpenStockOut={() => handleOpenStockOut(item)}
                      onOpenAdjust={() => handleOpenAdjustStock(item)}
                      onOpenEdit={() => handleOpenEditItem(item)}
                      onOpenHistory={() => handleOpenHistory(item)}
                      onOpenDetails={() => handleOpenDetails(item)}
                      onArchive={() => handleArchiveSingleItem(item)}
                      onRestore={() => handleRestoreItem(item)}
                      canManage={canManage}
                      canDelete={canDelete}
                    />
                  ))}
                </div>
              )}

              {currentFolderItems.length > 0 && (
                <Pagination
                  currentPage={paginatedFolderItems.meta.page}
                  totalItems={currentFolderItems.length}
                  pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                  onPageChange={setItemsPage}
                  itemLabel="part"
                  itemsLabel="parts"
                  hideNavigationOnSinglePage
                />
              )}
            </div>
          )}
        </div>
      )}
      </>
      )}

      {/* ========================================================= */}
      {/* FLOATING BATCH SELECTION BAR */}
      {/* ========================================================= */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100vw-1rem)] bg-[var(--surface)] text-[var(--ink)] px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-2xl shadow-[var(--shadow)] border border-[var(--line-strong)] flex flex-wrap items-center justify-center gap-2 sm:gap-4 animate-in fade-in slide-in-from-bottom-4">
          <span className="text-xs font-bold tracking-wider uppercase text-[var(--ink-2)] whitespace-nowrap">
            {selectedIds.length} item{selectedIds.length === 1 ? '' : 's'} selected
          </span>

          <div className="hidden sm:block h-4 w-px bg-[var(--line)]" />

          <div className="flex items-center gap-2">
            {stockFilter === 'ARCHIVED' && canManage ? (
              <Button
                size="xs"
                onClick={handleBulkRestoreSubmit}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Restore Selected ({selectedIds.length})
              </Button>
            ) : (
              <>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={handleOpenMoveSelected}
                  className="rounded-xl border-[var(--line-strong)] bg-[var(--raised)] text-[var(--ink)] hover:bg-[var(--line)] font-bold text-xs"
                >
                  <MoveRight className="h-3.5 w-3.5 mr-1" /> Move
                </Button>

                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => handleBulkStatusToggle('ACTIVE')}
                  className="rounded-xl border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)] hover:opacity-90 font-bold text-xs"
                >
                  Set Active
                </Button>

                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => handleBulkStatusToggle('INACTIVE')}
                  className="rounded-xl border-[var(--line-strong)] bg-slate-800 text-[var(--ink-3)] hover:bg-[var(--ink-3)] font-bold text-xs"
                >
                  Set Inactive
                </Button>

                {canDelete && (
                  <Button
                    size="xs"
                    variant="destructive"
                    onClick={handleBulkArchiveSubmit}
                    className="rounded-xl font-bold text-xs"
                  >
                    <Archive className="h-3.5 w-3.5 mr-1" /> Archive Selected
                  </Button>
                )}
              </>
            )}

            <Button
              size="icon-xs"
              variant="ghost"
              onClick={handleClearSelection}
              className="rounded-xl text-[var(--ink-3)] hover:text-white"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 1: NEW FOLDER MODAL */}
      {/* ========================================================= */}
      <Dialog open={isNewFolderOpen} onOpenChange={setIsNewFolderOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <FolderPlus className="h-5 w-5 text-[var(--warn)]" />
              {folderLevel === 'brand' && 'Create Brand Folder'}
              {folderLevel === 'model' && 'Create Device Model Folder'}
              {folderLevel === 'category' && 'Create Part Category Folder'}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              {folderLevel === 'brand' && 'Add a new phone or device manufacturer directory.'}
              {folderLevel === 'model' && `Add a device model folder under ${folderFormData.brand || navPath.brand || 'selected brand'}.`}
              {folderLevel === 'category' && `Add a component or spare parts folder under ${folderFormData.brand || navPath.brand || 'Brand'} > ${folderFormData.model || navPath.model || 'Model'}.`}
            </DialogDescription>
          </DialogHeader>

          {/* Level Switcher Tabs */}
          <div className="flex p-1 bg-[var(--raised)] rounded-2xl gap-1 my-1 border border-[var(--line)]">
            <button
              type="button"
              onClick={() => setFolderLevel('brand')}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer",
                folderLevel === 'brand' ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs" : "text-[var(--ink-2)] hover:text-[var(--ink)]"
              )}
            >
              1. Brand
            </button>
            <button
              type="button"
              onClick={() => {
                setFolderLevel('model');
                if (!folderFormData.brand && navPath.brand) {
                  setFolderFormData(prev => ({ ...prev, brand: navPath.brand || '' }));
                }
              }}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer",
                folderLevel === 'model' ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs" : "text-[var(--ink-2)] hover:text-[var(--ink)]"
              )}
            >
              2. Model
            </button>
            <button
              type="button"
              onClick={() => {
                setFolderLevel('category');
                setFolderFormData(prev => ({
                  ...prev,
                  brand: prev.brand || navPath.brand || '',
                  model: prev.model || navPath.model || 'Universal / All'
                }));
              }}
              className={cn(
                "flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer",
                folderLevel === 'category' ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs" : "text-[var(--ink-2)] hover:text-[var(--ink)]"
              )}
            >
              3. Category
            </button>
          </div>

          <form onSubmit={handleCreateFolderSubmit} className="space-y-3.5 py-1">
            {/* BRAND INPUT */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)] flex items-center justify-between">
                <span>Brand Name <span className="text-[var(--bad)]">*</span></span>
                {folderLevel !== 'brand' && folderFormData.brand && (
                  <span className="text-[10px] text-[var(--ink-3)] font-normal">Parent Brand</span>
                )}
              </label>
              <Input
                required
                placeholder="e.g. Samsung, Apple, Google, Xiaomi, Vivo, Oppo, Relife"
                value={folderFormData.brand}
                onChange={e => setFolderFormData({ ...folderFormData, brand: e.target.value })}
                className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold"
              />
            </div>

            {/* MODEL INPUT (Optional for brand, Required for model & category) */}
            {folderLevel === 'brand' ? (
              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Initial Device Model (Optional)</label>
                <Input
                  placeholder="e.g. Galaxy S24 Ultra, iPhone 16 Pro (leave blank for brand only)"
                  value={folderFormData.model}
                  onChange={e => setFolderFormData({ ...folderFormData, model: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)] flex items-center justify-between">
                  <span>Device Model Name <span className="text-[var(--bad)]">*</span></span>
                  {folderLevel === 'category' && (
                    <span className="text-[10px] text-[var(--ink-3)] font-normal">Target Model</span>
                  )}
                </label>
                <Input
                  required
                  placeholder="e.g. Galaxy S24 Ultra, iPhone 16 Pro Max, Pixel 8, Universal / All"
                  value={folderFormData.model}
                  onChange={e => setFolderFormData({ ...folderFormData, model: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold"
                />
              </div>
            )}

            {/* CATEGORY INPUT (Shown when level is category) */}
            {folderLevel === 'category' && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-[var(--ink-2)]">
                  Part Category Name <span className="text-[var(--bad)]">*</span>
                </label>
                <Input
                  required
                  placeholder="Type custom category name (e.g. Displays, Cameras, Charging Flex)..."
                  value={folderFormData.category}
                  onChange={e => setFolderFormData({ ...folderFormData, category: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold"
                />

                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-[var(--ink-2)]">Quick-select popular category:</span>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                    {categories.map(c => (
                      <button
                        type="button"
                        key={c}
                        onClick={() => setFolderFormData(prev => ({ ...prev, category: c }))}
                        className={cn(
                          "px-2.5 py-1 text-xs rounded-xl font-medium border transition-all cursor-pointer",
                          folderFormData.category === c
                            ? "bg-amber-500 border-amber-600 text-white font-bold shadow-xs"
                            : "bg-[var(--raised)] border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)]"
                        )}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <DialogFooter className="pt-3 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsNewFolderOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="h-11 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold px-6">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <FolderPlus className="h-4 w-4 mr-2" />}
                {folderLevel === 'brand' && 'Create Brand Folder'}
                {folderLevel === 'model' && 'Create Model Folder'}
                {folderLevel === 'category' && 'Create Category Folder'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 2: ADD NEW INVENTORY PART */}
      {/* ========================================================= */}
      <Dialog open={isAddItemOpen} onOpenChange={setIsAddItemOpen}>
        <DialogContent className="max-w-2xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <Package className="h-5 w-5 text-[var(--brand)]" /> Catalog New Part
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Folder context auto-applied from {navPath.brand || 'Root'}{navPath.model ? ` > ${navPath.model}` : ''}{navPath.category ? ` > ${navPath.category}` : ''}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Part / Product Name <span className="text-[var(--bad)]">*</span></label>
                <Input
                  required
                  placeholder="e.g. Samsung Galaxy S23 Ultra Dynamic AMOLED 2X Display Combo"
                  value={itemFormData.name}
                  onChange={e => setItemFormData({ ...itemFormData, name: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Brand <span className="text-[var(--bad)]">*</span></label>
                <Input
                  required
                  placeholder="e.g. Samsung"
                  value={itemFormData.brand}
                  onChange={e => setItemFormData({ ...itemFormData, brand: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Device Model</label>
                <Input
                  placeholder="e.g. Galaxy S23 Ultra"
                  value={itemFormData.model}
                  onChange={e => setItemFormData({ ...itemFormData, model: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Category <span className="text-[var(--bad)]">*</span></label>
                <Select
                  value={itemFormData.category}
                  onValueChange={val => setItemFormData({ ...itemFormData, category: val })}
                >
                  <SelectTrigger className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl max-h-56">
                    {categories.map(c => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Part SKU / Barcode</label>
                <Input
                  placeholder="Auto-generated if left blank"
                  value={itemFormData.sku}
                  onChange={e => setItemFormData({ ...itemFormData, sku: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-mono"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Device Compatibility</label>
                <Input
                  placeholder="e.g. Galaxy S23 Ultra / SM-S918B / SM-S918U"
                  value={itemFormData.compatibility}
                  onChange={e => setItemFormData({ ...itemFormData, compatibility: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Opening Physical Stock</label>
                <Input
                  type="number"
                  min="0"
                  value={itemFormData.currentStock}
                  onChange={e => setItemFormData({ ...itemFormData, currentStock: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-black"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Unit</label>
                <Select
                  value={itemFormData.unit}
                  onValueChange={val => setItemFormData({ ...itemFormData, unit: val })}
                >
                  <SelectTrigger className="h-11 rounded-2xl border-[var(--line)] text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl">
                    {UNIT_OPTIONS.map(u => (
                      <SelectItem key={u} value={u}>{u}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Low Stock Alert Threshold</label>
                <Input
                  type="number"
                  min="0"
                  value={itemFormData.minStockLevel}
                  onChange={e => setItemFormData({ ...itemFormData, minStockLevel: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Storage Location / Rack</label>
                <Input
                  placeholder="e.g. Rack D-2, Drawer 04"
                  value={itemFormData.storageLocation}
                  onChange={e => setItemFormData({ ...itemFormData, storageLocation: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              {/* Financial Section */}
              <div className="md:col-span-2 bg-[var(--raised)] p-4 rounded-2xl border border-[var(--line)] space-y-3">
                <span className="text-xs font-black text-[var(--ink-2)] uppercase tracking-wider block">Financial Records (Optional)</span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[var(--ink-2)]">Purchase / Cost Price (NPR)</label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Optional cost"
                      value={itemFormData.purchasePrice}
                      onChange={e => setItemFormData({ ...itemFormData, purchasePrice: e.target.value })}
                      className="h-10 rounded-xl border-[var(--line)] bg-[var(--surface)] text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[var(--ink-2)]">Selling Price (NPR)</label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Optional price"
                      value={itemFormData.sellingPrice}
                      onChange={e => setItemFormData({ ...itemFormData, sellingPrice: e.target.value })}
                      className="h-10 rounded-xl border-[var(--line)] bg-[var(--surface)] text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Vendor / Supplier</label>
                <Input
                  placeholder="e.g. Korea Tech, Shenzhen Apex"
                  value={itemFormData.supplier}
                  onChange={e => setItemFormData({ ...itemFormData, supplier: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Description / Specs</label>
                <Input
                  placeholder="Technical notes or specs"
                  value={itemFormData.description}
                  onChange={e => setItemFormData({ ...itemFormData, description: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>
            </div>

            <DialogFooter className="pt-4 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsAddItemOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
                Cancel
              </Button>
              <Button 
                type="button" 
                variant="outline" 
                disabled={submitting} 
                onClick={() => handleCreateItemSubmit(true)} 
                className="h-11 rounded-2xl border-[var(--line)] font-bold"
              >
                Save & Add Another
              </Button>
              <Button 
                type="button" 
                disabled={submitting} 
                onClick={() => handleCreateItemSubmit(false)} 
                className="h-11 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] hover:bg-[var(--brand-fill-hover)] font-bold px-6"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
                Save Part
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 3: EDIT INVENTORY PART */}
      {/* ========================================================= */}
      <Dialog open={isEditItemOpen} onOpenChange={setIsEditItemOpen}>
        <DialogContent className="max-w-2xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <Edit3 className="h-5 w-5 text-[var(--brand)]" /> Edit Part Specifications
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Note: Stock quantity changes must be recorded via dedicated Stock In, Stock Out, or Stock Adjustment operations.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEditItemSubmit} className="space-y-4 py-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Part Name <span className="text-[var(--bad)]">*</span></label>
                <Input
                  required
                  value={itemFormData.name}
                  onChange={e => setItemFormData({ ...itemFormData, name: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Brand</label>
                <Input
                  value={itemFormData.brand}
                  onChange={e => setItemFormData({ ...itemFormData, brand: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Model Number</label>
                <Input
                  value={itemFormData.model}
                  onChange={e => setItemFormData({ ...itemFormData, model: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Category</label>
                <Select
                  value={itemFormData.category}
                  onValueChange={val => setItemFormData({ ...itemFormData, category: val })}
                >
                  <SelectTrigger className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl max-h-56">
                    {categories.map(c => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">SKU Code</label>
                <Input
                  value={itemFormData.sku}
                  onChange={e => setItemFormData({ ...itemFormData, sku: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-mono"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Device Compatibility</label>
                <Input
                  value={itemFormData.compatibility}
                  onChange={e => setItemFormData({ ...itemFormData, compatibility: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Min Alert Threshold</label>
                <Input
                  type="number"
                  value={itemFormData.minStockLevel}
                  onChange={e => setItemFormData({ ...itemFormData, minStockLevel: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Storage Location</label>
                <Input
                  value={itemFormData.storageLocation}
                  onChange={e => setItemFormData({ ...itemFormData, storageLocation: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Purchase / Cost Price (NPR)</label>
                <Input
                  type="number"
                  step="any"
                  placeholder="Optional"
                  value={itemFormData.purchasePrice}
                  onChange={e => setItemFormData({ ...itemFormData, purchasePrice: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Selling Price (NPR)</label>
                <Input
                  type="number"
                  step="any"
                  placeholder="Optional"
                  value={itemFormData.sellingPrice}
                  onChange={e => setItemFormData({ ...itemFormData, sellingPrice: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Supplier Vendor</label>
                <Input
                  value={itemFormData.supplier}
                  onChange={e => setItemFormData({ ...itemFormData, supplier: e.target.value })}
                  className="h-11 rounded-2xl border-[var(--line)] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--ink-2)]">Status</label>
                <Select
                  value={itemFormData.status}
                  onValueChange={val => setItemFormData({ ...itemFormData, status: val })}
                >
                  <SelectTrigger className="h-11 rounded-2xl border-[var(--line)] text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl">
                    <SelectItem value="ACTIVE">ACTIVE</SelectItem>
                    <SelectItem value="INACTIVE">INACTIVE</SelectItem>
                    <SelectItem value="ARCHIVED">ARCHIVED</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="pt-4 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsEditItemOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="h-11 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold px-6">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : 'Update Specifications'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 4: ATOMIC STOCK IN (+ ADD STOCK) */}
      {/* ========================================================= */}
      <Dialog open={isStockInOpen} onOpenChange={setIsStockInOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <ArrowDownLeft className="h-5 w-5 text-[var(--ok)]" /> Stock Intake (+1)
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Increase physical inventory for <span className="font-bold text-[var(--ink)]">{selectedItem?.name}</span>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleStockInSubmit} className="space-y-4 py-2">
            <div className="bg-[var(--ok-soft)] p-4 rounded-2xl border border-[var(--ok)]/30 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-[var(--ok)] uppercase tracking-wider block">Current Stock</span>
                <span className="text-2xl font-black text-[var(--ok)]">{selectedItem?.currentStock} {selectedItem?.unit}s</span>
              </div>
              <Badge className="bg-emerald-200 text-[var(--ok)] font-bold border-none">Physical Stock</Badge>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Addition Quantity (+)</label>
              <Input
                type="number"
                min="1"
                required
                value={stockInForm.quantity}
                onChange={e => setStockInForm({ ...stockInForm, quantity: e.target.value })}
                className="h-12 rounded-2xl border-[var(--line)] text-lg font-black text-[var(--ok)]"
              />
              <div className="flex gap-1.5 mt-2 flex-wrap">
                {['1', '2', '5', '10', '25', '50', '100'].map(num => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setStockInForm({ ...stockInForm, quantity: num })}
                    className="px-2.5 py-1 bg-[var(--raised)] hover:bg-[var(--line)] text-[var(--ink)] font-bold text-xs rounded-xl transition-all"
                  >
                    +{num}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Vendor / Supplier</label>
              <Input
                placeholder="Supplier name"
                value={stockInForm.supplier}
                onChange={e => setStockInForm({ ...stockInForm, supplier: e.target.value })}
                className="h-11 rounded-2xl border-[var(--line)] text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Invoice / Shipment Reference</label>
              <Input
                placeholder="e.g. INV-8842, PO-9921"
                value={stockInForm.reference}
                onChange={e => setStockInForm({ ...stockInForm, reference: e.target.value })}
                className="h-11 rounded-2xl border-[var(--line)] text-sm"
              />
            </div>

            <DialogFooter className="pt-4 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsStockInOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="h-11 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ArrowDownLeft className="h-4 w-4 mr-2" />}
                Confirm Stock Addition
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 5: ATOMIC STOCK OUT (- CONSUME FOR REPAIR) */}
      {/* ========================================================= */}
      <Dialog open={isStockOutOpen} onOpenChange={setIsStockOutOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <ArrowUpRight className="h-5 w-5 text-[var(--brand)]" /> Deduct Stock / Use in Repair
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Consume stock for <span className="font-bold text-[var(--ink)]">{selectedItem?.name}</span>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleStockOutSubmit} className="space-y-4 py-2">
            <div className="bg-[var(--brand-soft)] p-4 rounded-2xl border border-[var(--brand)]/30 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-[var(--brand)] uppercase tracking-wider block">Available In Stock</span>
                <span className="text-2xl font-black text-[var(--brand)]">{selectedItem?.currentStock} {selectedItem?.unit}s</span>
              </div>
              <Badge className="bg-indigo-200 text-[var(--brand)] font-bold border-none">On Hand</Badge>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Deduction Quantity (-)</label>
              <Input
                type="number"
                min="1"
                max={selectedItem?.currentStock || 1}
                required
                value={stockOutForm.quantity}
                onChange={e => setStockOutForm({ ...stockOutForm, quantity: e.target.value })}
                className="h-12 rounded-2xl border-[var(--line)] text-lg font-black text-[var(--brand)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Reason</label>
              <Select
                value={stockOutForm.reason}
                onValueChange={val => setStockOutForm({ ...stockOutForm, reason: val })}
              >
                <SelectTrigger className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-2xl">
                  <SelectItem value="Used for Customer Repair">Used for Customer Repair</SelectItem>
                  <SelectItem value="Testing & QA Inspection">Testing & QA Inspection</SelectItem>
                  <SelectItem value="Damaged / Defective">Damaged / Defective Part</SelectItem>
                  <SelectItem value="RMA Vendor Return">RMA Vendor Return</SelectItem>
                  <SelectItem value="Internal Branch Transfer">Internal Branch Transfer</SelectItem>
                  <SelectItem value="Other">Other Reason</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Associated Repair Number (Optional)</label>
              <Input
                placeholder="e.g. MTS-2026-0042"
                value={stockOutForm.repairNumber}
                onChange={e => setStockOutForm({ ...stockOutForm, repairNumber: e.target.value })}
                className="h-11 rounded-2xl border-[var(--line)] text-sm font-mono"
              />
            </div>

            <DialogFooter className="pt-4 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsStockOutOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="h-11 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ArrowUpRight className="h-4 w-4 mr-2" />}
                Confirm Stock Deduction
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 6: PHYSICAL STOCK ADJUSTMENT (AUDIT CORRECTION) */}
      {/* ========================================================= */}
      <Dialog open={isAdjustStockOpen} onOpenChange={setIsAdjustStockOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <SlidersHorizontal className="h-5 w-5 text-[var(--warn)]" /> Physical Stock Count Adjustment
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Perform audited physical inventory count correction for <span className="font-bold text-[var(--ink)]">{selectedItem?.name}</span>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAdjustStockSubmit} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3 bg-[var(--raised)] p-4 rounded-2xl border border-[var(--line)]">
              <div>
                <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Current System</span>
                <span className="text-xl font-black text-[var(--ink)]">{selectedItem?.currentStock} {selectedItem?.unit}s</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Calculated Delta</span>
                <span className={cn(
                  "text-xl font-black",
                  parseInt(adjustStockForm.newStock) - (selectedItem?.currentStock || 0) >= 0 ? "text-[var(--ok)]" : "text-[var(--bad)]"
                )}>
                  {parseInt(adjustStockForm.newStock) - (selectedItem?.currentStock || 0) > 0 ? '+' : ''}
                  {(parseInt(adjustStockForm.newStock) || 0) - (selectedItem?.currentStock || 0)}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Actual Physical Stock Count</label>
              <Input
                type="number"
                min="0"
                required
                value={adjustStockForm.newStock}
                onChange={e => setAdjustStockForm({ ...adjustStockForm, newStock: e.target.value })}
                className="h-12 rounded-2xl border-[var(--line)] text-lg font-black text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Adjustment Reason <span className="text-[var(--bad)]">*</span></label>
              <Select
                value={adjustStockForm.reason}
                onValueChange={val => setAdjustStockForm({ ...adjustStockForm, reason: val })}
              >
                <SelectTrigger className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-2xl">
                  <SelectItem value="Physical Inventory Audit">Physical Inventory Audit</SelectItem>
                  <SelectItem value="Damaged / Broken Part Discarded">Damaged / Broken Part Discarded</SelectItem>
                  <SelectItem value="Initial System Stock Correction">Initial System Stock Correction</SelectItem>
                  <SelectItem value="Found Stock">Found Additional Stock</SelectItem>
                  <SelectItem value="Other">Other Reason</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Audit Notes</label>
              <Input
                placeholder="Reason details for audit trail"
                value={adjustStockForm.notes}
                onChange={e => setAdjustStockForm({ ...adjustStockForm, notes: e.target.value })}
                className="h-11 rounded-2xl border-[var(--line)] text-sm"
              />
            </div>

            <DialogFooter className="pt-4 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsAdjustStockOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="h-11 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold px-6">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : 'Save Physical Count'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 7: STOCK MOVEMENT TRANSACTION AUDIT HISTORY */}
      {/* ========================================================= */}
      <Dialog open={isHistoryOpen} onOpenChange={setIsHistoryOpen}>
        <DialogContent className="max-w-2xl rounded-3xl p-6 max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <History className="h-5 w-5 text-[var(--brand)]" /> Stock Movement Audit Log
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Complete traceable history of all additions, consumptions, and adjustments for <span className="font-bold text-[var(--ink)]">{selectedItem?.name}</span>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {itemHistory.length === 0 ? (
              <div className="text-center py-8 text-[var(--ink-3)] text-xs">No stock movement logs recorded yet.</div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  {paginatedItemHistory.data.map((tx, idx) => (
                    <div key={tx.id || idx} className="p-3.5 rounded-2xl bg-[var(--raised)] border border-[var(--line)] flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "h-9 w-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0",
                          tx.type === 'STOCK_IN' ? "bg-[var(--ok-soft)] text-[var(--ok)]" :
                          tx.type === 'STOCK_OUT' ? "bg-[var(--brand-soft)] text-[var(--brand)]" :
                          "bg-[var(--warn-soft)] text-[var(--warn)]"
                        )}>
                          {tx.type === 'STOCK_IN' ? '+' : '-'}
                        </div>
                        <div>
                          <span className="font-bold text-[var(--ink)] block">{tx.reason || tx.type}</span>
                          <div className="flex items-center gap-2 text-[11px] text-[var(--ink-2)] mt-0.5">
                            <span>By: {tx.performedByName || 'Staff'}</span>
                            {tx.repairNumber && (
                              <span className="bg-[var(--brand-soft)] text-[var(--brand)] font-mono px-1.5 py-0.5 rounded font-bold">
                                Repair #{tx.repairNumber}
                              </span>
                            )}
                            <span>• {format(new Date(tx.createdAt), 'MMM dd, yyyy HH:mm')}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className={cn(
                          "font-black text-sm block",
                          tx.type === 'STOCK_IN' ? "text-[var(--ok)]" :
                          tx.type === 'STOCK_OUT' ? "text-[var(--brand)]" : "text-[var(--warn)]"
                        )}>
                          {tx.type === 'STOCK_IN' ? '+' : '-'}{tx.quantity} {selectedItem?.unit || 'pcs'}
                        </span>
                        <span className="text-[10px] text-[var(--ink-3)] font-mono">
                          {tx.previousStock} &rarr; {tx.newStock}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <Pagination
                  compact
                  currentPage={paginatedItemHistory.meta.page}
                  totalItems={itemHistory.length}
                  pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                  onPageChange={setHistoryPage}
                  itemLabel="log"
                  itemsLabel="logs"
                  hideNavigationOnSinglePage
                />
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 8: ITEM DETAILS DRAWER / MODAL */}
      {/* ========================================================= */}
      <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <DialogContent className="max-w-2xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <Package className="h-5 w-5 text-[var(--brand)]" /> Part Specifications & Documentation
            </DialogTitle>
          </DialogHeader>

          {selectedItem && (
            <div className="space-y-4 py-2">
              <div>
                <h3 className="font-black text-[var(--ink)] text-lg">{selectedItem.name}</h3>
                <p className="text-xs text-[var(--ink-2)]">{selectedItem.brand} {selectedItem.model ? `(${selectedItem.model})` : ''} &bull; {selectedItem.category}</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[var(--raised)] p-4 rounded-2xl border border-[var(--line)]">
                <div>
                  <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">SKU Code</span>
                  <span className="text-xs font-mono font-bold text-[var(--ink)]">{selectedItem.sku || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Current Stock</span>
                  <span className="text-xs font-black text-[var(--ok)]">{selectedItem.currentStock} {selectedItem.unit}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Min Alert</span>
                  <span className="text-xs font-bold text-[var(--ink-2)]">{selectedItem.minStockLevel} {selectedItem.unit}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Cost Price</span>
                  <span className="text-xs font-bold text-[var(--ink)]">{selectedItem.purchasePrice ? formatNPR(selectedItem.purchasePrice) : 'N/A'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Selling Price</span>
                  <span className="text-xs font-bold text-[var(--ink)]">{selectedItem.sellingPrice ? formatNPR(selectedItem.sellingPrice) : 'N/A'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Storage Location</span>
                  <span className="text-xs font-bold text-[var(--ink)]">{selectedItem.storageLocation || 'N/A'}</span>
                </div>
              </div>

              {selectedItem.compatibility && (
                <div className="p-3 bg-[var(--raised)] rounded-2xl border border-[var(--line)] text-xs">
                  <span className="font-bold text-[var(--ink-2)] block mb-0.5">Device Compatibility:</span>
                  <span className="text-[var(--ink-2)]">{selectedItem.compatibility}</span>
                </div>
              )}

              {selectedItem.description && (
                <div className="p-3 bg-[var(--raised)] rounded-2xl border border-[var(--line)] text-xs">
                  <span className="font-bold text-[var(--ink-2)] block mb-0.5">Description & Specs:</span>
                  <span className="text-[var(--ink-2)]">{selectedItem.description}</span>
                </div>
              )}

              {/* Technical Attachments & Schematics */}
              <div className="pt-3 border-t border-[var(--line)] space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-[var(--ink)] flex items-center gap-1.5 uppercase tracking-wider">
                    <FileText className="h-4 w-4 text-[var(--brand)]" /> Attached Schematics, Datasheets & Pinouts
                  </h4>
                </div>
                <InventoryFilesManager
                  itemId={selectedItem.id}
                  itemName={selectedItem.name}
                  brand={selectedItem.brand}
                  model={selectedItem.model}
                  category={selectedItem.category}
                  canManage={canManage}
                  canDelete={canDelete}
                  compact={true}
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button size="xs" onClick={() => { setIsDetailsOpen(false); handleOpenStockIn(selectedItem); }} className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                  <ArrowDownLeft className="h-3.5 w-3.5 mr-1" /> + Stock In
                </Button>
                <Button size="xs" onClick={() => { setIsDetailsOpen(false); handleOpenStockOut(selectedItem); }} disabled={selectedItem.currentStock <= 0} className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
                  <ArrowUpRight className="h-3.5 w-3.5 mr-1" /> - Use Part
                </Button>
                <Button size="xs" variant="outline" onClick={() => { setIsDetailsOpen(false); handleOpenHistory(selectedItem); }} className="rounded-xl font-bold">
                  <History className="h-3.5 w-3.5 mr-1" /> History
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 9: RENAME FOLDER */}
      {/* ========================================================= */}
      <Dialog open={isRenameFolderOpen} onOpenChange={setIsRenameFolderOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <Edit3 className="h-5 w-5 text-[var(--warn)]" /> Rename {folderToEdit?.level}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Renaming will cascade across all contained inventory items and subfolders.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRenameFolderSubmit} className="space-y-4 py-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">New {folderToEdit?.level} Name</label>
              <Input
                required
                value={renameFolderName}
                onChange={e => setRenameFolderName(e.target.value)}
                className="h-11 rounded-2xl border-[var(--line)] text-sm font-bold"
              />
            </div>

            <DialogFooter className="pt-3 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsRenameFolderOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="h-11 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold px-6">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : 'Rename'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 10: MOVE ITEMS MODAL */}
      {/* ========================================================= */}
      <Dialog open={isMoveModalOpen} onOpenChange={setIsMoveModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ink)] flex items-center gap-2">
              <MoveRight className="h-5 w-5 text-[var(--brand)]" /> Move {selectedIds.length} Items
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Relocate selected inventory items to a target brand, model, or category.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleMoveSubmit} className="space-y-3.5 py-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Destination Brand <span className="text-[var(--bad)]">*</span></label>
              <Input
                required
                placeholder="e.g. Apple, Samsung, Xiaomi"
                value={moveTarget.targetBrand}
                onChange={e => setMoveTarget({ ...moveTarget, targetBrand: e.target.value })}
                className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Destination Model</label>
              <Input
                placeholder="e.g. Galaxy S23 Ultra, iPhone 14 Pro"
                value={moveTarget.targetModel}
                onChange={e => setMoveTarget({ ...moveTarget, targetModel: e.target.value })}
                className="h-11 rounded-2xl border-[var(--line)] text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--ink-2)]">Destination Category</label>
              <Select
                value={moveTarget.targetCategory}
                onValueChange={val => setMoveTarget({ ...moveTarget, targetCategory: val })}
              >
                <SelectTrigger className="h-11 rounded-2xl border-[var(--line)] text-sm font-semibold">
                  <SelectValue placeholder="Select Category" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl max-h-56">
                  {categories.map(c => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-3 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsMoveModalOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="h-11 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold px-6">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <MoveRight className="h-4 w-4 mr-2" />}
                Confirm Move
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 11: CASCADE DELETE FOLDER CONFIRMATION */}
      {/* ========================================================= */}
      <Dialog open={isDeleteFolderOpen} onOpenChange={setIsDeleteFolderOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--bad)] flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" /> Archive / Delete {folderToEdit?.level} Folder?
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Are you sure you want to remove <span className="font-bold text-[var(--ink)]">{folderToEdit?.name}</span>? Contained parts will be archived to protect stock history.
            </DialogDescription>
          </DialogHeader>

          <div className="bg-[var(--bad-soft)] p-4 rounded-2xl border border-[var(--bad)]/30 space-y-2 text-xs text-[var(--bad)]">
            <p className="font-bold">⚠️ Impact Warning:</p>
            <p>All nested items under this folder branch will be archived and hidden from active stock view. Historical repair references will remain intact.</p>
          </div>

          <DialogFooter className="pt-3 gap-2">
            <Button type="button" variant="outline" onClick={() => setIsDeleteFolderOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
              Cancel
            </Button>
            <Button 
              type="button" 
              disabled={submitting} 
              onClick={() => handleDeleteFolderSubmit(false)} 
              className="h-11 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold px-6"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Archive className="h-4 w-4 mr-2" />}
              Archive Folder
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 12: RESTORE FOLDER CONFIRMATION */}
      {/* ========================================================= */}
      <Dialog open={isRestoreFolderOpen} onOpenChange={setIsRestoreFolderOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[var(--ok)] flex items-center gap-2">
              <RotateCcw className="h-5 w-5" /> Restore {folderToRestore?.level} Folder?
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Restore <span className="font-bold text-[var(--ink)]">{folderToRestore?.name}</span> and all contained parts back to active stock?
            </DialogDescription>
          </DialogHeader>

          <div className="bg-[var(--ok-soft)] p-4 rounded-2xl border border-[var(--ok)]/30 space-y-2 text-xs text-[var(--ok)]">
            <p className="font-bold">✓ Restoration Plan:</p>
            <p>
              This folder and {folderToRestore?.count !== undefined ? `${folderToRestore.count} parts` : 'all archived parts within it'} will be restored to <strong>ACTIVE</strong> status and immediately available for workshop repairs.
            </p>
          </div>

          <DialogFooter className="pt-3 gap-2">
            <Button type="button" variant="outline" onClick={() => setIsRestoreFolderOpen(false)} className="h-11 rounded-2xl border-[var(--line)]">
              Cancel
            </Button>
            <Button 
              type="button" 
              disabled={submitting} 
              onClick={handleRestoreFolderSubmit} 
              className="h-11 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RotateCcw className="h-4 w-4 mr-2" />}
              Restore Folder & Parts
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ==========================================
// SUB-COMPONENT: INVENTORY ITEM CARD
// ==========================================

interface ItemCardProps {
  item: InventoryItemData;
  isSelected: boolean;
  onToggleSelect: () => void;
  onOpenStockIn: () => void;
  onOpenStockOut: () => void;
  onOpenAdjust: () => void;
  onOpenEdit: () => void;
  onOpenHistory: () => void;
  onOpenDetails: () => void;
  onArchive: () => void;
  onRestore?: () => void;
  onJumpLocation?: () => void;
  canManage: boolean;
  canDelete: boolean;
}

function ItemCard({
  item,
  isSelected,
  onToggleSelect,
  onOpenStockIn,
  onOpenStockOut,
  onOpenAdjust,
  onOpenEdit,
  onOpenHistory,
  onOpenDetails,
  onArchive,
  onRestore,
  onJumpLocation,
  canManage,
  canDelete
}: ItemCardProps) {
  const isLow = item.currentStock > 0 && item.currentStock <= item.minStockLevel;
  const isOut = item.currentStock <= 0;
  const isArchived = item.status === 'ARCHIVED';

  return (
    <Card className={cn(
      "rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-xs hover:shadow-md transition-all flex flex-col justify-between overflow-hidden relative min-w-0",
      isSelected && "ring-2 ring-[var(--brand)]/30 border-[var(--brand)]/50 bg-[var(--brand-soft)]"
    )}>
      <CardContent className="p-5 space-y-3 min-w-0">
        {/* Top Badges & Select Checkbox */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={onToggleSelect} className="text-[var(--ink-3)] hover:text-[var(--ink)] shrink-0">
              {isSelected ? <CheckSquare className="h-4 w-4 text-[var(--brand)] shrink-0" /> : <Square className="h-4 w-4 shrink-0" />}
            </button>
            <Badge className="bg-[var(--raised)] text-[var(--ink-2)] border-none font-semibold text-[10px] truncate">
              {item.category}
            </Badge>
          </div>

          {isArchived ? (
            <Badge className="bg-[var(--line)] text-[var(--ink-2)] border-none font-bold text-[10px] shrink-0">ARCHIVED</Badge>
          ) : isOut ? (
            <Badge className="bg-[var(--bad-soft)] text-[var(--bad)] border-none font-bold text-[10px] shrink-0">OUT OF STOCK</Badge>
          ) : isLow ? (
            <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-none font-bold text-[10px] shrink-0">LOW STOCK ({item.minStockLevel})</Badge>
          ) : (
            <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[10px] shrink-0">IN STOCK</Badge>
          )}
        </div>

        {/* Item Title & Specs */}
        <div onClick={onOpenDetails} className="cursor-pointer min-w-0">
          <h4 className="font-bold text-[var(--ink)] text-sm line-clamp-2 hover:underline break-words">{item.name}</h4>
          <p className="text-xs text-[var(--ink-3)] mt-0.5 truncate">{item.brand} {item.model ? `(${item.model})` : ''}</p>
          {item.sku && <span className="text-[10px] text-[var(--ink-2)] font-mono block mt-1 truncate">SKU: {item.sku}</span>}
        </div>

        {/* Breadcrumb Path Preview for Global Search */}
        {onJumpLocation && (
          <div 
            onClick={onJumpLocation}
            className="flex items-center gap-1 text-[11px] text-[var(--brand)] bg-[var(--brand-soft)] hover:bg-[var(--brand-soft)] px-2.5 py-1 rounded-xl cursor-pointer transition-colors font-semibold min-w-0"
          >
            <span className="truncate">{item.brand || 'Other'}</span>
            <span>&rsaquo;</span>
            <span className="truncate">{item.model || 'Universal'}</span>
            <span>&rsaquo;</span>
            <span className="truncate">{item.category}</span>
            <ExternalLink className="h-3 w-3 ml-auto opacity-70 shrink-0" />
          </div>
        )}

        {/* Stock & Cost Row */}
        <div className="bg-[var(--raised)] p-3 rounded-2xl flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Quantity</span>
            <span className={cn(
              "text-xl font-black",
              isOut ? "text-[var(--bad)]" : isLow ? "text-[var(--warn)]" : "text-[var(--ink)]"
            )}>
              {item.currentStock} <span className="text-xs font-normal text-[var(--ink-2)]">{item.unit || 'pcs'}</span>
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block">Purchase Cost</span>
            <span className="text-xs font-bold text-[var(--ink-2)]">
              {item.purchasePrice !== null && item.purchasePrice !== undefined ? formatNPR(item.purchasePrice) : 'N/A'}
            </span>
          </div>
        </div>

        {item.storageLocation && (
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-2)]">
            <MapPin className="h-3 w-3 text-[var(--ink-3)] shrink-0" />
            <span className="truncate">{item.storageLocation}</span>
          </div>
        )}
      </CardContent>

      {/* Action Footer */}
      <div className="p-3 bg-[var(--raised)] border-t border-[var(--line)] flex items-center justify-between gap-1.5 flex-wrap">
        {!isArchived ? (
          <>
            <Button
              size="xs"
              onClick={onOpenStockIn}
              className="flex-1 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700"
            >
              <ArrowDownLeft className="h-3 w-3 mr-1 shrink-0" /> + Add
            </Button>
            <Button
              size="xs"
              onClick={onOpenStockOut}
              disabled={item.currentStock <= 0}
              className="flex-1 rounded-xl bg-indigo-600 text-white font-bold text-xs hover:bg-indigo-700 disabled:opacity-40"
            >
              <ArrowUpRight className="h-3 w-3 mr-1 shrink-0" /> - Use
            </Button>
            <Tooltip content="Adjust Physical Count" side="top">
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={onOpenAdjust}
                aria-label="Adjust Physical Count"
                className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--line)] shrink-0"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              </Button>
            </Tooltip>
            <Tooltip content="View History" side="top">
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={onOpenHistory}
                aria-label="View History"
                className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--line)] shrink-0"
              >
                <History className="h-3.5 w-3.5 shrink-0" />
              </Button>
            </Tooltip>
            {canManage && (
              <Tooltip content="Edit Specs" side="top">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  onClick={onOpenEdit}
                  aria-label="Edit Specs"
                  className="rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--line)] shrink-0"
                >
                  <Edit3 className="h-3.5 w-3.5 shrink-0" />
                </Button>
              </Tooltip>
            )}
            {canDelete && (
              <Tooltip content="Archive Part" side="top">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  onClick={onArchive}
                  aria-label="Archive Part"
                  className="rounded-xl text-rose-400 hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                </Button>
              </Tooltip>
            )}
          </>
        ) : (
          <Button
            size="xs"
            onClick={onRestore}
            className="w-full rounded-xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-xs hover:bg-[var(--ink-3)]"
          >
            <RotateCcw className="h-3 w-3 mr-1 shrink-0" /> Restore to Active Stock
          </Button>
        )}
      </div>
    </Card>
  );
}

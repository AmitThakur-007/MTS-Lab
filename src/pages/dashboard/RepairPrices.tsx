import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  RotateCcw, 
  Check, 
  X, 
  Smartphone, 
  Tag, 
  Clock, 
  AlertCircle, 
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Eye,
  EyeOff,
  ShieldAlert,
  ArrowUpDown,
  Layers,
  CheckCircle2,
  HelpCircle,
  Copy,
  ExternalLink,
  Folder,
  FolderPlus,
  FolderOpen,
  FolderTree,
  CornerDownRight,
  ArrowRight,
  FolderCheck,
  CheckSquare,
  Square,
  Move,
  FileEdit,
  LayoutGrid,
  List as ListIcon,
  AlertTriangle,
  Zap,
  Battery,
  Camera,
  Volume2,
  Mic,
  Cpu,
  Tv,
  ScanLine,
  Cable,
  Droplets,
  Share2,
  Info,
  Upload,
  Download
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle 
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useAuthStore } from '@/store/authStore';
import { Link } from 'react-router-dom';
import { useRealtimeSync } from '@/services/realtime';
import { syncEntityToSupabase as syncEntityToRtdb, deleteEntityFromSupabase as deleteEntityFromRtdb } from '@/lib/supabase';
import { api } from '@/services/api';
import { useServiceCache } from '@/store/serviceCache';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { RepairPricesDashboardSkeleton } from '@/components/common/SkeletonLoaders';
import RepairPricesImportModal from '@/components/repair-prices/RepairPricesImportModal';
import RepairPricesExportModal from '@/components/repair-prices/RepairPricesExportModal';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';

export interface RepairPriceRecord {
  id: string;
  brand: string;
  model: string;
  variant?: string | null;
  category: string;
  problem: string;
  serviceName: string;
  description?: string | null;
  price: number;
  originalPrice?: number | null;
  rating?: number | null;
  ratingCount?: number | null;
  deviceType?: string | null;
  icon?: string | null;
  priceType: 'FIXED' | 'STARTING_FROM' | 'ON_INSPECTION' | 'CONTACT_FOR_PRICE';
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string | null;
  estimatedTime?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomFolderItem {
  id: string;
  name: string;
  level: 'brand' | 'model' | 'category' | 'subcategory';
  brand: string;
  model?: string | null;
  category?: string | null;
  path?: string;
  createdAt?: string;
  createdBy?: string | null;
}

// Autocomplete hints only — never injected into live folder listings
const BRAND_AUTOCOMPLETE_HINTS = [
  'Apple',
  'Samsung',
  'Xiaomi',
  'Redmi',
  'OnePlus',
  'Google',
  'Vivo',
  'Oppo',
  'Realme',
  'Nothing',
  'Motorola',
  'Honor',
  'Huawei'
];

const DEFAULT_POPULAR_CATEGORIES = [
  'Display',
  'Front Glass',
  'Lining',
  'Flex Change',
  'Green / White Screen',
  'Battery',
  'Charging',
  'Camera',
  'Speaker',
  'Microphone',
  'Back Glass',
  'Water Damage',
  'Motherboard / IC',
  'Software',
  'Other'
];

const DEVICE_TYPE_OPTIONS = ['Smartphone', 'Tablet', 'iPad', 'Laptop', 'Smart TV'] as const;
type DeviceTypeOption = (typeof DEVICE_TYPE_OPTIONS)[number];

// Helper to resolve dynamic category icons & theme styles with Dark/Light contrast
function getCategoryVisuals(categoryName: string) {
  const norm = (categoryName || '').toLowerCase();
  if (norm.includes('display') || norm.includes('screen') || norm.includes('oled') || norm.includes('amoled') || norm.includes('lcd')) {
    return { icon: Smartphone, bgClass: 'bg-sky-50 dark:bg-sky-950/60', textClass: 'text-sky-700 dark:text-sky-300', borderClass: 'border-sky-200 dark:border-sky-800/70' };
  }
  if (norm.includes('front glass') || norm.includes('glass') || norm.includes('oca')) {
    return { icon: Smartphone, bgClass: 'bg-teal-50 dark:bg-teal-950/60', textClass: 'text-teal-700 dark:text-teal-300', borderClass: 'border-teal-200 dark:border-teal-800/70' };
  }
  if (norm.includes('battery') || norm.includes('drain') || norm.includes('power')) {
    return { icon: Battery, bgClass: 'bg-emerald-50 dark:bg-emerald-950/60', textClass: 'text-emerald-700 dark:text-emerald-300', borderClass: 'border-emerald-200 dark:border-emerald-800/70' };
  }
  if (norm.includes('charging') || norm.includes('port') || norm.includes('pin') || norm.includes('type-c')) {
    return { icon: Zap, bgClass: 'bg-indigo-50 dark:bg-indigo-950/60', textClass: 'text-indigo-700 dark:text-indigo-300', borderClass: 'border-indigo-200 dark:border-indigo-800/70' };
  }
  if (norm.includes('camera') || norm.includes('lens')) {
    return { icon: Camera, bgClass: 'bg-purple-50 dark:bg-purple-950/60', textClass: 'text-purple-700 dark:text-purple-300', borderClass: 'border-purple-200 dark:border-purple-800/70' };
  }
  if (norm.includes('speaker') || norm.includes('audio') || norm.includes('sound')) {
    return { icon: Volume2, bgClass: 'bg-rose-50 dark:bg-rose-950/60', textClass: 'text-rose-700 dark:text-rose-300', borderClass: 'border-rose-200 dark:border-rose-800/70' };
  }
  if (norm.includes('micro') || norm.includes('mic') || norm.includes('voice')) {
    return { icon: Mic, bgClass: 'bg-cyan-50 dark:bg-cyan-950/60', textClass: 'text-cyan-700 dark:text-cyan-300', borderClass: 'border-cyan-200 dark:border-cyan-800/70' };
  }
  if (norm.includes('motherboard') || norm.includes('ic') || norm.includes('cpu') || norm.includes('short')) {
    return { icon: Cpu, bgClass: 'bg-violet-50 dark:bg-violet-950/60', textClass: 'text-violet-700 dark:text-violet-300', borderClass: 'border-violet-200 dark:border-violet-800/70' };
  }
  if (norm.includes('lining') || norm.includes('laser')) {
    return { icon: ScanLine, bgClass: 'bg-orange-50 dark:bg-orange-950/60', textClass: 'text-orange-700 dark:text-orange-300', borderClass: 'border-orange-200 dark:border-orange-800/70' };
  }
  if (norm.includes('flex')) {
    return { icon: Cable, bgClass: 'bg-amber-50 dark:bg-amber-950/60', textClass: 'text-amber-700 dark:text-amber-300', borderClass: 'border-amber-200 dark:border-amber-800/70' };
  }
  if (norm.includes('green') || norm.includes('white screen') || norm.includes('wsod')) {
    return { icon: Tv, bgClass: 'bg-emerald-50 dark:bg-emerald-950/60', textClass: 'text-emerald-700 dark:text-emerald-300', borderClass: 'border-emerald-200 dark:border-emerald-800/70' };
  }
  if (norm.includes('water') || norm.includes('liquid')) {
    return { icon: Droplets, bgClass: 'bg-blue-50 dark:bg-blue-950/60', textClass: 'text-blue-700 dark:text-blue-300', borderClass: 'border-blue-200 dark:border-blue-800/70' };
  }
  if (norm.includes('back') || norm.includes('panel') || norm.includes('housing')) {
    return { icon: Layers, bgClass: 'bg-slate-100 dark:bg-slate-800', textClass: 'text-slate-700 dark:text-slate-300', borderClass: 'border-slate-200 dark:border-slate-700' };
  }
  return { icon: Folder, bgClass: 'bg-amber-50 dark:bg-amber-950/60', textClass: 'text-amber-700 dark:text-amber-300', borderClass: 'border-amber-200 dark:border-amber-800/70' };
}

export default function RepairPrices() {
  const { token, user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const isAdmin = user && (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN' || user.role === 'RECEPTIONIST');

  // Main Data States
  const [records, setRecords] = useState<RepairPriceRecord[]>([]);
  const [customFolders, setCustomFolders] = useState<CustomFolderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Hierarchy Navigation: currentPath array e.g. [] (root), ['Samsung'], ['Samsung', 'Galaxy S23 Ultra'], ['Samsung', 'Galaxy S23 Ultra', 'Display']
  const [currentPath, setCurrentPath] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Search & Filters
  const [globalSearch, setGlobalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [sortBy, setSortBy] = useState<'name' | 'priceAsc' | 'priceDesc' | 'updatedAt'>('name');

  // Independent Pagination State (35 per page)
  const [foldersPage, setFoldersPage] = useState(1);
  const [servicesPage, setServicesPage] = useState(1);

  // Multi-Selection State
  const [selectedServiceIds, setSelectedServiceIds] = useState<Set<string>>(new Set());
  const [selectedFolderNames, setSelectedFolderNames] = useState<Set<string>>(new Set());

  // Modal Dialog States
  const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<RepairPriceRecord | null>(null);
  const [isSubmittingService, setIsSubmittingService] = useState(false);

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isSubmittingFolder, setIsSubmittingFolder] = useState(false);

  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [folderToRename, setFolderToRename] = useState<{ level: 'brand' | 'model' | 'category'; oldName: string } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [moveTargetInfo, setMoveTargetInfo] = useState<{ brand: string; model: string; category: string }>({ brand: '', model: '', category: '' });
  const [itemsToMove, setItemsToMove] = useState<{ serviceIds?: string[]; folderLevel?: string; folderName?: string } | null>(null);
  const [isMoving, setIsMoving] = useState(false);

  const [serviceToDelete, setServiceToDelete] = useState<RepairPriceRecord | null>(null);
  const [isDeletingService, setIsDeletingService] = useState(false);

  const [folderToDelete, setFolderToDelete] = useState<{ name: string; level: 'brand' | 'model' | 'category'; brand: string; model?: string; category?: string } | null>(null);
  const [isDeletingFolder, setIsDeletingFolder] = useState(false);

  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // Service Form State
  const [serviceFormData, setServiceFormData] = useState({
    brand: '',
    model: '',
    variant: '',
    category: '',
    serviceName: '',
    description: '',
    price: '',
    originalPrice: '',
    rating: '',
    ratingCount: '',
    deviceType: 'Smartphone' as DeviceTypeOption,
    icon: '',
    priceType: 'FIXED' as RepairPriceRecord['priceType'],
    status: 'ACTIVE' as RepairPriceRecord['status'],
    estimatedTime: '1-2 Hours',
    keepContext: true
  });
  const [serviceFormErrors, setServiceFormErrors] = useState<Record<string, string>>({});

  const searchInputRef = useRef<HTMLInputElement>(null);
  const serviceInputRef = useRef<HTMLInputElement>(null);

  const invalidateRepairCaches = () => {
    api.invalidate('/repair-prices');
    useServiceCache.getState().invalidate();
  };

  // Fetch all repair prices & custom folders
  const fetchData = async (options?: { silent?: boolean }) => {
    if (!token) return;
    const isInitialLoad = Boolean(!options?.silent && records.length === 0 && customFolders.length === 0);
    try {
      if (isInitialLoad) {
        setLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setLoadError(null);

      const [pricesData, foldersData] = await Promise.all([
        api.get<RepairPriceRecord[]>('/repair-prices', { forceFresh: true }),
        api.get<CustomFolderItem[]>('/repair-prices/folders', { forceFresh: true }),
      ]);

      setRecords(Array.isArray(pricesData) ? pricesData : []);
      setCustomFolders(Array.isArray(foldersData) ? foldersData : []);
    } catch (err: any) {
      const msg = err?.code === 403
        ? '403 Forbidden: Only authorized administrators can manage repair services.'
        : (err?.message || 'Error loading services catalog');
      setLoadError(msg);
      if (!options?.silent) {
        toast.error(msg);
      }
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (token && isAdmin) {
      fetchData();
    }
  }, [token, isAdmin]);

  // Real-time synchronization (silent background refresh — never wipes active UI)
  useRealtimeSync(['repairPrice'], () => {
    if (token && isAdmin) {
      fetchData({ silent: true });
    }
  });

  // Clear selections when changing folder path or searching
  useEffect(() => {
    setSelectedServiceIds(new Set());
    setSelectedFolderNames(new Set());
  }, [currentPath, globalSearch]);

  // Derived Hierarchy Breakdown
  const currentBrand = currentPath[0] || '';
  const currentModel = currentPath[1] || '';
  const currentCategory = currentPath[2] || '';
  const currentLevelDepth = currentPath.length; // 0 = Root (Brands), 1 = Brand (Models), 2 = Model (Categories), 3+ = Category (Services/Subfolders)

  // Compute all live brands across records + custom folders (no phantom defaults)
  const allBrands = useMemo(() => {
    const safeRecords = Array.isArray(records) ? records : [];
    const safeCustomFolders = Array.isArray(customFolders) ? customFolders : [];
    const brandMap = new Map<string, string>();
    safeRecords.forEach(r => {
      const b = r?.brand?.trim();
      if (b && !brandMap.has(b.toLowerCase())) brandMap.set(b.toLowerCase(), b);
    });
    safeCustomFolders.forEach(f => {
      const b = f?.brand?.trim();
      if (b && !brandMap.has(b.toLowerCase())) brandMap.set(b.toLowerCase(), b);
    });
    return Array.from(brandMap.values()).sort((a, b) => a.localeCompare(b));
  }, [records, customFolders]);

  const brandAutocompleteOptions = useMemo(() => {
    const map = new Map<string, string>();
    [...allBrands, ...BRAND_AUTOCOMPLETE_HINTS].forEach((b) => {
      const clean = b.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [allBrands]);

  // Compute folders at the CURRENT level
  const currentLevelFolders = useMemo(() => {
    if (globalSearch.trim()) return [];
    const safeRecords = Array.isArray(records) ? records : [];
    const safeCustomFolders = Array.isArray(customFolders) ? customFolders : [];

    if (currentLevelDepth === 0) {
      // LEVEL 0: Brands
      const brandMap = new Map<string, { name: string; modelCount: Set<string>; serviceCount: number; activeCount: number }>();
      
      // Initialize with discovered brands
      allBrands.forEach(brand => {
        brandMap.set(brand, { name: brand, modelCount: new Set(), serviceCount: 0, activeCount: 0 });
      });

      // Accumulate counts from existing records
      safeRecords.forEach(r => {
        if (!r) return;
        const b = r.brand || 'Other';
        if (!brandMap.has(b)) {
          brandMap.set(b, { name: b, modelCount: new Set(), serviceCount: 0, activeCount: 0 });
        }
        const entry = brandMap.get(b)!;
        if (r.model) entry.modelCount.add(r.model);
        entry.serviceCount += 1;
        if (r.status === 'ACTIVE') entry.activeCount += 1;
      });

      // Accumulate from custom folders
      safeCustomFolders.forEach(f => {
        if (f && f.brand && brandMap.has(f.brand)) {
          if (f.model) brandMap.get(f.brand)!.modelCount.add(f.model);
        }
      });

      return Array.from(brandMap.values()).map(b => ({
        name: b.name,
        level: 'brand' as const,
        brand: b.name,
        modelCount: b.modelCount.size,
        serviceCount: b.serviceCount,
        activeCount: b.activeCount
      })).sort((a, b) => a.name.localeCompare(b.name));
    }

    if (currentLevelDepth === 1) {
      // LEVEL 1: Models for currentBrand
      const modelMap = new Map<string, { name: string; categoryCount: Set<string>; serviceCount: number; activeCount: number }>();

      // Populate from records matching this brand
      safeRecords.filter(r => r && r.brand?.toLowerCase() === currentBrand.toLowerCase()).forEach(r => {
        const m = r.model || 'General';
        if (!modelMap.has(m)) {
          modelMap.set(m, { name: m, categoryCount: new Set(), serviceCount: 0, activeCount: 0 });
        }
        const entry = modelMap.get(m)!;
        if (r.category) entry.categoryCount.add(r.category);
        entry.serviceCount += 1;
        if (r.status === 'ACTIVE') entry.activeCount += 1;
      });

      // Populate from custom folders matching this brand
      safeCustomFolders.filter(f => f && f.brand?.toLowerCase() === currentBrand.toLowerCase() && f.model).forEach(f => {
        const m = f.model!;
        if (!modelMap.has(m)) {
          modelMap.set(m, { name: m, categoryCount: new Set(), serviceCount: 0, activeCount: 0 });
        }
        if (f.category) modelMap.get(m)!.categoryCount.add(f.category);
      });

      return Array.from(modelMap.values()).map(m => ({
        name: m.name,
        level: 'model' as const,
        brand: currentBrand,
        model: m.name,
        categoryCount: m.categoryCount.size,
        serviceCount: m.serviceCount,
        activeCount: m.activeCount
      })).sort((a, b) => a.name.localeCompare(b.name));
    }

    if (currentLevelDepth === 2) {
      // LEVEL 2: Categories for currentBrand + currentModel
      const categoryMap = new Map<string, { name: string; serviceCount: number; activeCount: number }>();

      // Populate from records matching brand + model
      safeRecords.filter(r => 
        r &&
        r.brand?.toLowerCase() === currentBrand.toLowerCase() && 
        r.model?.toLowerCase() === currentModel.toLowerCase()
      ).forEach(r => {
        const c = r.category || 'General';
        if (!categoryMap.has(c)) {
          categoryMap.set(c, { name: c, serviceCount: 0, activeCount: 0 });
        }
        const entry = categoryMap.get(c)!;
        entry.serviceCount += 1;
        if (r.status === 'ACTIVE') entry.activeCount += 1;
      });

      // Populate from custom folders
      safeCustomFolders.filter(f => 
        f &&
        f.brand?.toLowerCase() === currentBrand.toLowerCase() && 
        f.model?.toLowerCase() === currentModel.toLowerCase() && 
        f.category
      ).forEach(f => {
        const c = f.category!;
        if (!categoryMap.has(c)) {
          categoryMap.set(c, { name: c, serviceCount: 0, activeCount: 0 });
        }
      });

      return Array.from(categoryMap.values()).map(c => ({
        name: c.name,
        level: 'category' as const,
        brand: currentBrand,
        model: currentModel,
        category: c.name,
        serviceCount: c.serviceCount,
        activeCount: c.activeCount
      })).sort((a, b) => a.name.localeCompare(b.name));
    }

    return [];
  }, [records, customFolders, currentPath, currentLevelDepth, currentBrand, currentModel, allBrands, globalSearch]);

  // Compute services in the CURRENT folder or via Global Search
  const currentLevelServices = useMemo(() => {
    let list = records;

    if (globalSearch.trim()) {
      // Global Search: Search across all fields in the entire database
      const queryTokens = globalSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
      list = list.filter(item => {
        const text = [
          item.brand,
          item.model,
          item.variant || '',
          item.category,
          item.problem || '',
          item.serviceName || '',
          item.description || '',
          item.notes || '',
          item.price.toString()
        ].join(' ').toLowerCase();
        return queryTokens.every(token => text.includes(token));
      });
    } else {
      // In-folder listing: Filter by current navigation path
      if (currentLevelDepth === 0) {
        // At root level, we only show brand folders (no direct services unless searching)
        return [];
      }
      if (currentLevelDepth === 1) {
        // At brand level, show models as folders (or services if any are directly tagged)
        list = list.filter(r => r.brand?.toLowerCase() === currentBrand.toLowerCase());
        // Only return services if user wants to see all brand services or when no model folders
        if (currentLevelFolders.length > 0) return [];
      } else if (currentLevelDepth === 2) {
        // At model level, show categories as folders
        list = list.filter(r => 
          r.brand?.toLowerCase() === currentBrand.toLowerCase() && 
          r.model?.toLowerCase() === currentModel.toLowerCase()
        );
        if (currentLevelFolders.length > 0) return [];
      } else if (currentLevelDepth >= 3) {
        // At category level, show all services for this brand + model + category
        list = list.filter(r => 
          r.brand?.toLowerCase() === currentBrand.toLowerCase() && 
          r.model?.toLowerCase() === currentModel.toLowerCase() && 
          r.category?.toLowerCase() === currentCategory.toLowerCase()
        );
      }
    }

    // Apply Status Filter
    if (statusFilter !== 'ALL') {
      list = list.filter(r => r.status === statusFilter);
    }

    // Apply Sorting
    list = [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return (a.serviceName || a.problem).localeCompare(b.serviceName || b.problem);
      }
      if (sortBy === 'priceAsc') {
        return a.price - b.price;
      }
      if (sortBy === 'priceDesc') {
        return b.price - a.price;
      }
      if (sortBy === 'updatedAt') {
        const dateA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const dateB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return dateB - dateA;
      }
      return 0;
    });

    return list;
  }, [records, globalSearch, currentPath, currentLevelDepth, currentBrand, currentModel, currentCategory, currentLevelFolders.length, statusFilter, sortBy]);

  const paginatedFolders = useMemo(
    () => paginateArray<any>(currentLevelFolders, foldersPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [currentLevelFolders, foldersPage]
  );

  const paginatedServices = useMemo(
    () => paginateArray(currentLevelServices, servicesPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [currentLevelServices, servicesPage]
  );

  useEffect(() => {
    setFoldersPage(1);
    setServicesPage(1);
  }, [currentPath, globalSearch]);

  useEffect(() => {
    setServicesPage(1);
  }, [statusFilter, sortBy]);

  useEffect(() => {
    setFoldersPage(p => clampPage(p, currentLevelFolders.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [currentLevelFolders.length]);

  useEffect(() => {
    setServicesPage(p => clampPage(p, currentLevelServices.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [currentLevelServices.length]);

  // Overall Catalog Metrics
  const metrics = useMemo(() => {
    const total = records.length;
    const active = records.filter(r => r.status === 'ACTIVE').length;
    const inactive = total - active;
    const uniqueBrands = new Set(records.map(r => r.brand)).size;
    const uniqueModels = new Set(records.map(r => `${r.brand} ${r.model}`)).size;
    return { total, active, inactive, uniqueBrands, uniqueModels };
  }, [records]);

  // Navigation Handlers
  const handleOpenFolder = (folderName: string) => {
    setCurrentPath(prev => [...prev, folderName]);
    setGlobalSearch('');
  };

  const handleNavigateBreadcrumb = (index: number) => {
    if (index === -1) {
      setCurrentPath([]);
    } else {
      setCurrentPath(prev => prev.slice(0, index + 1));
    }
    setGlobalSearch('');
  };

  const handleNavigateUp = () => {
    setCurrentPath(prev => prev.slice(0, -1));
    setGlobalSearch('');
  };

  // Multi-Selection Handlers
  const toggleSelectService = (id: string) => {
    setSelectedServiceIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectFolder = (name: string) => {
    setSelectedFolderNames(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleSelectAll = () => {
    const visibleServIds = paginatedServices.data.map(s => s.id);
    const visibleFoldNames = paginatedFolders.data.map(f => f.name);
    setSelectedServiceIds(prev => {
      const next = new Set(prev);
      visibleServIds.forEach(id => next.add(id));
      return next;
    });
    setSelectedFolderNames(prev => {
      const next = new Set(prev);
      visibleFoldNames.forEach(name => next.add(name));
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedServiceIds(new Set());
    setSelectedFolderNames(new Set());
  };

  const totalSelectedCount = selectedServiceIds.size + selectedFolderNames.size;

  // Open Create Folder Modal
  const openCreateFolderModal = () => {
    setNewFolderName('');
    setIsFolderModalOpen(true);
  };

  // Submit Create Folder
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      toast.error('Folder name cannot be empty');
      return;
    }

    if (currentLevelFolders.some((f) => f.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error(`Folder "${trimmed}" already exists here.`);
      return;
    }

    try {
      setIsSubmittingFolder(true);
      const level = currentLevelDepth === 0 ? 'brand' : currentLevelDepth === 1 ? 'model' : 'category';
      const payload = {
        name: trimmed,
        level,
        brand: currentLevelDepth === 0 ? trimmed : currentBrand,
        model: currentLevelDepth === 1 ? trimmed : (currentModel || null),
        category: currentLevelDepth === 2 ? trimmed : (currentCategory || null)
      };

      const created = await api.post<CustomFolderItem>('/repair-prices/folders', payload);
      setCustomFolders(prev => [...prev, created]);
      invalidateRepairCaches();
      toast.success(`Folder "${trimmed}" created successfully.`);
      setIsFolderModalOpen(false);
      setNewFolderName('');
      await fetchData({ silent: true });
    } catch (err: any) {
      toast.error(err.message || 'Error creating folder');
    } finally {
      setIsSubmittingFolder(false);
    }
  };

  // Open Rename Modal
  const openRenameFolderModal = (folder: { name: string; level: 'brand' | 'model' | 'category' }) => {
    setFolderToRename({ level: folder.level, oldName: folder.name });
    setRenameValue(folder.name);
    setIsRenameModalOpen(true);
  };

  // Submit Rename Folder
  const handleRenameFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNew = renameValue.trim();
    if (!folderToRename || !trimmedNew || trimmedNew === folderToRename.oldName) {
      setIsRenameModalOpen(false);
      return;
    }

    try {
      setIsRenaming(true);
      await api.post('/repair-prices/rename-folder', {
        level: folderToRename.level,
        oldValue: folderToRename.oldName,
        newValue: trimmedNew,
        brand: currentBrand || undefined,
        model: currentModel || undefined
      });

      // Keep breadcrumb path consistent if active folder was affected
      setCurrentPath((prev) => {
        const next = [...prev];
        if (folderToRename.level === 'brand' && next[0]?.toLowerCase() === folderToRename.oldName.toLowerCase()) {
          next[0] = trimmedNew;
        } else if (folderToRename.level === 'model' && next[1]?.toLowerCase() === folderToRename.oldName.toLowerCase()) {
          next[1] = trimmedNew;
        } else if (folderToRename.level === 'category' && next[2]?.toLowerCase() === folderToRename.oldName.toLowerCase()) {
          next[2] = trimmedNew;
        }
        return next;
      });

      invalidateRepairCaches();
      toast.success(`Renamed to "${trimmedNew}".`);
      setIsRenameModalOpen(false);
      await fetchData({ silent: true });
    } catch (err: any) {
      toast.error(err.message || 'Rename failed');
    } finally {
      setIsRenaming(false);
    }
  };

  // Open Create Service Modal
  const openCreateServiceModal = () => {
    setEditingService(null);
    setServiceFormErrors({});
    const initialBrand = currentBrand || allBrands[0] || 'Samsung';
    const initialModel = currentModel || '';
    const initialText = `${initialBrand} ${initialModel}`.toLowerCase();
    const initialDeviceType: DeviceTypeOption = initialText.includes('macbook') || initialText.includes('laptop')
      ? 'Laptop'
      : initialText.includes('smart tv') || initialText.includes('tv')
      ? 'Smart TV'
      : initialText.includes('ipad')
      ? 'iPad'
      : initialText.includes('tab')
      ? 'Tablet'
      : 'Smartphone';

    setServiceFormData({
      brand: initialBrand,
      model: initialModel,
      variant: '',
      category: currentCategory || 'Display',
      serviceName: '',
      description: '',
      price: '',
      originalPrice: '',
      rating: '',
      ratingCount: '',
      deviceType: initialDeviceType,
      icon: '',
      priceType: 'FIXED',
      status: 'ACTIVE',
      estimatedTime: '1-2 Hours',
      keepContext: true
    });
    setIsServiceModalOpen(true);
  };

  // Open Edit Service Modal
  const openEditServiceModal = (item: RepairPriceRecord) => {
    setEditingService(item);
    setServiceFormErrors({});
    const rawDev = (item.deviceType || 'Smartphone') as string;
    const validDev = (DEVICE_TYPE_OPTIONS as readonly string[]).includes(rawDev) ? (rawDev as DeviceTypeOption) : 'Smartphone';
    setServiceFormData({
      brand: item.brand,
      model: item.model,
      variant: item.variant || '',
      category: item.category,
      serviceName: item.serviceName || item.problem,
      description: item.description || item.notes || '',
      price: (item.price > 0 || (item.priceType !== 'ON_INSPECTION' && item.priceType !== 'CONTACT_FOR_PRICE')) ? item.price.toString() : '',
      originalPrice: item.originalPrice ? String(item.originalPrice) : '',
      rating: item.rating ? String(item.rating) : '',
      ratingCount: item.ratingCount ? String(item.ratingCount) : '',
      deviceType: validDev,
      icon: item.icon || '',
      priceType: item.priceType || 'FIXED',
      status: item.status || 'ACTIVE',
      estimatedTime: item.estimatedTime || '1-2 Hours',
      keepContext: false
    });
    setIsServiceModalOpen(true);
  };

  // Validate Service Form
  const validateServiceForm = () => {
    const errors: Record<string, string> = {};
    if (!serviceFormData.brand.trim()) errors.brand = 'Brand is required.';
    if (!serviceFormData.model.trim()) errors.model = 'Model is required.';
    if (!serviceFormData.category.trim()) errors.category = 'Category is required.';
    if (!serviceFormData.serviceName.trim()) errors.serviceName = 'Service / Problem name is required.';

    const isPriceRequired = serviceFormData.priceType === 'FIXED' || serviceFormData.priceType === 'STARTING_FROM';
    if (isPriceRequired) {
      if (!serviceFormData.price.trim()) {
        errors.price = 'Please enter a valid price.';
      } else {
        const num = parseFloat(serviceFormData.price);
        if (isNaN(num) || num < 0) {
          errors.price = 'Please enter a non-negative numeric price.';
        }
      }
    }

    if (serviceFormData.originalPrice.trim()) {
      const orig = parseFloat(serviceFormData.originalPrice);
      if (isNaN(orig) || orig < 0) {
        errors.originalPrice = 'Original price cannot be negative.';
      }
    }
    if (serviceFormData.rating.trim()) {
      const r = parseFloat(serviceFormData.rating);
      if (isNaN(r) || r < 1 || r > 5) {
        errors.rating = 'Rating must be between 1 and 5.';
      }
    }
    if (serviceFormData.ratingCount.trim()) {
      const rc = parseInt(serviceFormData.ratingCount, 10);
      if (isNaN(rc) || rc < 0) {
        errors.ratingCount = 'Review count cannot be negative.';
      }
    }

    setServiceFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Save Service Handler
  const handleSaveService = async (addAnother = false) => {
    if (!validateServiceForm()) {
      toast.error('Please resolve the highlighted form errors.');
      return;
    }

    try {
      setIsSubmittingService(true);
      const numericPrice = parseFloat(serviceFormData.price) || 0;
      const originalPriceVal = serviceFormData.originalPrice.trim() ? parseFloat(serviceFormData.originalPrice) : null;
      const ratingVal = serviceFormData.rating.trim() ? parseFloat(serviceFormData.rating) : null;
      const ratingCountVal = serviceFormData.ratingCount.trim() ? parseInt(serviceFormData.ratingCount, 10) : null;

      const payload = {
        brand: serviceFormData.brand.trim(),
        model: serviceFormData.model.trim(),
        variant: serviceFormData.variant.trim() || null,
        category: serviceFormData.category.trim(),
        problem: serviceFormData.serviceName.trim(),
        serviceName: serviceFormData.serviceName.trim(),
        description: serviceFormData.description.trim() || null,
        notes: serviceFormData.description.trim() || null,
        price: numericPrice,
        originalPrice: originalPriceVal,
        rating: ratingVal,
        ratingCount: ratingCountVal,
        deviceType: serviceFormData.deviceType,
        icon: serviceFormData.icon.trim() || null,
        priceType: serviceFormData.priceType,
        status: serviceFormData.status,
        estimatedTime: serviceFormData.estimatedTime?.trim() || null
      };

      const savedRecord = editingService
        ? await api.put<RepairPriceRecord>(`/repair-prices/${editingService.id}`, payload)
        : await api.post<RepairPriceRecord>('/repair-prices', payload);

      if (savedRecord && savedRecord.id) {
        await syncEntityToRtdb('repairPrices', savedRecord.id, savedRecord).catch(() => {});
      }
      invalidateRepairCaches();

      if (editingService) {
        toast.success('Repair service updated successfully.');
        setRecords(prev => prev.map(r => r.id === editingService.id ? savedRecord : r));
        setIsServiceModalOpen(false);
      } else {
        toast.success('Repair service added successfully.');
        setRecords(prev => [savedRecord, ...prev]);

        if (addAnother || serviceFormData.keepContext) {
          setServiceFormData(prev => ({
            ...prev,
            serviceName: '',
            description: '',
            price: '',
            priceType: 'FIXED',
            status: 'ACTIVE'
          }));
          setServiceFormErrors({});
          setTimeout(() => serviceInputRef.current?.focus(), 100);
        } else {
          setIsServiceModalOpen(false);
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'Operation failed');
    } finally {
      setIsSubmittingService(false);
    }
  };

  // Toggle Single Service Status
  const handleToggleServiceStatus = async (item: RepairPriceRecord) => {
    try {
      const updated = await api.patch<RepairPriceRecord>(`/repair-prices/${item.id}/toggle-status`, {});
      if (updated && updated.id) {
        await syncEntityToRtdb('repairPrices', updated.id, updated).catch(() => {});
      }
      invalidateRepairCaches();
      setRecords(prev => prev.map(r => r.id === item.id ? updated : r));
      toast.success(updated.status === 'ACTIVE' ? 'Service activated.' : 'Service set to inactive.');
    } catch (err: any) {
      toast.error(err.message || 'Could not update status');
    }
  };

  // Single Service Delete
  const confirmDeleteService = async () => {
    if (!serviceToDelete) return;
    const target = serviceToDelete;
    try {
      setIsDeletingService(true);
      await api.delete(`/repair-prices/${target.id}`);
      await deleteEntityFromRtdb('repairPrices', target.id).catch(() => {});
      invalidateRepairCaches();
      toast.success('Repair service deleted.');
      setRecords(prev => prev.filter(r => r.id !== target.id));
      setSelectedServiceIds(prev => {
        if (!prev.has(target.id)) return prev;
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
      setServiceToDelete(null);
    } catch (err: any) {
      toast.error(err.message || 'Delete failed');
    } finally {
      setIsDeletingService(false);
    }
  };

  // Open Delete Folder Modal with Safety Calculation
  const openDeleteFolderModal = (folder: { name: string; level: 'brand' | 'model' | 'category'; brand: string; model?: string; category?: string }) => {
    setFolderToDelete(folder);
  };

  // Calculate affected counts for folder deletion safety warning
  const folderDeleteImpact = useMemo(() => {
    if (!folderToDelete) return { serviceCount: 0, categoryCount: 0, modelCount: 0 };
    const { level, name, brand, model } = folderToDelete;
    
    let matching = records;
    if (level === 'brand') {
      matching = matching.filter(r => r.brand?.toLowerCase() === name.toLowerCase());
      const models = new Set(matching.map(r => r.model)).size;
      const categories = new Set(matching.map(r => r.category)).size;
      return { serviceCount: matching.length, categoryCount: categories, modelCount: models };
    }
    if (level === 'model') {
      matching = matching.filter(r => r.brand?.toLowerCase() === brand.toLowerCase() && (r.model || 'General').toLowerCase() === name.toLowerCase());
      const categories = new Set(matching.map(r => r.category)).size;
      return { serviceCount: matching.length, categoryCount: categories, modelCount: 1 };
    }
    if (level === 'category') {
      matching = matching.filter(r => 
        r.brand?.toLowerCase() === brand.toLowerCase() && 
        (r.model || 'General').toLowerCase() === (model || '').toLowerCase() && 
        (r.category || 'General').toLowerCase() === name.toLowerCase()
      );
      return { serviceCount: matching.length, categoryCount: 1, modelCount: 1 };
    }
    return { serviceCount: 0, categoryCount: 0, modelCount: 0 };
  }, [folderToDelete, records]);

  // Confirm Delete Folder (awaits confirmed DB deletion before removing UI state)
  const confirmDeleteFolder = async () => {
    if (!folderToDelete) return;
    const targetFolder = folderToDelete;
    const targetBrand = (targetFolder.level === 'brand' ? targetFolder.name : targetFolder.brand).trim();
    const targetModel = (targetFolder.level === 'model' ? targetFolder.name : targetFolder.model)?.trim() || undefined;
    const targetCategory = (targetFolder.level === 'category' ? targetFolder.name : targetFolder.category)?.trim() || undefined;

    try {
      setIsDeletingFolder(true);
      const result = await api.post<{ success: boolean; deletedCount: number }>('/repair-prices/delete-folder', {
        brand: targetBrand,
        model: targetModel,
        category: targetCategory,
      });

      const matchesDeletedScope = (item: { brand?: string | null; model?: string | null; category?: string | null }) => {
        if ((item.brand || '').trim().toLowerCase() !== targetBrand.toLowerCase()) return false;
        if (targetModel) {
          const itemModel = (item.model || '').trim().toLowerCase();
          if (targetModel.toLowerCase() === 'general') {
            if (itemModel !== 'general' && itemModel !== '') return false;
          } else if (itemModel !== targetModel.toLowerCase()) {
            return false;
          }
        }
        if (targetCategory) {
          const itemCat = (item.category || '').trim().toLowerCase();
          if (targetCategory.toLowerCase() === 'general') {
            if (itemCat !== 'general' && itemCat !== '') return false;
          } else if (itemCat !== targetCategory.toLowerCase()) {
            return false;
          }
        }
        return true;
      };

      const removedRecords = records.filter(matchesDeletedScope);
      for (const r of removedRecords) {
        await deleteEntityFromRtdb('repairPrices', r.id).catch(() => {});
      }

      setRecords(prev => prev.filter(r => !matchesDeletedScope(r)));
      setCustomFolders(prev => prev.filter(f => !matchesDeletedScope(f)));
      setSelectedFolderNames(prev => {
        if (!prev.has(targetFolder.name)) return prev;
        const next = new Set(prev);
        next.delete(targetFolder.name);
        return next;
      });
      setCurrentPath(prev => {
        if (targetFolder.level === 'brand' && prev[0]?.toLowerCase() === targetBrand.toLowerCase()) return [];
        if (targetFolder.level === 'model' && prev[0]?.toLowerCase() === targetBrand.toLowerCase() && prev[1]?.toLowerCase() === (targetModel || '').toLowerCase()) return prev.slice(0, 1);
        if (targetFolder.level === 'category' && prev[0]?.toLowerCase() === targetBrand.toLowerCase() && prev[1]?.toLowerCase() === (targetModel || '').toLowerCase() && prev[2]?.toLowerCase() === (targetCategory || '').toLowerCase()) return prev.slice(0, 2);
        return prev;
      });

      invalidateRepairCaches();
      toast.success(`Folder "${targetFolder.name}" and ${result?.deletedCount || 0} nested services permanently deleted.`);
      setFolderToDelete(null);
      await fetchData({ silent: true });
    } catch (err: any) {
      toast.error(err.message || 'Folder deletion failed');
    } finally {
      setIsDeletingFolder(false);
    }
  };

  // Open Move Modal for selected services or selected folders
  const openMoveModalForSelection = () => {
    if (selectedServiceIds.size === 0 && selectedFolderNames.size === 0) return;
    const folderList = Array.from(selectedFolderNames);
    setItemsToMove({
      serviceIds: Array.from(selectedServiceIds),
      folderLevel: currentLevelDepth === 0 ? 'brand' : currentLevelDepth === 1 ? 'model' : 'category',
      folderName: folderList[0]
    });
    setMoveTargetInfo({
      brand: currentBrand || allBrands[0] || 'Samsung',
      model: currentModel || '',
      category: currentCategory || 'Display'
    });
    setIsMoveModalOpen(true);
  };

  // Confirm Move Items
  const handleExecuteMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTargetInfo.brand.trim()) {
      toast.error('Target brand is required');
      return;
    }

    try {
      setIsMoving(true);
      const destination = {
        brand: moveTargetInfo.brand.trim(),
        model: moveTargetInfo.model?.trim() || null,
        category: moveTargetInfo.category?.trim() || null
      };

      if (itemsToMove?.serviceIds && itemsToMove.serviceIds.length > 0) {
        await api.post('/repair-prices/move', {
          serviceIds: itemsToMove.serviceIds,
          destination,
        });
      }

      const selectedFoldersToMove = selectedFolderNames.size > 0
        ? Array.from(selectedFolderNames)
        : itemsToMove?.folderName
        ? [itemsToMove.folderName]
        : [];

      for (const folderName of selectedFoldersToMove) {
        await api.post('/repair-prices/move', {
          source: {
            brand: currentLevelDepth === 0 ? folderName : currentBrand,
            model: currentLevelDepth === 1 ? folderName : (currentModel || null),
            category: currentLevelDepth === 2 ? folderName : (currentCategory || null)
          },
          destination,
        });
      }

      invalidateRepairCaches();
      toast.success('Items relocated successfully.');
      setIsMoveModalOpen(false);
      handleClearSelection();
      await fetchData({ silent: true });
    } catch (err: any) {
      toast.error(err.message || 'Move failed');
    } finally {
      setIsMoving(false);
    }
  };

  // Bulk Delete Confirmation
  const confirmBulkDelete = async () => {
    if (selectedServiceIds.size === 0) return;
    try {
      setIsBulkDeleting(true);
      const ids = Array.from(selectedServiceIds);
      await api.post('/repair-prices/bulk-delete', { ids });

      for (const id of ids) {
        await deleteEntityFromRtdb('repairPrices', id).catch(() => {});
      }

      const deletedSet = new Set(ids);
      setRecords(prev => prev.filter(r => !deletedSet.has(r.id)));
      invalidateRepairCaches();
      toast.success(`${ids.length} repair services deleted.`);
      setIsBulkDeleteModalOpen(false);
      handleClearSelection();
      await fetchData({ silent: true });
    } catch (err: any) {
      toast.error(err.message || 'Failed to complete bulk deletion');
    } finally {
      setIsBulkDeleting(false);
    }
  };

  // Non-Admin Permission Restriction View
  if (!isAdmin) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-6 bg-white dark:bg-slate-900 p-10 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="w-16 h-16 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-black text-slate-900 dark:text-white">Access Restricted (403 Forbidden)</h2>
          <p className="text-slate-600 dark:text-slate-300 text-sm font-medium leading-relaxed max-w-md mx-auto">
            Only <strong>SUPER_ADMIN</strong>, <strong>ADMIN</strong>, and <strong>RECEPTIONIST</strong> roles are authorized to manage device repair services, descriptions, and prices.
          </p>
        </div>
        <div className="pt-2">
          <Link 
            to="/dashboard" 
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 font-bold h-11 px-5 text-sm"
          >
            Return to Dashboard Overview
          </Link>
        </div>
      </div>
    );
  }

  if (loading && records.length === 0 && customFolders.length === 0) {
    return <RepairPricesDashboardSkeleton viewMode={viewMode} />;
  }

  const shouldShowServicesSection =
    Boolean(globalSearch.trim()) ||
    currentLevelServices.length > 0 ||
    currentLevelDepth >= 3 ||
    (currentLevelDepth === 2 && currentLevelFolders.length === 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-24 px-1 sm:px-2 min-w-0 overflow-x-clip">
      
      {/* ========================================================= */}
      {/* 1. TOP HEADER & MAIN CONTROLS                             */}
      {/* ========================================================= */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 sm:p-7 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight">
              Services & Repair Prices
            </h1>
            <Badge variant="outline" className="font-extrabold text-xs bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
              Hierarchical Manager
            </Badge>
          </div>
          <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-medium">
            Manage device brands, models, repair categories, and prices in a dynamic file-manager structure.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-1 lg:pt-0">
          <DashboardRefreshButton
            onRefresh={() => fetchData({ silent: true })}
            isRefreshing={isRefreshing}
            size="default"
            label="Refresh"
          />

          <Link
            to="/services"
            target="_blank"
            className="inline-flex items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold h-10 sm:h-11 px-3.5 text-xs gap-1.5 shadow-2xs transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Public Finder</span>
          </Link>

          <Button
            onClick={() => setIsImportModalOpen(true)}
            variant="outline"
            className="rounded-2xl border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-slate-800 dark:text-slate-200 font-bold h-10 sm:h-11 px-3.5 sm:px-4 text-xs gap-1.5"
          >
            <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Import Data</span>
          </Button>

          <Button
            onClick={() => setIsExportModalOpen(true)}
            variant="outline"
            className="rounded-2xl border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-800 dark:text-slate-200 font-bold h-10 sm:h-11 px-3.5 sm:px-4 text-xs gap-1.5"
          >
            <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Export Data</span>
          </Button>

          <Button
            onClick={openCreateFolderModal}
            variant="outline"
            className="rounded-2xl border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold h-10 sm:h-11 px-3.5 sm:px-4 text-xs gap-1.5"
          >
            <FolderPlus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>
              {currentLevelDepth === 0 ? '+ New Brand' : currentLevelDepth === 1 ? '+ New Model' : '+ New Category'}
            </span>
          </Button>

          <Button
            onClick={openCreateServiceModal}
            className="rounded-2xl bg-slate-950 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold h-10 sm:h-11 px-4 shadow-sm text-xs gap-1.5 active:scale-[0.98] transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>+ New Service</span>
          </Button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 2. STATS STRIP                                            */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-5 gap-3 min-w-0">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Services</span>
          <div className="text-xl sm:text-2xl font-black text-slate-950 dark:text-white mt-0.5">{metrics.total}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Active (Public)</span>
          <div className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-0.5">{metrics.active}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Inactive</span>
          <div className="text-xl sm:text-2xl font-black text-slate-600 dark:text-slate-300 mt-0.5">{metrics.inactive}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Phone Brands</span>
          <div className="text-xl sm:text-2xl font-black text-indigo-700 dark:text-indigo-400 mt-0.5">{metrics.uniqueBrands}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs min-[380px]:col-span-2 lg:col-span-1 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">Distinct Models</span>
          <div className="text-xl sm:text-2xl font-black text-purple-700 dark:text-purple-400 mt-0.5">{metrics.uniqueModels}</div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 3. BREADCRUMBS & EXPLORER NAVIGATION BAR                  */}
      {/* ========================================================= */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        
        {/* Clickable Breadcrumbs */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-none text-xs font-bold text-slate-600 dark:text-slate-300">
          
          {/* Root Button */}
          <button
            onClick={() => handleNavigateBreadcrumb(-1)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-all ${
              currentPath.length === 0 && !globalSearch
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-extrabold shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            <span>All Brands</span>
          </button>

          {currentPath.map((segment, idx) => {
            const isLast = idx === currentPath.length - 1 && !globalSearch;
            return (
              <React.Fragment key={idx}>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <button
                  onClick={() => handleNavigateBreadcrumb(idx)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all whitespace-nowrap ${
                    isLast
                      ? 'bg-slate-950 dark:bg-white text-white dark:text-slate-900 font-extrabold shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {idx === 0 && <Smartphone className="w-3 h-3 text-slate-400" />}
                  {idx === 1 && <Tag className="w-3 h-3 text-slate-400" />}
                  {idx >= 2 && <Layers className="w-3 h-3 text-slate-400" />}
                  <span>{segment}</span>
                </button>
              </React.Fragment>
            );
          })}

          {globalSearch && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 text-white font-black">
                <Search className="w-3 h-3" />
                <span>Search: "{globalSearch}"</span>
              </span>
            </>
          )}
        </div>

        {/* Back Button & View Toggle */}
        <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
          {currentPath.length > 0 && !globalSearch && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleNavigateUp}
              className="h-9 px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </Button>
          )}

          <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200/60 dark:border-slate-700">
            <Tooltip content="Folder Grid View" side="top">
              <button
                onClick={() => setViewMode('grid')}
                aria-label="Folder Grid View"
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === 'grid' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-bold' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </Tooltip>
            <Tooltip content="Compact Table View" side="top">
              <button
                onClick={() => setViewMode('list')}
                aria-label="Compact Table View"
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === 'list' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-bold' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ListIcon className="w-4 h-4" />
              </button>
            </Tooltip>
          </div>
        </div>

      </div>

      {/* ========================================================= */}
      {/* 4. SEARCH & FILTER BAR                                    */}
      {/* ========================================================= */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
        
        {/* Global Search Input */}
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            ref={searchInputRef}
            placeholder="Search brand, model, service, or category..."
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            className="pl-10 h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium"
          />
          {globalSearch && (
            <button
              onClick={() => setGlobalSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filters & Selection Controls */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-between md:justify-end">
          
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-10 px-3 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-10 px-3 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="name">Sort by Name</option>
            <option value="priceAsc">Price: Low to High</option>
            <option value="priceDesc">Price: High to Low</option>
            <option value="updatedAt">Recently Updated</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={handleSelectAll}
            className="h-10 px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs gap-1.5"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>Select All</span>
          </Button>

          {totalSelectedCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearSelection}
              className="h-10 px-3 rounded-xl text-slate-500 dark:text-slate-400 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Clear
            </Button>
          )}

        </div>

      </div>

      {/* ========================================================= */}
      {/* 5. FLOATING MULTI-SELECTION ACTION BAR (WHEN ITEMS CHOSEN) */}
      {/* ========================================================= */}
      {totalSelectedCount > 0 && (
        <div className="sticky top-4 z-30 bg-[var(--surface)] text-[var(--ink)] px-5 py-3.5 rounded-2xl shadow-[var(--shadow)] flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 border border-[var(--line-strong)]">
          <div className="flex items-center gap-3">
            <span className="w-2.5 h-2.5 bg-[var(--ok)] rounded-full" />
            <span className="font-bold text-sm text-[var(--ink)]">
              {totalSelectedCount} {totalSelectedCount === 1 ? 'item' : 'items'} selected
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={openMoveModalForSelection}
              className="h-9 px-3.5 rounded-xl font-bold text-xs bg-slate-800 dark:bg-slate-800 text-white hover:bg-slate-700 border border-slate-700 gap-1.5"
            >
              <Move className="w-3.5 h-3.5" />
              <span>Move Selected</span>
            </Button>

            {selectedServiceIds.size > 0 && (
              <Button
                size="sm"
                onClick={() => setIsBulkDeleteModalOpen(true)}
                className="h-9 px-3.5 rounded-xl font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white shadow-sm gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected ({selectedServiceIds.size})</span>
              </Button>
            )}

            {selectedFolderNames.size === 1 && selectedServiceIds.size === 0 && (() => {
              const targetName = Array.from(selectedFolderNames)[0];
              const targetObj = currentLevelFolders.find((f) => f.name === targetName);
              if (!targetObj) return null;
              return (
                <Button
                  size="sm"
                  onClick={() => openDeleteFolderModal(targetObj)}
                  className="h-9 px-3.5 rounded-xl font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white shadow-sm gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Folder</span>
                </Button>
              );
            })()}

            <Button
              size="sm"
              variant="ghost"
              onClick={handleClearSelection}
              className="h-9 px-2.5 rounded-xl text-slate-300 hover:text-white font-bold text-xs"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* 6. FOLDER EXPLORER CONTENT SECTION                        */}
      {/* ========================================================= */}
      {loadError && records.length === 0 && customFolders.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-10 sm:p-14 rounded-3xl border border-rose-200/80 dark:border-rose-900/60 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="font-black text-slate-950 dark:text-white text-lg">Failed to Load Repair Catalog</h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-medium">{loadError}</p>
          </div>
          <Button
            onClick={() => fetchData()}
            className="rounded-2xl bg-slate-950 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold h-10 px-5 text-xs gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry Loading</span>
          </Button>
        </div>
      ) : (
        <div className="space-y-6">

          {loadError && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200 text-xs font-bold">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">Sync warning: {loadError}</span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => fetchData({ silent: true })}
                className="h-8 px-3 rounded-xl border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-xs font-bold"
              >
                Retry
              </Button>
            </div>
          )}

          {/* EMPTY DIRECTORY STATE (AT ROOT/BRAND/MODEL WHEN NO FOLDERS OR SERVICES EXIST) */}
          {currentLevelFolders.length === 0 && !shouldShowServicesSection && !globalSearch.trim() && (
            <div className="bg-white dark:bg-slate-900 p-10 sm:p-14 rounded-3xl border border-slate-200 dark:border-slate-800 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <FolderOpen className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="font-black text-slate-950 dark:text-white text-base sm:text-lg">
                  {currentLevelDepth === 0
                    ? 'No brand folders in catalog yet'
                    : currentLevelDepth === 1
                    ? `No models found inside "${currentBrand}"`
                    : 'This folder is empty'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Create a new folder or add a repair service to start organizing this directory.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <Button
                  onClick={openCreateFolderModal}
                  variant="outline"
                  className="rounded-2xl border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold h-10 px-4 text-xs gap-1.5"
                >
                  <FolderPlus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>{currentLevelDepth === 0 ? '+ New Brand' : currentLevelDepth === 1 ? '+ New Model' : '+ New Category'}</span>
                </Button>
                <Button
                  onClick={openCreateServiceModal}
                  className="rounded-2xl bg-slate-950 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold h-10 px-4 text-xs gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Repair Service</span>
                </Button>
              </div>
            </div>
          )}

          {/* SECTION 6A: SUBFOLDERS GRID/LIST (WHEN AT LEVEL 0, 1, OR 2 AND NOT SEARCHING) */}
          {currentLevelFolders.length > 0 && !globalSearch.trim() && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {currentLevelDepth === 0 ? 'Phone Brands' : currentLevelDepth === 1 ? 'Device Models' : 'Repair Categories'}
                </span>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {currentLevelFolders.length} {currentLevelFolders.length === 1 ? 'folder' : 'folders'}
                </span>
              </div>

              <div className={viewMode === 'grid' ? "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4" : "space-y-2"}>
                {paginatedFolders.data.map((folder) => {
                  const isSelected = selectedFolderNames.has(folder.name);
                  const visuals = getCategoryVisuals(folder.name);
                  const IconComponent = visuals.icon;

                  if (viewMode === 'list') {
                    return (
                      <div
                        key={folder.name}
                        className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-all ${
                          isSelected ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 shadow-xs' : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-xs'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            aria-label={`Select folder ${folder.name}`}
                            checked={isSelected}
                            onChange={() => toggleSelectFolder(folder.name)}
                            className="w-4 h-4 rounded text-slate-950 cursor-pointer shrink-0"
                          />
                          <div 
                            onClick={() => handleOpenFolder(folder.name)}
                            className="flex items-center gap-3 cursor-pointer min-w-0"
                          >
                            <div className={`w-9 h-9 rounded-xl ${visuals.bgClass} ${visuals.textClass} flex items-center justify-center shrink-0`}>
                              <IconComponent className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-sm truncate">{folder.name}</h4>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
                                {folder.level === 'brand' && `${folder.modelCount || 0} Models • ${folder.serviceCount || 0} Services`}
                                {folder.level === 'model' && `${folder.categoryCount || 0} Categories • ${folder.serviceCount || 0} Services`}
                                {folder.level === 'category' && `${folder.serviceCount || 0} Repair Services`}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Tooltip content="Rename Folder" side="top">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Rename ${folder.name}`}
                              onClick={() => openRenameFolderModal(folder)}
                              className="h-8 px-2 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs"
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                            </Button>
                          </Tooltip>
                          <Tooltip content="Delete Folder" side="top">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${folder.name}`}
                              onClick={() => openDeleteFolderModal(folder)}
                              className="h-8 px-2 rounded-lg text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold text-xs"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </Tooltip>
                          <Button
                            size="sm"
                            onClick={() => handleOpenFolder(folder.name)}
                            className="h-8 px-3 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 font-bold text-xs gap-1 ml-1"
                          >
                            <span className="hidden min-[380px]:inline">Open</span>
                            <ChevronRight className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                    );
                  }

                  // Grid View Card
                  return (
                    <div
                      key={folder.name}
                      className={`group relative p-5 rounded-3xl border transition-all cursor-pointer select-none flex flex-col justify-between min-h-[140px] ${
                        isSelected 
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-600 shadow-md ring-2 ring-indigo-200 dark:ring-indigo-900' 
                          : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md hover:-translate-y-0.5'
                      }`}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('.stop-folder-nav')) return;
                        handleOpenFolder(folder.name);
                      }}
                    >
                      {/* Top row: Icon & Checkbox */}
                      <div className="flex items-start justify-between gap-2">
                        <div className={`w-11 h-11 rounded-2xl ${visuals.bgClass} ${visuals.textClass} flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform`}>
                          <IconComponent className="w-5 h-5" />
                        </div>

                        <div className="flex items-center gap-1 stop-folder-nav">
                          <input
                            type="checkbox"
                            aria-label={`Select folder ${folder.name}`}
                            checked={isSelected}
                            onChange={() => toggleSelectFolder(folder.name)}
                            className="w-4 h-4 rounded text-slate-950 cursor-pointer"
                          />
                        </div>
                      </div>

                      {/* Middle: Folder Title */}
                      <div className="py-2 min-w-0">
                        <h4 className="font-extrabold text-slate-950 dark:text-white text-base group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-1">
                          {folder.name}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium pt-0.5 truncate">
                          {folder.level === 'brand' && `${folder.modelCount || 0} Models • ${folder.serviceCount || 0} Services`}
                          {folder.level === 'model' && `${folder.categoryCount || 0} Categories • ${folder.serviceCount || 0} Services`}
                          {folder.level === 'category' && `${folder.serviceCount || 0} Services Listed`}
                        </p>
                      </div>

                      {/* Bottom Row: Actions (always visible on touch devices, hover/focus-reveal on sm+) */}
                      <div className="pt-2 border-t border-slate-100/80 dark:border-slate-800 flex items-center justify-between text-xs stop-folder-nav">
                        <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          {folder.activeCount ? `${folder.activeCount} Active` : '0 Active'}
                        </span>

                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                          <Tooltip content="Rename Folder" side="top">
                            <button
                              type="button"
                              aria-label={`Rename ${folder.name}`}
                              onClick={() => openRenameFolderModal(folder)}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                            </button>
                          </Tooltip>
                          <Tooltip content="Delete Folder" side="top">
                            <button
                              type="button"
                              aria-label={`Delete ${folder.name}`}
                              onClick={() => openDeleteFolderModal(folder)}
                              className="p-1.5 text-rose-500 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </Tooltip>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <Pagination
                currentPage={paginatedFolders.meta.page}
                totalItems={currentLevelFolders.length}
                pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                onPageChange={setFoldersPage}
                itemLabel="folder"
                itemsLabel="folders"
                hideNavigationOnSinglePage
              />
            </div>
          )}

          {/* SECTION 6B: SERVICES SECTION (WHEN SEARCHING, AT CATEGORY LEVEL, OR EMPTY MODEL WITH NO SUBCATEGORIES) */}
          {shouldShowServicesSection && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {globalSearch.trim() ? `Search Results (${currentLevelServices.length})` : 'Services & Repair Prices'}
                </span>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {currentLevelServices.length} {currentLevelServices.length === 1 ? 'service rate' : 'service rates'}
                </span>
              </div>

              {currentLevelServices.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 p-10 sm:p-12 rounded-3xl border border-slate-200 dark:border-slate-800 text-center space-y-3">
                  <Tag className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                  <div className="space-y-1 max-w-md mx-auto">
                    <p className="font-bold text-slate-800 dark:text-slate-200 text-base">
                      {globalSearch.trim() || statusFilter !== 'ALL'
                        ? 'No matching repair services found'
                        : 'No services found in this location'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {globalSearch.trim() || statusFilter !== 'ALL'
                        ? 'Try adjusting your search keywords or resetting the active status filter.'
                        : 'Click "+ New Service" below to add a repair price for this device.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    {(globalSearch.trim() || statusFilter !== 'ALL') && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setGlobalSearch('');
                          setStatusFilter('ALL');
                        }}
                        className="rounded-2xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold h-10 px-4 text-xs"
                      >
                        Clear Search & Filters
                      </Button>
                    )}
                    <Button onClick={openCreateServiceModal} className="rounded-2xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold h-10 px-5 text-xs">
                      <Plus className="w-4 h-4 mr-1" />
                      Add Service
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="min-w-0 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">

                  {/* Mobile Card View (< md) — Zero horizontal scroll */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedServices.data.map((item) => {
                      const isSelected = selectedServiceIds.has(item.id);
                      return (
                        <div
                          key={item.id}
                          className={`p-4 space-y-3 transition-colors ${
                            isSelected ? 'bg-indigo-50/60 dark:bg-indigo-950/40' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                aria-label={`Select ${item.serviceName || item.problem}`}
                                checked={isSelected}
                                onChange={() => toggleSelectService(item.id)}
                                className="w-4 h-4 mt-0.5 rounded text-slate-950 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-black text-slate-950 dark:text-white text-sm truncate">
                                  {item.brand} {item.model}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold">
                                    {item.category}
                                  </span>
                                  {item.variant && (
                                    <span className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded text-[11px] font-bold">
                                      {item.variant}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleToggleServiceStatus(item)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shrink-0 cursor-pointer transition-all ${
                                item.status === 'ACTIVE'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {item.status === 'ACTIVE' ? (
                                <>
                                  <Eye className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  <span>Active</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3 h-3 text-slate-400" />
                                  <span>Inactive</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="pl-6 space-y-1">
                            <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                              {item.serviceName || item.problem}
                            </div>
                            {(item.description || item.notes) && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                {item.description || item.notes}
                              </p>
                            )}
                            {item.estimatedTime && (
                              <div className="text-[11px] text-slate-400 font-bold">
                                ⏱ {item.estimatedTime}
                              </div>
                            )}
                          </div>

                          <div className="pl-6 pt-2 border-t border-slate-100/80 dark:border-slate-800 flex items-center justify-between gap-2">
                            <div>
                              <div className="font-black text-slate-950 dark:text-white text-sm">
                                {item.priceType === 'ON_INSPECTION' ? (
                                  <span className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800 px-2 py-0.5 rounded">
                                    On Inspection
                                  </span>
                                ) : item.priceType === 'CONTACT_FOR_PRICE' ? (
                                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                                    Quote on Request
                                  </span>
                                ) : (
                                  <span>NPR {item.price.toLocaleString()}</span>
                                )}
                              </div>
                              <div className="text-[10px] font-bold text-slate-400 uppercase mt-0.5">
                                {item.priceType.replace(/_/g, ' ')}
                              </div>
                            </div>

                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openEditServiceModal(item)}
                                className="h-8 px-2.5 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs"
                              >
                                <Edit3 className="w-3.5 h-3.5 mr-1" />
                                Edit
                              </Button>
                              <Tooltip content="Delete Service" side="top">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Delete ${item.serviceName || item.problem}`}
                                  onClick={() => setServiceToDelete(item)}
                                  className="h-8 w-8 rounded-xl text-rose-500 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </Tooltip>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Table View (Desktop & Tablet md+) */}
                  <div className="hidden md:block mts-table-scroll">
                    <table className={`w-full text-left text-sm text-slate-700 dark:text-slate-300 ${isCollapsed ? 'min-w-[760px] lg:min-w-0' : 'min-w-[820px] xl:min-w-0'}`}>
                      <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase font-bold text-slate-400 border-b border-slate-200 dark:border-slate-700 tracking-wider">
                        <tr>
                          <th className="px-4 py-3.5 w-10 text-center">
                            <input
                              type="checkbox"
                              aria-label="Select all visible services"
                              checked={paginatedServices.data.length > 0 && paginatedServices.data.every(s => selectedServiceIds.has(s.id))}
                              onChange={() => {
                                const visibleIds = paginatedServices.data.map(s => s.id);
                                if (visibleIds.every(id => selectedServiceIds.has(id))) {
                                  setSelectedServiceIds(prev => {
                                    const next = new Set(prev);
                                    visibleIds.forEach(id => next.delete(id));
                                    return next;
                                  });
                                } else {
                                  setSelectedServiceIds(prev => {
                                    const next = new Set(prev);
                                    visibleIds.forEach(id => next.add(id));
                                    return next;
                                  });
                                }
                              }}
                              className="w-4 h-4 rounded text-slate-950 cursor-pointer"
                            />
                          </th>
                          <th className="px-4 py-3.5">Device & Hierarchy</th>
                          <th className="px-4 py-3.5">Service / Problem</th>
                          <th className="px-4 py-3.5">Category</th>
                          <th className="px-4 py-3.5">Price (NPR)</th>
                          <th className="px-4 py-3.5">Status</th>
                          <th className="px-4 py-3.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                        {paginatedServices.data.map((item) => {
                          const isSelected = selectedServiceIds.has(item.id);
                          return (
                            <tr 
                              key={item.id} 
                              className={`transition-colors ${isSelected ? 'bg-indigo-50/60 dark:bg-indigo-950/40' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'}`}
                            >
                              {/* Checkbox */}
                              <td className="px-4 py-4 align-top text-center">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleSelectService(item.id)}
                                  className="w-4 h-4 rounded text-slate-950 cursor-pointer"
                                />
                              </td>

                              {/* Device & Hierarchy */}
                              <td className="px-4 py-4 align-top">
                                <div className="font-black text-slate-950 dark:text-white text-sm">
                                  {item.brand} {item.model}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                  {item.variant && (
                                    <span className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded font-bold">
                                      {item.variant}
                                    </span>
                                  )}
                                  {globalSearch && (
                                    <span className="text-slate-400 flex items-center gap-1">
                                      <CornerDownRight className="w-3 h-3" />
                                      {item.category}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Service Name & Description */}
                              <td className="px-4 py-4 align-top max-w-xs sm:max-w-sm">
                                <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">{item.serviceName || item.problem}</div>
                                {(item.description || item.notes) ? (
                                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                                    {item.description || item.notes}
                                  </p>
                                ) : (
                                  <span className="text-xs text-slate-300 dark:text-slate-600 italic">No description</span>
                                )}
                                {item.estimatedTime && (
                                  <div className="text-[10px] text-slate-400 font-bold mt-1">
                                    ⏱ {item.estimatedTime}
                                  </div>
                                )}
                              </td>

                              {/* Category */}
                              <td className="px-4 py-4 align-top">
                                <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold">
                                  {item.category}
                                </span>
                              </td>

                              {/* Price */}
                              <td className="px-4 py-4 align-top whitespace-nowrap">
                                <div className="font-black text-slate-950 dark:text-white text-sm sm:text-base">
                                  {item.priceType === 'ON_INSPECTION' ? (
                                    <span className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800 px-2 py-0.5 rounded">
                                      On Inspection
                                    </span>
                                  ) : item.priceType === 'CONTACT_FOR_PRICE' ? (
                                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                                      Quote on Request
                                    </span>
                                  ) : (
                                    <span>NPR {item.price.toLocaleString()}</span>
                                  )}
                                </div>
                                <div className="text-[10px] font-bold text-slate-400 uppercase mt-0.5">
                                  {item.priceType.replace(/_/g, ' ')}
                                </div>
                              </td>

                              {/* Status Toggle */}
                              <td className="px-4 py-4 align-top">
                                <button
                                  onClick={() => handleToggleServiceStatus(item)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition-all ${
                                    item.status === 'ACTIVE'
                                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {item.status === 'ACTIVE' ? (
                                    <>
                                      <Eye className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                      <span>Active</span>
                                    </>
                                  ) : (
                                    <>
                                      <EyeOff className="w-3 h-3 text-slate-400" />
                                      <span>Inactive</span>
                                    </>
                                  )}
                                </button>
                              </td>

                              {/* Actions */}
                              <td className="px-4 py-4 align-top text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openEditServiceModal(item)}
                                    className="h-8 px-2.5 rounded-xl text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs"
                                  >
                                    <Edit3 className="w-3.5 h-3.5 mr-1" />
                                    Edit
                                  </Button>
                                  <Tooltip content="Delete Service" side="top">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => setServiceToDelete(item)}
                                      aria-label={`Delete ${item.serviceName || item.problem}`}
                                      className="h-8 w-8 rounded-xl text-rose-500 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  </Tooltip>
                                </div>
                              </td>

                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {currentLevelServices.length > 0 && (
                    <div className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800">
                      <Pagination
                        currentPage={paginatedServices.meta.page}
                        totalItems={currentLevelServices.length}
                        pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                        onPageChange={setServicesPage}
                        itemLabel="service"
                        itemsLabel="services"
                        hideNavigationOnSinglePage
                      />
                    </div>
                  )}

                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* ========================================================= */}
      {/* 7. CREATE / EDIT SERVICE MODAL FORM                       */}
      {/* ========================================================= */}
      <Dialog open={isServiceModalOpen} onOpenChange={setIsServiceModalOpen}>
        <DialogContent className="w-[95vw] sm:w-[90vw] md:max-w-3xl lg:max-w-4xl bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800">
          <DialogHeader className="pb-2 border-b border-slate-100 dark:border-slate-800">
            <DialogTitle className="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight">
              {editingService ? 'Edit Repair Service' : 'Add Repair Service'}
            </DialogTitle>
            <DialogDescription className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-medium">
              {editingService 
                ? 'Update repair service details, rate, and customer visibility.' 
                : 'Add a new repair price item under current folder hierarchy.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => { e.preventDefault(); handleSaveService(false); }} className="space-y-5 pt-3">
            
            {/* ROW 1: BRAND | MODEL | VARIANT */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Brand <span className="text-rose-500">*</span></label>
                <input
                  list="brand-suggestions"
                  value={serviceFormData.brand}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, brand: e.target.value })}
                  placeholder="e.g. Samsung, Apple"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-base md:text-xs font-semibold focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
                <datalist id="brand-suggestions">
                  {brandAutocompleteOptions.map(b => <option key={b} value={b} />)}
                </datalist>
                {serviceFormErrors.brand && <p className="text-[11px] text-rose-600 font-medium">{serviceFormErrors.brand}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Model <span className="text-rose-500">*</span></label>
                <Input
                  value={serviceFormData.model}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, model: e.target.value })}
                  placeholder="e.g. Galaxy S23 Ultra, iPhone 14"
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                />
                {serviceFormErrors.model && <p className="text-[11px] text-rose-600 font-medium">{serviceFormErrors.model}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Variant (Optional)</label>
                <Input
                  value={serviceFormData.variant}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, variant: e.target.value })}
                  placeholder="e.g. 5G, Snapdragon"
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                />
              </div>

            </div>

            {/* ROW 2: CATEGORY | SERVICE NAME | ESTIMATED TIME */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Category <span className="text-rose-500">*</span></label>
                <input
                  list="category-suggestions"
                  value={serviceFormData.category}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, category: e.target.value })}
                  placeholder="e.g. Display, Battery"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-base md:text-xs font-semibold focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
                <datalist id="category-suggestions">
                  {DEFAULT_POPULAR_CATEGORIES.map(c => <option key={c} value={c} />)}
                </datalist>
                {serviceFormErrors.category && <p className="text-[11px] text-rose-600 font-medium">{serviceFormErrors.category}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Service Name <span className="text-rose-500">*</span></label>
                <Input
                  ref={serviceInputRef}
                  value={serviceFormData.serviceName}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, serviceName: e.target.value })}
                  placeholder="e.g. Display Replacement, Glass Change"
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                />
                {serviceFormErrors.serviceName && <p className="text-[11px] text-rose-600 font-medium">{serviceFormErrors.serviceName}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Estimated Turnaround</label>
                <Input
                  value={serviceFormData.estimatedTime}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, estimatedTime: e.target.value })}
                  placeholder="e.g. 1-2 Hours, Same Day"
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                />
              </div>

            </div>

            {/* ROW 3: PRICE | PRICE TYPE | ORIGINAL PRICE */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Price (NPR)</label>
                <Input
                  type="number"
                  min="0"
                  disabled={serviceFormData.priceType === 'ON_INSPECTION' || serviceFormData.priceType === 'CONTACT_FOR_PRICE'}
                  value={serviceFormData.price}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, price: e.target.value })}
                  placeholder="e.g. 7000"
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                />
                {serviceFormErrors.price && <p className="text-[11px] text-rose-600 font-medium">{serviceFormErrors.price}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Price Type</label>
                <select
                  value={serviceFormData.priceType}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, priceType: e.target.value as any })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none"
                >
                  <option value="FIXED">Fixed Price</option>
                  <option value="STARTING_FROM">Starting From</option>
                  <option value="ON_INSPECTION">Price on Inspection</option>
                  <option value="CONTACT_FOR_PRICE">Contact for Price</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Original Price (Optional Strikethrough)</label>
                <Input
                  type="number"
                  min="0"
                  value={serviceFormData.originalPrice}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, originalPrice: e.target.value })}
                  placeholder="e.g. 8500 (shows ~~8500~~)"
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                />
                {serviceFormErrors.originalPrice && <p className="text-[11px] text-rose-600 font-medium">{serviceFormErrors.originalPrice}</p>}
              </div>

            </div>

            {/* ROW 3.5: DEVICE TYPE & RATINGS */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Hardware Device Form</label>
                <select
                  value={serviceFormData.deviceType}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, deviceType: e.target.value as DeviceTypeOption })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none"
                >
                  {DEVICE_TYPE_OPTIONS.map((dt) => (
                    <option key={dt} value={dt}>{dt}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Customer Rating (Optional)</label>
                <Input
                  type="number"
                  step="0.1"
                  min="1"
                  max="5"
                  value={serviceFormData.rating}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, rating: e.target.value })}
                  placeholder="e.g. 4.9"
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                />
                {serviceFormErrors.rating && <p className="text-[11px] text-rose-600 font-medium">{serviceFormErrors.rating}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Review Count (Optional)</label>
                <Input
                  type="number"
                  min="0"
                  value={serviceFormData.ratingCount}
                  onChange={(e) => setServiceFormData({ ...serviceFormData, ratingCount: e.target.value })}
                  placeholder="e.g. 24"
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                />
                {serviceFormErrors.ratingCount && <p className="text-[11px] text-rose-600 font-medium">{serviceFormErrors.ratingCount}</p>}
              </div>
            </div>

            {/* ROW 4: REPAIR DESCRIPTION */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Description / Technical Notes</label>
              <textarea
                rows={3}
                value={serviceFormData.description}
                onChange={(e) => setServiceFormData({ ...serviceFormData, description: e.target.value })}
                placeholder="High-grade replacement panel retaining touch calibration and True Tone."
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs font-medium focus:bg-white dark:focus:bg-slate-900 focus:outline-none resize-y min-h-[75px]"
              />
            </div>

            {/* ROW 5: VISIBILITY STATUS */}
            <div className="flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700">
              <div>
                <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100 block">Visibility Status</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Active services appear immediately on the public price finder.</span>
              </div>
              <button
                type="button"
                onClick={() => setServiceFormData({ ...serviceFormData, status: serviceFormData.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all ${
                  serviceFormData.status === 'ACTIVE' ? 'bg-emerald-600 text-white shadow-2xs' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {serviceFormData.status === 'ACTIVE' ? 'Active' : 'Inactive'}
              </button>
            </div>

            {/* FOOTER ACTIONS */}
            <DialogFooter className="pt-3 flex flex-col sm:flex-row gap-2 justify-between items-center border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsServiceModalOpen(false)}
                className="rounded-xl font-bold text-xs h-11 px-5 w-full sm:w-auto border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                disabled={isSubmittingService}
              >
                Cancel
              </Button>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                {!editingService && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => handleSaveService(true)}
                    disabled={isSubmittingService}
                    className="rounded-xl font-bold text-xs h-11 px-4 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 flex-1 sm:flex-initial"
                  >
                    Save & Add Another
                  </Button>
                )}

                <Button
                  type="submit"
                  disabled={isSubmittingService}
                  className="rounded-xl bg-slate-950 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-950 font-bold text-xs h-11 px-6 flex-1 sm:flex-initial"
                >
                  {isSubmittingService ? 'Saving...' : editingService ? 'Save Changes' : 'Save Service'}
                </Button>
              </div>
            </DialogFooter>

          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 8. CREATE FOLDER MODAL                                    */}
      {/* ========================================================= */}
      <Dialog open={isFolderModalOpen} onOpenChange={setIsFolderModalOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl">
          <DialogHeader>
            <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-1">
              <FolderPlus className="w-5 h-5" />
            </div>
            <DialogTitle className="text-xl font-black text-slate-950 dark:text-white">
              {currentLevelDepth === 0 ? 'Create New Brand Folder' : currentLevelDepth === 1 ? `New Model in ${currentBrand}` : `New Category in ${currentModel}`}
            </DialogTitle>
            <DialogDescription className="text-slate-500 dark:text-slate-400 text-xs font-medium">
              Add a new folder to organize repair services hierarchically.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateFolder} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Folder Name</label>
              <Input
                placeholder={currentLevelDepth === 0 ? 'e.g. Sony, Motorola' : currentLevelDepth === 1 ? 'e.g. Galaxy S25 Ultra, Pixel 9' : 'e.g. Premium Display, Laser Glass'}
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                autoFocus
              />
            </div>

            <DialogFooter className="pt-2 flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsFolderModalOpen(false)}
                className="rounded-xl font-bold text-xs h-10 flex-1 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                disabled={isSubmittingFolder}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-slate-950 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-950 font-bold text-xs h-10 flex-1"
                disabled={isSubmittingFolder}
              >
                {isSubmittingFolder ? 'Creating...' : 'Create Folder'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 9. RENAME FOLDER MODAL                                    */}
      {/* ========================================================= */}
      <Dialog open={isRenameModalOpen} onOpenChange={setIsRenameModalOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl">
          <DialogHeader>
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-1">
              <FileEdit className="w-5 h-5" />
            </div>
            <DialogTitle className="text-xl font-black text-slate-950 dark:text-white">
              Rename Folder
            </DialogTitle>
            <DialogDescription className="text-slate-500 dark:text-slate-400 text-xs font-medium">
              Renaming this folder will automatically update all nested repair records.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRenameFolder} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">New Folder Name</label>
              <Input
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold focus:bg-white dark:focus:bg-slate-900"
                autoFocus
              />
            </div>

            <DialogFooter className="pt-2 flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsRenameModalOpen(false)}
                className="rounded-xl font-bold text-xs h-10 flex-1 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                disabled={isRenaming}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-slate-950 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-950 font-bold text-xs h-10 flex-1"
                disabled={isRenaming}
              >
                {isRenaming ? 'Renaming...' : 'Save Name'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 10. MOVE ITEMS MODAL                                      */}
      {/* ========================================================= */}
      <Dialog open={isMoveModalOpen} onOpenChange={setIsMoveModalOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl">
          <DialogHeader>
            <div className="w-11 h-11 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-1">
              <Move className="w-5 h-5" />
            </div>
            <DialogTitle className="text-xl font-black text-slate-950 dark:text-white">
              Move Items to Destination
            </DialogTitle>
            <DialogDescription className="text-slate-500 dark:text-slate-400 text-xs font-medium">
              Select destination brand, model, and category.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleExecuteMove} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Target Brand <span className="text-rose-500">*</span></label>
              <input
                list="target-brand-suggestions"
                value={moveTargetInfo.brand}
                onChange={(e) => setMoveTargetInfo({ ...moveTargetInfo, brand: e.target.value })}
                placeholder="e.g. Samsung"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-base md:text-xs font-semibold focus:outline-none"
              />
              <datalist id="target-brand-suggestions">
                {brandAutocompleteOptions.map(b => <option key={b} value={b} />)}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Target Model</label>
              <Input
                value={moveTargetInfo.model}
                onChange={(e) => setMoveTargetInfo({ ...moveTargetInfo, model: e.target.value })}
                placeholder="e.g. Galaxy S25 Ultra"
                className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Target Category</label>
              <Input
                value={moveTargetInfo.category}
                onChange={(e) => setMoveTargetInfo({ ...moveTargetInfo, category: e.target.value })}
                placeholder="e.g. Display"
                className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-xs font-semibold"
              />
            </div>

            <DialogFooter className="pt-2 flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsMoveModalOpen(false)}
                className="rounded-xl font-bold text-xs h-10 flex-1 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                disabled={isMoving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-slate-950 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-950 font-bold text-xs h-10 flex-1"
                disabled={isMoving}
              >
                {isMoving ? 'Moving...' : 'Confirm Move'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 11. DELETE SINGLE SERVICE MODAL                           */}
      {/* ========================================================= */}
      <Dialog open={!!serviceToDelete} onOpenChange={(open) => !open && setServiceToDelete(null)}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl">
          <DialogHeader>
            <div className="w-11 h-11 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-1">
              <Trash2 className="w-5 h-5" />
            </div>
            <DialogTitle className="text-xl font-black text-slate-950 dark:text-white">
              Delete Repair Service?
            </DialogTitle>
            <DialogDescription className="text-slate-600 dark:text-slate-400 text-xs pt-1">
              Are you sure you want to delete this repair price entry?
            </DialogDescription>
          </DialogHeader>

          {serviceToDelete && (
            <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700 my-2 space-y-1">
              <div className="font-extrabold text-slate-900 dark:text-slate-100 text-sm">
                {serviceToDelete.brand} {serviceToDelete.model}
              </div>
              <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {serviceToDelete.serviceName || serviceToDelete.problem}
              </div>
              <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 pt-0.5">
                NPR {serviceToDelete.price.toLocaleString()}
              </div>
            </div>
          )}

          <DialogFooter className="pt-2 flex gap-2">
            <Button
              variant="outline"
              onClick={() => setServiceToDelete(null)}
              className="rounded-xl font-bold text-xs h-10 flex-1 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              disabled={isDeletingService}
            >
              Cancel
            </Button>
            <Button
              onClick={confirmDeleteService}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-10 flex-1 shadow-sm"
              disabled={isDeletingService}
            >
              {isDeletingService ? 'Deleting...' : 'Delete Permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 12. DELETE FOLDER SAFETY WARNING MODAL (CASCADE ALERT)    */}
      {/* ========================================================= */}
      <Dialog open={!!folderToDelete} onOpenChange={(open) => !open && setFolderToDelete(null)}>
        <DialogContent className="sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <DialogHeader>
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-1">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <DialogTitle className="text-xl font-black text-slate-950 dark:text-white">
              Delete Folder: "{folderToDelete?.name}"?
            </DialogTitle>
            <DialogDescription className="text-slate-600 dark:text-slate-400 text-xs leading-relaxed pt-1">
              Deleting this folder will permanently remove all nested categories and service rates inside it.
            </DialogDescription>
          </DialogHeader>

          {folderToDelete && (
            <div className="space-y-3 my-2">
              <div className="bg-rose-50 dark:bg-rose-950/50 p-4 rounded-2xl border border-rose-200/80 dark:border-rose-900/50 space-y-1.5">
                <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 font-extrabold text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Impact Summary</span>
                </div>
                <p className="text-xs text-rose-700 dark:text-rose-400 font-medium leading-relaxed">
                  This action will permanently delete <strong>{folderDeleteImpact.serviceCount} repair services</strong>
                  {folderDeleteImpact.categoryCount > 0 && ` across ${folderDeleteImpact.categoryCount} categories`}.
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="pt-3 flex gap-2">
            <Button
              variant="outline"
              onClick={() => setFolderToDelete(null)}
              className="rounded-xl font-bold text-xs h-11 flex-1 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              disabled={isDeletingFolder}
            >
              Cancel
            </Button>
            <Button
              onClick={confirmDeleteFolder}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs h-11 flex-1 shadow-sm"
              disabled={isDeletingFolder}
            >
              {isDeletingFolder ? 'Deleting...' : 'Delete Permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 13. BULK DELETE CONFIRMATION MODAL                        */}
      {/* ========================================================= */}
      <Dialog open={isBulkDeleteModalOpen} onOpenChange={setIsBulkDeleteModalOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl">
          <DialogHeader>
            <div className="w-11 h-11 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-1">
              <Trash2 className="w-5 h-5" />
            </div>
            <DialogTitle className="text-xl font-black text-slate-950 dark:text-white">
              Bulk Delete Selected Services?
            </DialogTitle>
            <DialogDescription className="text-slate-600 dark:text-slate-400 text-xs pt-1">
              Are you sure you want to permanently delete {selectedServiceIds.size} selected repair service records?
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-3 flex gap-2">
            <Button
              variant="outline"
              onClick={() => setIsBulkDeleteModalOpen(false)}
              className="rounded-xl font-bold text-xs h-10 flex-1 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              disabled={isBulkDeleting}
            >
              Cancel
            </Button>
            <Button
              onClick={confirmBulkDelete}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-10 flex-1 shadow-sm"
              disabled={isBulkDeleting}
            >
              {isBulkDeleting ? 'Deleting...' : `Delete ${selectedServiceIds.size} Services`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 14. IMPORT & EXPORT MODALS                                */}
      {/* ========================================================= */}
      <RepairPricesImportModal
        open={isImportModalOpen}
        onOpenChange={setIsImportModalOpen}
        onImportSuccess={() => {
          invalidateRepairCaches();
          fetchData({ silent: true });
        }}
      />

      <RepairPricesExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        records={records}
        currentPath={currentPath}
        globalSearch={globalSearch}
        statusFilter={statusFilter}
        sortBy={sortBy}
        selectedServiceIds={selectedServiceIds}
      />

    </div>
  );
}

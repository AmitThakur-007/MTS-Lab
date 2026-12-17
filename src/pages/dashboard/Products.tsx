import { useState, useEffect, useMemo } from 'react';
import { 
  Package, 
  Plus, 
  Search, 
  MoreVertical, 
  Edit, 
  Trash2, 
  Loader2,
  Tag,
  Banknote,
  Layers,
  Image as ImageIcon
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { 
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter
} from '@/components/ui/dialog';
import { Card, CardContent } from '@/components/ui/card';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { ImageUpload } from '@/components/ImageUpload';
import { SafeImage } from '@/components/common/SafeImage';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '@/lib/pagination';

import { toast } from 'sonner';
import { formatNPR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { ProductsInventorySkeleton } from '@/components/common/SkeletonLoaders';

export default function Products() {
  const { token } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const initialNewProductState = {
    name: '',
    description: '',
    price: 0,
    discountPrice: 0,
    category: '',
    stockQuantity: 0,
    imageUrl: '',
    galleryImages: [] as any[],
    isFeatured: false,
    isBestSeller: false,
  };
  const [newProduct, setNewProduct] = useState(initialNewProductState);

  const fetchProducts = async () => {
    setFetchError(null);
    try {
      const data = await api.get('/products');
      setProducts(data);
    } catch (err: any) {
      setFetchError(err.message || 'Failed to fetch products');
      toast.error(err.message || 'Failed to fetch products');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [token]);

  // Real-time synchronization across all devices
  useRealtimeSync(['product'], () => {
    fetchProducts();
  });

  const handleAddProduct = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await api.post('/products', {
        ...newProduct,
        price: Number(newProduct.price),
        discountPrice: newProduct.discountPrice ? Number(newProduct.discountPrice) : null,
        stockQuantity: Number(newProduct.stockQuantity),
      });
      setIsAddDialogOpen(false);
      setNewProduct(initialNewProductState);
      fetchProducts();
      toast.success('Product added successfully');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Failed to add product');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditProduct = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await api.put(`/products/${editingProduct.id}`, {
        ...editingProduct,
        price: Number(editingProduct.price),
        discountPrice: editingProduct.discountPrice ? Number(editingProduct.discountPrice) : null,
        stockQuantity: Number(editingProduct.stockQuantity)
      });
      setIsEditDialogOpen(false);
      fetchProducts();
      toast.success('Product updated successfully');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Failed to update product');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!confirm('Are you sure you want to delete this product?')) return;
    try {
      await api.delete(`/products/${id}`);
      fetchProducts();
      toast.success('Product deleted successfully');
    } catch (err) {
      console.error(err);
      toast.error('Failed to delete product');
    }
  };

  const filteredProducts = useMemo(() => products.filter(p =>
    String(p.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(p.category || '').toLowerCase().includes(searchTerm.toLowerCase())
  ), [products, searchTerm]);

  const { data: paginatedProducts, meta: productsMeta } = useMemo(
    () => paginateArray(filteredProducts, currentPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [filteredProducts, currentPage]
  );

  useEffect(() => {
    const clamped = clampPage(currentPage, filteredProducts.length, DEFAULT_DASHBOARD_PAGE_SIZE);
    if (clamped !== currentPage) {
      setCurrentPage(clamped);
    }
  }, [filteredProducts.length, currentPage]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading product inventory"
        className="space-y-6 sm:space-y-8 pb-24 min-w-0 w-full"
      >
        <span className="sr-only">Loading product inventory...</span>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
          <div className="space-y-2">
            <Skeleton className="h-8 sm:h-10 w-56 rounded-xl" />
            <Skeleton className="h-4 sm:h-5 w-80 max-w-full rounded-lg" />
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-36 rounded-xl" />
            <Skeleton className="h-11 sm:h-12 w-44 rounded-2xl" />
          </div>
        </div>
        <div className="mts-surface-card p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
          <Skeleton className="h-10 w-full max-w-md rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl shrink-0" />
        </div>
        <ProductsInventorySkeleton cards={8} />
      </div>
    );
  }

  if (fetchError && products.length === 0) {
    return (
      <div className="mts-surface-card rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/30 p-8 sm:p-12 text-center space-y-3">
        <Package className="h-9 w-9 mx-auto text-[var(--status-danger)]" />
        <h3 className="text-base font-bold text-[var(--text-primary)]">{fetchError}</h3>
        <Button
          onClick={() => { setLoading(true); fetchProducts(); }}
          className="rounded-xl text-xs font-semibold h-9 px-4 cursor-pointer"
        >
          Retry Loading Products
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-10 pb-24 sm:pb-32 min-w-0 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-6 min-w-0">
        <div className="space-y-1.5 min-w-0">
          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white break-words">Product Inventory</h2>
          <p className="text-slate-500 dark:text-slate-400 font-medium text-sm sm:text-lg break-words">Manage your high-precision spare parts and accessories.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <DashboardRefreshButton
            onRefresh={fetchProducts}
            size="default"
            label="Refresh Inventory"
          />
          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger render={<Button className="h-11 sm:h-14 px-5 sm:px-8 rounded-2xl bg-black hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold shadow-xl shadow-black/20 w-full sm:w-auto shrink-0" />}>
              <Plus className="mr-2 h-5 w-5 sm:h-6 sm:w-6 shrink-0" /> Add New Product
            </DialogTrigger>
          <DialogContent className="w-[calc(100vw-1rem)] sm:w-full max-w-md rounded-3xl p-5 sm:p-8 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[90dvh] flex flex-col">
            <DialogHeader className="pr-8 shrink-0">
              <DialogTitle className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Add Inventory Item</DialogTitle>
              <DialogDescription className="font-medium text-slate-500 dark:text-slate-400">Populate your laboratory with new components.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 sm:space-y-5 py-3 sm:py-4 overflow-y-auto flex-1 min-h-0 pr-1">
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Product Name</label>
                <Input 
                  placeholder="e.g. iPhone 15 Ultra Display" 
                  className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  value={newProduct.name}
                  onChange={e => setNewProduct({...newProduct, name: e.target.value})}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Description</label>
                <Input 
                  placeholder="e.g. Original replacement screen for iPhone 15 Ultra..." 
                  className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  value={newProduct.description}
                  onChange={e => setNewProduct({...newProduct, description: e.target.value})}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Unit Price (Rs.)</label>
                  <Input 
                    type="number"
                    className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-slate-100"
                    value={newProduct.price}
                    onChange={e => setNewProduct({...newProduct, price: Number(e.target.value)})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Initial Stock</label>
                  <Input 
                    type="number"
                    className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100"
                    value={newProduct.stockQuantity}
                    onChange={e => setNewProduct({...newProduct, stockQuantity: Number(e.target.value)})}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Category Tag</label>
                <Input 
                  placeholder="e.g. Precision Displays" 
                  className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  value={newProduct.category}
                  onChange={e => setNewProduct({...newProduct, category: e.target.value})}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Product Image</label>
                <ImageUpload 
                  value={newProduct.imageUrl || ''} 
                  onChange={(url) =>
                    setNewProduct({
                      ...newProduct,
                      imageUrl: url,
                      galleryImages: url
                        ? [{ id: 'main', url, altText: newProduct.name || 'Product image', sortOrder: 0, isMain: true }]
                        : [],
                    })
                  }
                  onRemove={() => setNewProduct({...newProduct, imageUrl: '', galleryImages: []})}
                />
              </div>
              <div className="flex flex-wrap gap-6 pt-2">
                <label className="flex items-center gap-3 text-sm font-bold cursor-pointer group text-slate-800 dark:text-slate-200">
                  <input 
                    type="checkbox" 
                    className="w-5 h-5 rounded-lg border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    checked={newProduct.isFeatured}
                    onChange={e => setNewProduct({...newProduct, isFeatured: e.target.checked})}
                  />
                  <span className="group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">Featured Item</span>
                </label>
                <label className="flex items-center gap-3 text-sm font-bold cursor-pointer group text-slate-800 dark:text-slate-200">
                  <input 
                    type="checkbox" 
                    className="w-5 h-5 rounded-lg border-slate-300 text-orange-600 focus:ring-orange-500"
                    checked={newProduct.isBestSeller}
                    onChange={e => setNewProduct({...newProduct, isBestSeller: e.target.checked})}
                  />
                  <span className="group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">Best Seller</span>
                </label>
              </div>
            </div>
            <DialogFooter className="shrink-0">
              <Button disabled={submitting} className="w-full h-14 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl flex items-center justify-center gap-2" onClick={handleAddProduct}>
                 {submitting ? <Loader2 className="h-5 w-5 animate-spin shrink-0" /> : 'Finalize Selection'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="w-[calc(100vw-1rem)] sm:w-full max-w-md rounded-3xl p-5 sm:p-8 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[90dvh] flex flex-col">
            <DialogHeader className="pr-8 shrink-0">
              <DialogTitle className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Edit System Asset</DialogTitle>
              <DialogDescription className="font-medium text-slate-500 dark:text-slate-400">Modify the parameters of this component.</DialogDescription>
            </DialogHeader>
            {editingProduct && (
              <div className="space-y-4 sm:space-y-5 py-3 sm:py-4 overflow-y-auto flex-1 min-h-0 pr-1">
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Product Name</label>
                  <Input 
                    className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    value={editingProduct.name}
                    onChange={e => setEditingProduct({...editingProduct, name: e.target.value})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Description</label>
                  <Input 
                    className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    value={editingProduct.description || ''}
                    onChange={e => setEditingProduct({...editingProduct, description: e.target.value})}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Unit Price (Rs.)</label>
                    <Input 
                      type="number"
                      className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-slate-100"
                      value={editingProduct.price}
                      onChange={e => setEditingProduct({...editingProduct, price: Number(e.target.value)})}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Discount Price (Optional)</label>
                    <Input 
                      type="number"
                      className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-slate-100"
                      value={editingProduct.discountPrice || 0}
                      onChange={e => setEditingProduct({...editingProduct, discountPrice: Number(e.target.value)})}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Category Tag</label>
                    <Input 
                      className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      value={editingProduct.category}
                      onChange={e => setEditingProduct({...editingProduct, category: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Stock Quantity</label>
                    <Input 
                      type="number"
                      className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100"
                      value={editingProduct.stockQuantity}
                      onChange={e => setEditingProduct({...editingProduct, stockQuantity: Number(e.target.value)})}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Product Image</label>
                  <ImageUpload 
                    value={editingProduct.imageUrl || ''} 
                    onChange={(url) =>
                      setEditingProduct((prev: any) => {
                        if (!prev) return prev;
                        const remaining = Array.isArray(prev.galleryImages)
                          ? prev.galleryImages
                              .filter((g: any) => g?.url && g.url !== url && !g.isMain)
                              .map((g: any, idx: number) => ({ ...g, isMain: false, sortOrder: idx + 1 }))
                          : [];
                        return {
                          ...prev,
                          imageUrl: url,
                          galleryImages: url
                            ? [{ id: 'main', url, altText: prev.name || 'Product image', sortOrder: 0, isMain: true }, ...remaining]
                            : remaining,
                        };
                      })
                    }
                    onRemove={() =>
                      setEditingProduct((prev: any) =>
                        prev ? { ...prev, imageUrl: '', galleryImages: [] } : prev
                      )
                    }
                  />
                </div>
                <div className="flex flex-wrap gap-6 pt-2">
                  <label className="flex items-center gap-3 text-sm font-bold cursor-pointer group text-slate-800 dark:text-slate-200">
                    <input 
                      type="checkbox" 
                      className="w-5 h-5 rounded-lg border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      checked={editingProduct.isFeatured}
                      onChange={e => setEditingProduct({...editingProduct, isFeatured: e.target.checked})}
                    />
                    <span className="group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">Featured Item</span>
                  </label>
                  <label className="flex items-center gap-3 text-sm font-bold cursor-pointer group text-slate-800 dark:text-slate-200">
                    <input 
                      type="checkbox" 
                      className="w-5 h-5 rounded-lg border-slate-300 text-orange-600 focus:ring-orange-500"
                      checked={editingProduct.isBestSeller}
                      onChange={e => setEditingProduct({...editingProduct, isBestSeller: e.target.checked})}
                    />
                    <span className="group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">Best Seller</span>
                  </label>
                </div>
              </div>
            )}
            <DialogFooter className="shrink-0">
              <Button disabled={submitting} className="w-full h-14 bg-black hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold rounded-2xl flex items-center justify-center gap-2" onClick={handleEditProduct}>
                 {submitting ? <Loader2 className="h-5 w-5 animate-spin shrink-0" /> : 'Update Inventory'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="rounded-3xl sm:rounded-[40px] border border-slate-200/70 dark:border-slate-800 shadow-2xl shadow-slate-200/50 dark:shadow-none overflow-hidden bg-white dark:bg-slate-900 min-w-0">
        <CardContent className="p-4 sm:p-8 lg:p-10 min-w-0">
          <div className="relative mb-6 sm:mb-8 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 shrink-0" />
            <Input 
              placeholder="Search components..." 
              className="pl-12 h-12 sm:h-14 rounded-2xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-slate-100 transition-all font-medium"
              value={searchTerm}
              onChange={e => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className="mts-table-scroll min-w-0 w-full rounded-2xl sm:rounded-[32px] border border-slate-100 dark:border-slate-800 overflow-hidden">
            <Table className={isCollapsed ? "min-w-[700px] lg:min-w-0" : "min-w-[760px] xl:min-w-0"}>
              <TableHeader className="bg-slate-50/50 dark:bg-slate-800/70">
                <TableRow className="hover:bg-transparent border-slate-100 dark:border-slate-800">
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400 dark:text-slate-400 px-4 lg:px-6 py-4">Product Identity</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400 dark:text-slate-400 px-4 lg:px-6 py-4">Classification</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400 dark:text-slate-400 px-4 lg:px-6 py-4">Unit Price</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400 dark:text-slate-400 px-4 lg:px-6 py-4">Availability</TableHead>
                  <TableHead className="font-black uppercase tracking-widest text-[10px] text-slate-400 dark:text-slate-400 px-4 lg:px-6 py-4">Strategic Badges</TableHead>
                  <TableHead className="w-[76px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12 text-slate-400 font-medium">
                      No products found matching your search.
                    </TableCell>
                  </TableRow>
                ) : paginatedProducts.map((p) => (
                  <TableRow key={p.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors border-slate-50 dark:border-slate-800/80">
                    <TableCell className="px-4 lg:px-6 py-4">
                      <div className="flex items-center space-x-3.5 min-w-0">
                        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 overflow-hidden shadow-sm border border-white dark:border-slate-700 shrink-0">
                          <SafeImage
                            src={p.imageUrl}
                            optimize={{ width: 160 }}
                            className="w-full h-full object-cover"
                            alt={p.name || ''}
                            fallback={
                              <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-slate-500">
                                <Package className="h-5 w-5" />
                              </div>
                            }
                          />
                        </div>
                        <Tooltip content={p.name} side="top" maxWidth={280}>
                          <span className="font-bold text-slate-900 dark:text-slate-100 break-words">{p.name}</span>
                        </Tooltip>
                      </div>
                    </TableCell>
                    <TableCell className="px-4 lg:px-6 py-4">
                      <Badge variant="outline" className="bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 font-bold tracking-tight rounded-lg px-3 py-1 whitespace-nowrap">
                        {p.category}
                      </Badge>
                    </TableCell>
                    <TableCell className="px-4 lg:px-6 py-4 whitespace-nowrap">
                      <div className="flex flex-col">
                        <span className="font-black font-mono text-slate-900 dark:text-white text-base lg:text-lg">{formatNPR(p.discountPrice || p.price)}</span>
                        {p.discountPrice && <span className="text-[10px] line-through text-slate-400 dark:text-slate-500 font-bold">{formatNPR(p.price)}</span>}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 lg:px-6 py-4 whitespace-nowrap">
                      <Badge className={cn(
                        "font-bold text-[10px] tracking-widest border-none px-3.5 py-1.5 rounded-full",
                        p.stockQuantity < 5 
                          ? "bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400" 
                          : p.stockQuantity < 20 
                            ? "bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400" 
                            : "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
                      )}>
                        {p.stockQuantity} UNITS
                      </Badge>
                    </TableCell>
                    <TableCell className="px-4 lg:px-6 py-4">
                      <div className="flex flex-wrap gap-1.5">
                        {p.isFeatured && <Badge className="bg-indigo-600 text-white border-none text-[10px] font-bold px-3 py-1 rounded-lg">FEATURED</Badge>}
                        {p.isBestSeller && <Badge className="bg-emerald-500 text-white border-none text-[10px] font-bold px-3 py-1 rounded-lg">BEST SELLER</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 lg:px-6 py-4">
                      <DropdownMenu>
                        <Tooltip content="Product actions" side="top">
                          <DropdownMenuTrigger
                            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-100 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 outline-none transition-colors shrink-0"
                            aria-label={`Actions for ${p.name}`}
                          >
                            <MoreVertical className="h-5 w-5 text-slate-400 shrink-0" />
                          </DropdownMenuTrigger>
                        </Tooltip>
                        <DropdownMenuContent align="end" className="rounded-2xl w-48 p-2">
                           <DropdownMenuItem className="rounded-xl font-bold py-3" onClick={() => {
                             setEditingProduct({...p});
                             setIsEditDialogOpen(true);
                           }}>
                             <Edit className="mr-3 h-5 w-5 shrink-0" /> Edit Asset
                           </DropdownMenuItem>
                           <DropdownMenuItem onClick={() => handleDeleteProduct(p.id)} className="rounded-xl font-bold py-3 text-rose-600 dark:text-rose-400">
                             <Trash2 className="mr-3 h-5 w-5 shrink-0" /> Delete Asset
                           </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <Pagination
            currentPage={productsMeta.page}
            totalItems={productsMeta.total}
            pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="product"
            itemsLabel="products"
            hideNavigationOnSinglePage
            className="mt-6"
          />
        </CardContent>
      </Card>
    </div>
  );
}

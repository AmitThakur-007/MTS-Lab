import React, { useState, useRef } from 'react';
import { Upload, X, Image as ImageIcon, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { SafeImage } from '@/components/common/SafeImage';

interface ImageUploadProps {
  value: string;
  onChange: (url: string) => void;
  onRemove: () => void;
  className?: string;
}

export function ImageUpload({ value, onChange, onRemove, className }: ImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error('File size too large. Max 5MB.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    setUploading(true);
    try {
      const response = await api.post('/upload', formData);
      onChange(response.url);
      toast.success('Image uploaded successfully');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    
    // Simulate input change
    const target = { files: [file] } as unknown as HTMLInputElement;
    handleFileChange({ target } as React.ChangeEvent<HTMLInputElement>);
  };

  return (
    <div className={cn("space-y-4 w-full", className)}>
      <div 
        onClick={() => !value && !uploading && fileInputRef.current?.click()}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          "relative min-h-[200px] rounded-2xl border-2 border-dashed transition-all flex flex-col items-center justify-center p-6 cursor-pointer overflow-hidden",
          value
            ? "mts-surface-card border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            : "mts-surface-secondary border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500",
          uploading && "opacity-60 cursor-not-allowed"
        )}
      >
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileChange} 
          className="hidden" 
          accept="image/*"
        />

        {uploading ? (
          <div role="status" aria-label="Uploading profile image" className="flex flex-col items-center gap-2">
            <Loader2 className="h-9 w-9 animate-spin text-indigo-500 dark:text-indigo-400" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Uploading to Cloud...</p>
          </div>
        ) : value ? (
          <div className="relative w-full h-full group">
            <SafeImage
              src={value}
              alt="Preview"
              optimize={{ width: 640 }}
              className="w-full max-h-[300px] object-contain rounded-xl"
              fallback={
                <div className="w-full min-h-[160px] rounded-xl bg-slate-100 dark:bg-slate-800/80 flex flex-col items-center justify-center gap-2 p-4 text-slate-500 dark:text-slate-400">
                  <ImageIcon className="h-8 w-8 opacity-60" />
                  <p className="text-xs font-semibold">Preview unavailable — hover to replace or remove</p>
                </div>
              }
            />
            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-wrap items-center justify-center gap-3 p-3">
              <Button 
                type="button"
                variant="secondary" 
                size="sm" 
                className="font-bold rounded-xl min-h-[40px]"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                Change Image
              </Button>
              <Button 
                type="button"
                variant="destructive" 
                size="sm" 
                className="font-bold rounded-xl min-h-[40px]"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
              >
                <X className="h-4 w-4 mr-1" /> Remove
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <div className="mts-surface-card w-16 h-16 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 shadow-sm flex items-center justify-center">
              <Upload className="h-8 w-8 text-indigo-500 dark:text-indigo-400" />
            </div>
            <div className="text-center">
              <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">Click or Drag &amp; Drop</p>
              <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">JPG, PNG or WEBP (Max 5MB)</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

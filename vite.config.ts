import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function isPrivilegedSupabaseKeyValue(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('sb_secret_')) return true;
  if (trimmed.startsWith('sb_')) return false;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf-8'));
    return payload?.role === ['service', 'role'].join('_');
  } catch {
    return false;
  }
}

function rejectSecretKeysInViteEnv(mode: string): Plugin {
  return {
    name: 'reject-secret-keys-in-vite-env',
    configResolved() {
      const merged = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
      const offenders = Object.entries(merged)
        .filter(([k, v]) => k.startsWith('VITE_') && typeof v === 'string' && isPrivilegedSupabaseKeyValue(v))
        .map(([k]) => k);
      if (offenders.length > 0) {
        throw new Error(
          `Security build error: privileged Supabase secret key detected in client-exposed env var(s): ${offenders.join(', ')}`
        );
      }
    },
  };
}

function getNodeModulePackageName(id: string): string | null {
  const normalized = id.replace(/\\/g, '/');
  const marker = '/node_modules/';
  const idx = normalized.lastIndexOf(marker);
  if (idx === -1) return null;
  const rest = normalized.slice(idx + marker.length);
  if (rest.startsWith('@')) {
    const parts = rest.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
  }
  return rest.split('/')[0] || null;
}

export default defineConfig(({ mode }) => {
  return {
    plugins: [rejectSecretKeysInViteEnv(mode), react(), tailwindcss()],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/src/components/common/ErrorState')) {
              return 'ui-feedback';
            }
            const pkg = getNodeModulePackageName(id);
            if (!pkg) return;

            if (pkg === 'react' || pkg === 'react-dom' || pkg === 'scheduler') {
              return 'vendor-react';
            }
            if (pkg === 'react-router' || pkg === 'react-router-dom') {
              return 'vendor-router';
            }
            if (pkg === 'lucide-react') {
              return 'vendor-lucide';
            }
            if (pkg === 'date-fns') {
              return 'vendor-datefns';
            }
            if (pkg === 'recharts' || pkg.startsWith('d3-') || pkg.startsWith('victory-')) {
              return 'vendor-charts';
            }
            if (pkg === 'jspdf' || pkg === 'jspdf-autotable' || pkg === 'html2canvas' || pkg === 'canvg') {
              return 'vendor-pdf';
            }
            if (pkg === 'motion' || pkg === 'framer-motion' || pkg === 'motion-dom' || pkg === 'motion-utils') {
              return 'vendor-motion';
            }
            if (pkg.startsWith('@supabase/')) {
              return 'vendor-supabase';
            }
            if (pkg.startsWith('@tanstack/')) {
              return 'vendor-table';
            }
            if (
              pkg.startsWith('@radix-ui/') ||
              pkg.startsWith('@base-ui/') ||
              pkg.startsWith('@floating-ui/') ||
              pkg === 'sonner'
            ) {
              return 'vendor-ui';
            }
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useRepairCache } from './repairCache';
import { useDashboardCache } from './dashboardCache';
import { sanitizeSafeMediaUrl } from '../lib/urlValidation';

function sanitizeAuthUser<T extends { profileImage?: string }>(u: T): T {
  if (!u || typeof u !== 'object') return u;
  const rawImg = u.profileImage;
  if (rawImg === undefined) return u;
  const safeImg = rawImg ? sanitizeSafeMediaUrl(rawImg) : null;
  return {
    ...u,
    profileImage: safeImg || undefined,
  };
}

interface User {
  id: string;
  email: string;
  name: string;
  username?: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'LEAD_TECHNICIAN' | 'TECHNICIAN' | 'TECHNICAL_ASSISTANT' | 'RECEPTIONIST' | 'INVENTORY_MANAGER' | 'ACCOUNTANT' | 'CUSTOMER' | string;
  branchId?: string;
  profileImage?: string;
  phoneNumber?: string;
  department?: string;
  address?: string;
}

interface AuthState {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  hasHydrated: boolean;
  setHasHydrated: (hasHydrated: boolean) => void;
  setAuth: (user: User, token: string, refreshToken?: string | null) => void;
  updateUser: (user: Partial<User>) => void;
  setToken: (token: string | null) => void;
  setRefreshToken: (refreshToken: string | null) => void;
  logout: () => void;
}

const sessionResetHandlers = new Set<() => void>();

export function registerSessionResetHandler(handler: () => void): () => void {
  sessionResetHandlers.add(handler);
  return () => {
    sessionResetHandlers.delete(handler);
  };
}

function flushAllUserCaches() {
  try {
    useRepairCache.getState().clear();
    useDashboardCache.getState().clearAll();
  } catch {}
  sessionResetHandlers.forEach((handler) => {
    try {
      handler();
    } catch {}
  });
}

function notifyAuthStateChanged() {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('mts-auth-changed'));
    } catch {}
  }
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      refreshToken: null,
      hasHydrated: false,
      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
      setAuth: (user, token, refreshToken) => {
        const sanitizedUser = sanitizeAuthUser(user);
        const previousUserId = get().user?.id;
        if (previousUserId && sanitizedUser?.id && previousUserId !== sanitizedUser.id) {
          flushAllUserCaches();
        }
        try {
          localStorage.setItem('mts_last_activity', String(Date.now()));
        } catch {}
        set((state) => ({
          user: sanitizedUser,
          token,
          refreshToken: refreshToken !== undefined ? refreshToken : state.refreshToken,
        }));
        notifyAuthStateChanged();
      },
      updateUser: (partialUser) =>
        set((state) => ({
          user: state.user ? sanitizeAuthUser({ ...state.user, ...partialUser }) : null,
        })),
      setToken: (token) => {
        set({ token });
        notifyAuthStateChanged();
      },
      setRefreshToken: (refreshToken) => set({ refreshToken }),
      logout: () => {
        try {
          localStorage.removeItem('mts_last_activity');
          localStorage.removeItem('token');
          localStorage.removeItem('auth_token');
        } catch {}
        flushAllUserCaches();
        set({ user: null, token: null, refreshToken: null });
        notifyAuthStateChanged();
      },
    }),
    {
      name: 'mts-auth-storage',
      // Persist only non-sensitive user UI profile state; keep JWTs strictly in memory
      partialize: (state) => ({
        user: state.user,
      }),
      onRehydrateStorage: () => (state) => {
        try {
          localStorage.removeItem('token');
          localStorage.removeItem('auth_token');
          const rawStored = localStorage.getItem('mts-auth-storage');
          if (rawStored) {
            const parsed = JSON.parse(rawStored);
            if (parsed?.state && ('token' in parsed.state || 'refreshToken' in parsed.state)) {
              delete parsed.state.token;
              delete parsed.state.refreshToken;
              localStorage.setItem('mts-auth-storage', JSON.stringify(parsed));
            }
          }
        } catch {}
        if (state?.user) {
          state.updateUser({ profileImage: state.user.profileImage });
        }
        state?.setHasHydrated(true);
      },
    }
  )
);

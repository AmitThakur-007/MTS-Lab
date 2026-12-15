import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useRepairCache } from './repairCache';
import { useDashboardCache } from './dashboardCache';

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
        const previousUserId = get().user?.id;
        if (previousUserId && user?.id && previousUserId !== user.id) {
          flushAllUserCaches();
        }
        try {
          localStorage.setItem('mts_last_activity', String(Date.now()));
        } catch {}
        set((state) => ({
          user,
          token,
          refreshToken: refreshToken !== undefined ? refreshToken : state.refreshToken,
        }));
        notifyAuthStateChanged();
      },
      updateUser: (partialUser) =>
        set((state) => ({
          user: state.user ? { ...state.user, ...partialUser } : null,
        })),
      setToken: (token) => {
        set({ token });
        notifyAuthStateChanged();
      },
      setRefreshToken: (refreshToken) => set({ refreshToken }),
      logout: () => {
        try {
          localStorage.removeItem('mts_last_activity');
        } catch {}
        flushAllUserCaches();
        set({ user: null, token: null, refreshToken: null });
        notifyAuthStateChanged();
      },
    }),
    {
      name: 'mts-auth-storage',
      partialize: (state) => ({
        user: state.user,
        token: state.token,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

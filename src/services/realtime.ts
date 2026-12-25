import { useEffect, useState, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { getDeviceIdentifier } from '@/lib/device';

export interface RealtimeEvent {
  entity: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'SYNC';
  id?: string;
  data?: any;
  timestamp: number;
}

type Listener = (event: RealtimeEvent) => void;

class RealtimeService {
  private listeners: Map<string, Set<Listener>> = new Map();
  private globalListeners: Set<Listener> = new Set();
  private statusListeners: Set<(status: 'connected' | 'connecting' | 'disconnected') => void> = new Set();
  private currentStatus: 'connected' | 'connecting' | 'disconnected' = 'disconnected';
  private supabaseConnected = false;
  private healthCheckInterval: any = null;
  private supabaseChannel: any = null;
  private authorizedChannels: Map<string, any> = new Map();
  private isConnecting = false;
  private lastEventTimestamp = Date.now();

  constructor() {
    if (typeof window !== 'undefined') {
      this.initNetworkListeners();
      this.initAuthListeners();
      this.initSupabaseRealtimeListeners();
      this.startHealthCheck();
    }
  }

  private updateAggregateStatus() {
    if (this.supabaseConnected) {
      this.setStatus('connected');
    } else {
      this.setStatus('connecting');
    }
  }

  private initAuthListeners() {
    if (typeof window === 'undefined') return;
    window.addEventListener('mts-auth-changed', () => {
      this.syncAuthorizedChannels();
      this.syncMissedEvents();
    });
  }

  /**
   * Replay any events missed while offline or disconnected
   */
  private async syncMissedEvents() {
    try {
      const token = this.getAuthToken();
      const deviceId = token ? getDeviceIdentifier() : null;
      const endpoint = token
        ? `/api/events/recent?since=${this.lastEventTimestamp}`
        : `/api/events/public-recent?since=${this.lastEventTimestamp}`;
      const res = await fetch(endpoint, {
        headers: token
          ? {
              Authorization: `Bearer ${token}`,
              ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
            }
          : undefined,
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        if (json && Array.isArray(json.events) && json.events.length > 0) {
          for (const ev of json.events) {
            this.handleIncomingEvent(ev);
          }
        }
      }
    } catch (_) {}
  }

  private async syncAuthorizedChannels() {
    try {
      if (!supabase) return;
      const token = this.getAuthToken();
      if (!token) {
        for (const [, ch] of this.authorizedChannels.entries()) {
          try { ch.unsubscribe(); } catch (_) {}
        }
        this.authorizedChannels.clear();
        return;
      }

      const deviceId = getDeviceIdentifier();
      const res = await fetch('/api/events/channels', {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
        },
        credentials: 'include',
      });
      if (!res.ok) return;
      const json = await res.json();
      const desiredChannels = new Set<string>(
        (Array.isArray(json?.channels) ? json.channels : []).filter(
          (c: unknown) => typeof c === 'string' && c !== 'mts_app_db_changes'
        )
      );

      for (const [name, ch] of this.authorizedChannels.entries()) {
        if (!desiredChannels.has(name)) {
          try { ch.unsubscribe(); } catch (_) {}
          this.authorizedChannels.delete(name);
        }
      }

      for (const name of desiredChannels) {
        if (this.authorizedChannels.has(name)) continue;
        const ch = supabase.channel(name, {
          config: {
            private: true,
            broadcast: { self: false },
          },
        });
        ch.on('broadcast', { event: 'db_event' }, ({ payload }: { payload: any }) => {
          if (payload && payload.entity) {
            this.handleIncomingEvent(payload);
          }
        }).subscribe();
        this.authorizedChannels.set(name, ch);
      }
    } catch (_) {}
  }

  private initSupabaseRealtimeListeners() {
    try {
      if (!supabase) return;
      if (this.supabaseChannel) return;

      this.isConnecting = true;
      this.setStatus('connecting');

      // Public catalog/theme channel only (private/staff/admin entities use authorized channels)
      this.supabaseChannel = supabase.channel('mts_app_db_changes', {
        config: {
          private: true,
          broadcast: { self: false },
        },
      });

      this.supabaseChannel
        .on('broadcast', { event: 'db_event' }, ({ payload }: { payload: any }) => {
          if (payload && payload.entity) {
            this.handleIncomingEvent(payload);
          }
        })
        .subscribe((status: string) => {
          this.isConnecting = false;
          if (status === 'SUBSCRIBED') {
            this.supabaseConnected = true;
            this.updateAggregateStatus();
            this.syncAuthorizedChannels();
            this.syncMissedEvents();
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
            this.supabaseConnected = false;
            this.updateAggregateStatus();
          }
        });
    } catch (e) {
      this.isConnecting = false;
      console.warn('[REALTIME] Supabase Realtime listeners initialization error:', e);
    }
  }

  private getAuthToken(): string | null {
    try {
      return useAuthStore.getState().token || null;
    } catch {
      return null;
    }
  }

  private normalizeEntity(entity: string): string {
    return (entity || '').toLowerCase().replace(/[-_\s]/g, '');
  }

  private getEntityAliases(normalized: string): string[] {
    const aliases = [normalized];
    if (normalized.startsWith('repairdamage') || normalized.startsWith('repairrelateddamage')) {
      aliases.push('repairdamage', 'repairrelateddamage', 'repair_damage', 'repair-damage', 'damage');
    } else if (normalized.startsWith('repairprice') || normalized.startsWith('repair_price')) {
      aliases.push('repairprice', 'repairprices', 'repair_price', 'price', 'prices');
    } else if (normalized.startsWith('repairtransfer')) {
      aliases.push('repairtransfer', 'repairtransferrequest', 'repair_transfer', 'repair', 'repairs');
    } else if (normalized.startsWith('repair')) {
      aliases.push('repair', 'repairs', 'repairlog', 'techniciannote');
    } else if (normalized === 'user' || normalized === 'users' || normalized === 'staff') {
      aliases.push('user', 'users', 'staff', 'session');
    } else if (normalized.startsWith('inventory')) {
      aliases.push('inventory', 'inventoryitem', 'inventorytransaction', 'inventoryfolder', 'inventorycategory');
    } else if (normalized.startsWith('attendance')) {
      aliases.push('attendance', 'attendancerecord', 'attendanceauditlog');
    } else if (normalized.startsWith('courier')) {
      aliases.push('courier', 'couriers');
    } else if (normalized.startsWith('battery') || normalized.startsWith('warranty')) {
      aliases.push('batterywarranty', 'warranty', 'battery');
    } else if (normalized.startsWith('customer')) {
      aliases.push('customer', 'customers');
    } else if (normalized.startsWith('homeslide') || normalized.startsWith('slide')) {
      aliases.push('homeslide', 'slide', 'slides');
    } else if (
      normalized.startsWith('promotionalbanner') ||
      normalized.startsWith('bannercategory') ||
      normalized.startsWith('slideshowsettings')
    ) {
      aliases.push(
        'promotionalbanner',
        'promotionalbanners',
        'promotional_banner',
        'bannercategory',
        'slideshowsettings',
        'slidescms'
      );
    } else if (normalized.startsWith('accessrequest')) {
      aliases.push('accessrequest', 'accessrequests');
    } else if (normalized.startsWith('notification')) {
      aliases.push('notification', 'notifications');
    } else if (normalized === 'shopmedia') {
      aliases.push('shopmedia', 'shop');
    } else if (normalized.startsWith('shopbanner')) {
      aliases.push('shopbanner', 'shopbanners', 'shop');
    } else if (normalized.startsWith('shopenquir')) {
      aliases.push('shopenquiry', 'shopenquiries', 'shop');
    } else if (normalized === 'shopsettings' || normalized === 'shopredirect') {
      aliases.push(normalized, 'shop');
    } else if (
      normalized.startsWith('shop') ||
      normalized === 'product' ||
      normalized === 'products'
    ) {
      aliases.push('shopproduct', 'shopcategory', 'product', 'products', 'shop');
    }
    return Array.from(new Set(aliases.map(a => this.normalizeEntity(a))));
  }

  private startHealthCheck() {
    if (this.healthCheckInterval) clearInterval(this.healthCheckInterval);
    // Silent connection health monitor — does NOT emit fake data events to listeners
    this.healthCheckInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (this.currentStatus === 'disconnected' && !this.isConnecting) {
          this.connect();
        }
      }
    }, 45000);
  }

  public getStatus() {
    return this.currentStatus;
  }

  private setStatus(status: 'connected' | 'connecting' | 'disconnected') {
    if (this.currentStatus !== status) {
      this.currentStatus = status;
      this.statusListeners.forEach((listener) => {
        try { listener(status); } catch (e) { }
      });
    }
  }

  public onStatusChange(listener: (status: 'connected' | 'connecting' | 'disconnected') => void) {
    this.statusListeners.add(listener);
    listener(this.currentStatus);
    return () => { this.statusListeners.delete(listener); };
  }

  public connect() {
    if (typeof window === 'undefined' || this.isConnecting) return;
    if (this.supabaseConnected && this.supabaseChannel) {
      this.setStatus('connected');
      return;
    }
    this.initSupabaseRealtimeListeners();
  }

  public disconnect() {
    if (this.supabaseChannel) {
      try {
        this.supabaseChannel.unsubscribe();
      } catch (_) {}
      this.supabaseChannel = null;
    }
    for (const [, ch] of this.authorizedChannels.entries()) {
      try {
        ch.unsubscribe();
      } catch (_) {}
    }
    this.authorizedChannels.clear();
    this.supabaseConnected = false;
    this.setStatus('disconnected');
  }

  private initNetworkListeners() {
    window.addEventListener('online', () => {
      this.connect();
    });

    window.addEventListener('offline', () => {
      this.setStatus('disconnected');
    });
  }

  private handleIncomingEvent(event: RealtimeEvent) {
    if (!event || !event.entity) return;

    const incomingRaw = (event.entity || '').toLowerCase();
    const incomingNormalized = this.normalizeEntity(incomingRaw);

    // Ignore internal heartbeat/focus events from triggering data updates
    if (incomingNormalized === 'heartbeat' || incomingNormalized === 'globalfocus' || incomingNormalized === 'ping') {
      return;
    }

    if (event.timestamp) {
      this.lastEventTimestamp = Math.max(this.lastEventTimestamp, event.timestamp);
    }

    // Synchronously invalidate matching API query caches before notifying listeners
    try {
      api.invalidate(incomingRaw);
      api.invalidate('/dashboard');
      if (incomingNormalized.startsWith('repairtransfer')) {
        api.invalidate('/repair-transfers');
        api.invalidate('/technician-manager');
        api.invalidate('/repairs');
        api.invalidate('/couriers');
      } else if (incomingNormalized.startsWith('repair')) {
        api.invalidate('/repairs');
        api.invalidate('/couriers');
        api.invalidate('/technician-manager');
      } else if (incomingNormalized.startsWith('courier')) {
        api.invalidate('/couriers');
        api.invalidate('/courier');
        api.invalidate('/repairs');
      } else if (incomingNormalized.startsWith('accessrequest')) {
        api.invalidate('/access-requests');
        api.invalidate('/security');
      } else if (incomingNormalized.startsWith('attendance')) {
        api.invalidate('/attendance');
      } else if (incomingNormalized.startsWith('notification')) {
        api.invalidate('/notifications');
      } else if (incomingNormalized === 'user' || incomingNormalized === 'users' || incomingNormalized === 'staff') {
        api.invalidate('/users');
        api.invalidate('/security');
        api.invalidate('/attendance');
      } else if (incomingNormalized === 'shopmedia') {
        api.invalidate('/shop/media');
        api.invalidate('/shop/overview');
      } else if (incomingNormalized.startsWith('shop') || incomingNormalized.startsWith('product')) {
        api.invalidate('/shop');
        api.invalidate('/public/shop');
        api.invalidate('/products');
        api.invalidate('/public/products');
      } else if (
        incomingNormalized.startsWith('promotionalbanner') ||
        incomingNormalized.startsWith('bannercategory') ||
        incomingNormalized.startsWith('slideshowsettings')
      ) {
        api.invalidate('/public/promotional-banners');
        api.invalidate('/admin/slides-cms');
        api.invalidate('/slides-cms');
      }
    } catch (_) {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('mts-realtime-update', { detail: event }));
    }

    const matchedAliases = this.getEntityAliases(incomingNormalized);
    const notifiedListeners = new Set<Listener>();

    // Notify listeners subscribed to this specific entity or its aliases
    matchedAliases.forEach((alias) => {
      const entitySet = this.listeners.get(alias);
      if (entitySet) {
        entitySet.forEach((listener) => {
          if (!notifiedListeners.has(listener)) {
            notifiedListeners.add(listener);
            try { listener(event); } catch (err) { console.warn('[REALTIME LISTENER ERROR]', err); }
          }
        });
      }
    });

    // Notify wildcard listeners
    const wildcardSet = this.listeners.get('*');
    if (wildcardSet) {
      wildcardSet.forEach((listener) => {
        if (!notifiedListeners.has(listener)) {
          notifiedListeners.add(listener);
          try { listener(event); } catch (err) { console.warn('[REALTIME LISTENER ERROR]', err); }
        }
      });
    }

    // Global listeners
    this.globalListeners.forEach((listener) => {
      if (!notifiedListeners.has(listener)) {
        notifiedListeners.add(listener);
        try { listener(event); } catch (err) { console.warn('[REALTIME LISTENER ERROR]', err); }
      }
    });
  }

  public subscribe(entities: string | string[], callback: Listener): () => void {
    const list = Array.isArray(entities) ? entities : [entities];
    const normalizedList = list.map((e) => this.normalizeEntity(e));

    normalizedList.forEach((entity) => {
      if (!this.listeners.has(entity)) {
        this.listeners.set(entity, new Set());
      }
      this.listeners.get(entity)!.add(callback);
    });

    return () => {
      normalizedList.forEach((entity) => {
        const set = this.listeners.get(entity);
        if (set) {
          set.delete(callback);
          if (set.size === 0) this.listeners.delete(entity);
        }
      });
    };
  }

  public subscribeAll(callback: Listener): () => void {
    this.globalListeners.add(callback);
    return () => { this.globalListeners.delete(callback); };
  }
}

export const realtimeService = new RealtimeService();

export function useRealtimeSync(
  entities: string | string[],
  onEventOrRefetch?: (event: RealtimeEvent) => void,
  options: { enabled?: boolean } = {}
) {
  const { enabled = true } = options;
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'connecting' | 'disconnected'>(
    realtimeService.getStatus()
  );
  const callbackRef = useRef(onEventOrRefetch);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isTabVisibleRef = useRef(typeof document !== 'undefined' ? document.visibilityState === 'visible' : true);
  const pendingEventRef = useRef<RealtimeEvent | null>(null);

  useEffect(() => {
    callbackRef.current = onEventOrRefetch;
  }, [onEventOrRefetch]);

  // Tab visibility listener — defer refetches when tab is in background
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      const isVisible = document.visibilityState === 'visible';
      isTabVisibleRef.current = isVisible;
      if (isVisible && pendingEventRef.current && callbackRef.current) {
        const evt = pendingEventRef.current;
        pendingEventRef.current = null;
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(() => {
          if (callbackRef.current) callbackRef.current(evt);
        }, 150);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const entityKey = Array.isArray(entities) ? entities.slice().sort().join(',') : String(entities);

  useEffect(() => {
    if (!enabled) return;

    const unsubscribeStatus = realtimeService.onStatusChange((newStatus) => {
      setConnectionStatus(prev => (prev !== newStatus ? newStatus : prev));
    });

    const unsubscribeEvents = realtimeService.subscribe(entities, (event) => {
      if (!callbackRef.current) return;

      // When tab is hidden in background, stash event and do not fire expensive API fetches
      if (!isTabVisibleRef.current) {
        pendingEventRef.current = event;
        return;
      }

      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        if (callbackRef.current) callbackRef.current(event);
      }, 300);
    });

    return () => {
      unsubscribeStatus();
      unsubscribeEvents();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [entityKey, enabled]);

  return { connectionStatus };
}
import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';

const STORAGE_KEY_URL = 'chess_supabase_url';
const STORAGE_KEY_ANON = 'chess_supabase_anon';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function getSupabaseConfig(): SupabaseConfig {
  const envUrl = import.meta.env.VITE_SUPABASE_URL || '';
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

  const storedUrl = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_URL) || '' : '';
  const storedKey = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_ANON) || '' : '';

  return {
    url: storedUrl || envUrl,
    anonKey: storedKey || envKey,
  };
}

export function saveSupabaseConfig(url: string, anonKey: string): void {
  if (typeof window !== 'undefined') {
    if (url) localStorage.setItem(STORAGE_KEY_URL, url.trim());
    else localStorage.removeItem(STORAGE_KEY_URL);

    if (anonKey) localStorage.setItem(STORAGE_KEY_ANON, anonKey.trim());
    else localStorage.removeItem(STORAGE_KEY_ANON);

    cachedClient = null;
  }
}

export function isSupabaseConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(
    cfg.url &&
    cfg.url.startsWith('http') &&
    cfg.anonKey &&
    !cfg.url.includes('placeholder')
  );
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;

  const cfg = getSupabaseConfig();
  if (!isSupabaseConfigured()) return null;

  try {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
    return cachedClient;
  } catch (err) {
    console.error('Failed to initialize Supabase client:', err);
    return null;
  }
}

/**
 * Universal Multiplayer Channel interface.
 * Connects to Supabase Realtime Broadcast if Supabase is configured,
 * or gracefully falls back to browser BroadcastChannel for local 2-tab testing.
 */
export interface IMultiplayerChannel {
  send(event: string, payload: unknown): Promise<void>;
  on(event: string, handler: (payload: any) => void): void;
  leave(): void;
  mode: 'supabase' | 'local';
}

export function createMultiplayerChannel(roomCode: string): IMultiplayerChannel {
  const client = getSupabaseClient();
  const channelName = `chess-room-${roomCode}`;

  if (client) {
    // Supabase Realtime Broadcast Channel
    const channel: RealtimeChannel = client.channel(channelName, {
      config: {
        broadcast: { self: false },
      },
    });

    const handlers: { event: string; fn: (payload: any) => void }[] = [];

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        console.log(`[Supabase Realtime] Subscribed to room ${roomCode}`);
      }
    });

    return {
      mode: 'supabase',
      async send(event: string, payload: unknown) {
        await channel.send({
          type: 'broadcast',
          event,
          payload,
        });
      },
      on(event: string, handler: (payload: any) => void) {
        handlers.push({ event, fn: handler });
        channel.on('broadcast', { event }, (msg) => {
          handler(msg.payload);
        });
      },
      leave() {
        client.removeChannel(channel);
      },
    };
  }

  // Graceful Local Multi-tab Fallback using browser BroadcastChannel
  console.log(`[Local Fallback] Using browser BroadcastChannel for room ${roomCode}`);
  const bc = typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel(channelName)
    : null;

  const listeners: Record<string, ((payload: any) => void)[]> = {};

  if (bc) {
    bc.onmessage = (msg: MessageEvent) => {
      const { event, payload } = msg.data || {};
      if (event && listeners[event]) {
        listeners[event].forEach((fn) => fn(payload));
      }
    };
  }

  return {
    mode: 'local',
    async send(event: string, payload: unknown) {
      if (bc) {
        bc.postMessage({ event, payload });
      }
    },
    on(event: string, handler: (payload: any) => void) {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(handler);
    },
    leave() {
      if (bc) bc.close();
    },
  };
}

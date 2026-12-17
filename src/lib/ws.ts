import { API_BASE, ensureFreshAccessToken, getAccessToken } from './api';
import type { RealtimeEnvelope } from '../types/api';

export interface WsSubscription {
  send: (payload: unknown) => void;
  close: () => void;
}

export interface UnwrappedRealtimeEvent {
  type: string;
  data: Record<string, unknown>;
  envelope?: RealtimeEnvelope;
}

export function unwrapRealtimeEvent(raw: unknown): UnwrappedRealtimeEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (
    obj.event &&
    typeof obj.event === 'object' &&
    typeof (obj.event as Record<string, unknown>).type === 'string'
  ) {
    const evt = obj.event as { type: string; data?: Record<string, unknown> };
    return {
      type: evt.type,
      data: (evt.data && typeof evt.data === 'object' ? evt.data : {}) as Record<string, unknown>,
      envelope: obj as unknown as RealtimeEnvelope,
    };
  }

  if (typeof obj.type === 'string') {
    const data =
      obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;
    return {
      type: obj.type,
      data,
    };
  }

  return null;
}

export function buildWsUrl(path: string, since?: string | null): string {
  const base = API_BASE.replace(/^http/, 'ws');
  const token = getAccessToken();
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  if (since) params.set('since', since);
  const query = params.toString();
  if (!query) return `${base}${path}`;
  const sep = path.includes('?') ? '&' : '?';
  return `${base}${path}${sep}${query}`;
}

export function connectWebSocket(
  path: string,
  handlers: {
    onMessage: (data: unknown) => void;
    onOpen?: () => void;
    onClose?: () => void;
    onError?: (err: string) => void;
    heartbeatMs?: number;
  }
): WsSubscription {
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: number | null = null;
  let heartbeatTimer: number | null = null;
  let lastEventId: string | null = null;
  let attempt = 0;

  const stopHeartbeat = () => {
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };

  const connect = async () => {
    if (closedByCaller) return;
    await ensureFreshAccessToken().catch(() => null);
    if (closedByCaller) return;
    try {
      ws = new WebSocket(buildWsUrl(path, lastEventId));
    } catch {
      handlers.onError?.('Unable to open WebSocket connection.');
      return;
    }

    ws.onopen = () => {
      attempt = 0;
      stopHeartbeat();
      const interval = handlers.heartbeatMs ?? 20000;
      if (interval > 0) {
        heartbeatTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, interval);
      }
      handlers.onOpen?.();
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data as string);
        if (parsed && typeof parsed === 'object' && typeof (parsed as { id?: unknown }).id === 'string') {
          lastEventId = (parsed as { id: string }).id;
        }
        handlers.onMessage(parsed);
      } catch {
        handlers.onMessage(event.data);
      }
    };

    ws.onerror = () => {
      handlers.onError?.('Real-time connection interrupted.');
    };

    ws.onclose = () => {
      stopHeartbeat();
      handlers.onClose?.();
      if (!closedByCaller && attempt < 6) {
        const delay = Math.min(10000, 800 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(() => void connect(), delay);
      }
    };
  };

  void connect();

  return {
    send: (payload: unknown) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
      }
    },
    close: () => {
      closedByCaller = true;
      stopHeartbeat();
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws) {
        ws.close();
        ws = null;
      }
    },
  };
}

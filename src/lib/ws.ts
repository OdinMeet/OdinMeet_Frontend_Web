import { API_BASE, getAccessToken } from './api';

export interface WsSubscription {
  send: (payload: unknown) => void;
  close: () => void;
}

export function buildWsUrl(path: string): string {
  const base = API_BASE.replace(/^http/, 'ws');
  const token = getAccessToken();
  const sep = path.includes('?') ? '&' : '?';
  return token ? `${base}${path}${sep}token=${encodeURIComponent(token)}` : `${base}${path}`;
}

export function connectWebSocket(
  path: string,
  handlers: {
    onMessage: (data: unknown) => void;
    onOpen?: () => void;
    onClose?: () => void;
    onError?: (err: string) => void;
  }
): WsSubscription {
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: number | null = null;
  let attempt = 0;

  const connect = () => {
    if (closedByCaller) return;
    try {
      ws = new WebSocket(buildWsUrl(path));
    } catch {
      handlers.onError?.('Unable to open WebSocket connection.');
      return;
    }

    ws.onopen = () => {
      attempt = 0;
      handlers.onOpen?.();
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data as string);
        handlers.onMessage(parsed);
      } catch {
        handlers.onMessage(event.data);
      }
    };

    ws.onerror = () => {
      handlers.onError?.('Real-time connection interrupted.');
    };

    ws.onclose = () => {
      handlers.onClose?.();
      if (!closedByCaller && attempt < 5) {
        const delay = Math.min(8000, 800 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      }
    };
  };

  connect();

  return {
    send: (payload: unknown) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
      }
    },
    close: () => {
      closedByCaller = true;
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

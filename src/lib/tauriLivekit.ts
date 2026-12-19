export interface NativeParticipantInfo {
  identity: string;
  name: string;
  is_local: boolean;
  is_mic_muted?: boolean;
  is_cam_muted?: boolean;
}

export interface NativeVideoFrameEvent {
  participant_identity: string;
  source: string;
  width: number;
  height: number;
  rgba_b64: string;
}

interface TauriGlobal {
  core?: {
    invoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  };
  event?: {
    listen<T = unknown>(
      event: string,
      handler: (ev: { payload: T }) => void
    ): Promise<() => void>;
  };
}

function getTauriGlobal(): TauriGlobal | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __TAURI__?: TauriGlobal };
  return w.__TAURI__?.core?.invoke ? w.__TAURI__ : null;
}

export function isTauriDesktop(): boolean {
  return Boolean(getTauriGlobal());
}

export function isBrowserWebRtcSupported(): boolean {
  if (typeof RTCPeerConnection === 'undefined') return false;
  const proto = RTCPeerConnection.prototype as unknown as Record<string, unknown>;
  return typeof RTCRtpTransceiver !== 'undefined' || typeof proto?.addTrack === 'function';
}

export function shouldUseNativeLiveKit(): boolean {
  return isTauriDesktop() && !isBrowserWebRtcSupported();
}

export async function tauriInvoke<T = unknown>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T> {
  const t = getTauriGlobal();
  if (!t?.core) {
    throw new Error('Tauri runtime is unavailable.');
  }
  return t.core.invoke<T>(cmd, args);
}

export async function tauriListen<T = unknown>(
  event: string,
  handler: (payload: T) => void
): Promise<() => void> {
  const t = getTauriGlobal();
  if (!t?.event) {
    return () => {};
  }
  return t.event.listen<T>(event, (ev) => handler(ev.payload));
}

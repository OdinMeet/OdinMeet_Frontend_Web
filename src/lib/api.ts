import type {
  AdminActionAck,
  AdminConversationView,
  AdminOverviewStats,
  AdminUserView,
  AdminWorkspaceView,
  ApiErrorBody,
  Attachment,
  AuditLog,
  AuthTokenResponse,
  BackgroundResponse,
  BackgroundSpec,
  BreakoutAssignment,
  BreakoutBroadcastResponse,
  BreakoutRecallResponse,
  BreakoutRoom,
  CalendarAuthorizeResponse,
  CalendarConnection,
  CalendarSyncResultItem,
  CallInvite,
  ChatMessage,
  Conversation,
  ConversationMemberProfile,
  ConversationSummary,
  CreateMeetingRequest,
  ExternalCalendarProvider,
  GiphyItem,
  GiphySearchResponse,
  IngestCaptionResponse,
  InvitationCreatedResponse,
  JoinBreakoutResponse,
  JoinMeetingResponse,
  LinkPreviewResponse,
  MediaSession,
  MediaType,
  Meeting,
  MeetingParticipant,
  MeetingPoll,
  MeetingRole,
  MeetingSummary,
  MessageAck,
  ModerationSummary,
  NotificationJob,
  OccurrencesResponse,
  OidcAuthorizeResponse,
  PasswordResetInitResponse,
  PinnedMessageItem,
  PresenceState,
  PresenceStatus,
  PresignDownloadResponse,
  PresignUploadResponse,
  PushSubscriptionRecord,
  ReadReceiptResponse,
  RecordingDownloadResponse,
  RecordingRecord,
  RegisterResponse,
  ReturnToMainRoomResponse,
  ScheduledMessage,
  SpeakingRequest,
  TranscriptSegment,
  UpdateMeetingRequest,
  UserProfile,
  UserSession,
  UserStatus,
  Workspace,
  WorkspaceInvitation,
  WorkspaceMemberDetail,
  WorkspaceRole,
  WorkspaceWithRole,
} from '../types/api';

const DEFAULT_API_BASE = 'https://odinmeet-api.sauritlab.xyz';
const DEFAULT_LIVEKIT_URL = 'wss://odinmeet-zhitytki.livekit.cloud';

export const API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') || DEFAULT_API_BASE;

export const LIVEKIT_URL =
  (import.meta.env.VITE_LIVEKIT_URL as string | undefined)?.replace(/\/+$/, '') ||
  DEFAULT_LIVEKIT_URL;

export function resolveAvatarUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  return trimmed.startsWith('/api/') ? `${API_BASE}${trimmed}` : trimmed;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  requestId?: string;

  constructor(status: number, message: string, code?: string, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

const SESSION_DURATION_MS = 3 * 24 * 60 * 60 * 1000;
const REFRESH_LEAD_MS = 60 * 1000;
const STORAGE_KEYS = {
  accessToken: 'odinmeet_access_token',
  accessExpiresAt: 'odinmeet_access_expires_at',
  refreshToken: 'odinmeet_refresh_token',
  sessionExpiresAt: 'odinmeet_session_expires_at',
} as const;

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<AuthTokenResponse | null> | null = null;
let proactiveRefreshTimer: number | null = null;
const sessionExpiredListeners = new Set<() => void>();

function readStorage(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

function getSessionExpiresAt(): number {
  const raw = readStorage(STORAGE_KEYS.sessionExpiresAt);
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function getAccessExpiresAt(): number {
  const raw = readStorage(STORAGE_KEYS.accessExpiresAt);
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function getStoredRefreshToken(): string | null {
  const sessionExp = getSessionExpiresAt();
  if (sessionExp > 0 && Date.now() >= sessionExp) {
    return null;
  }
  return readStorage(STORAGE_KEYS.refreshToken);
}

function stopProactiveRefresh(): void {
  if (proactiveRefreshTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(proactiveRefreshTimer);
    proactiveRefreshTimer = null;
  }
}

function scheduleProactiveRefresh(expiresInSecs: number): void {
  stopProactiveRefresh();
  if (typeof window === 'undefined') return;
  const sessionExp = getSessionExpiresAt();
  if (sessionExp > 0 && Date.now() >= sessionExp) return;
  const delayMs = Math.max(15_000, Math.min(expiresInSecs * 1000 - REFRESH_LEAD_MS, 25 * 60 * 1000));
  proactiveRefreshTimer = window.setTimeout(() => {
    void ensureFreshAccessToken();
  }, delayMs);
}

export function clearAuthSession(notify = false): void {
  stopProactiveRefresh();
  inMemoryAccessToken = null;
  removeStorage(STORAGE_KEYS.accessToken);
  removeStorage(STORAGE_KEYS.accessExpiresAt);
  removeStorage(STORAGE_KEYS.refreshToken);
  removeStorage(STORAGE_KEYS.sessionExpiresAt);
  if (notify) {
    sessionExpiredListeners.forEach((cb) => cb());
  }
}

export function persistAuthSession(data: AuthTokenResponse, isNewLogin = false): void {
  const now = Date.now();
  const expiresInSecs = Math.max(60, Number(data.expires_in) || 900);
  inMemoryAccessToken = data.access_token;
  writeStorage(STORAGE_KEYS.accessToken, data.access_token);
  writeStorage(STORAGE_KEYS.accessExpiresAt, String(now + expiresInSecs * 1000));
  if (data.refresh_token) {
    writeStorage(STORAGE_KEYS.refreshToken, data.refresh_token);
  }
  const existingSessionExp = getSessionExpiresAt();
  if (isNewLogin || !existingSessionExp || existingSessionExp <= now) {
    writeStorage(STORAGE_KEYS.sessionExpiresAt, String(now + SESSION_DURATION_MS));
  }
  scheduleProactiveRefresh(expiresInSecs);
}

export function onSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

// Hydrate valid in-memory access token immediately on page load within the 3-day window
(() => {
  const now = Date.now();
  const sessionExp = getSessionExpiresAt();
  const accessExp = getAccessExpiresAt();
  const storedAccess = readStorage(STORAGE_KEYS.accessToken);
  if (sessionExp > 0 && now >= sessionExp) {
    clearAuthSession(false);
  } else if (storedAccess && accessExp > now + 10_000) {
    inMemoryAccessToken = storedAccess;
    scheduleProactiveRefresh(Math.max(60, Math.floor((accessExp - now) / 1000)));
  }
})();

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEYS.accessToken) {
      inMemoryAccessToken = e.newValue;
      if (!e.newValue && !readStorage(STORAGE_KEYS.refreshToken)) {
        stopProactiveRefresh();
        sessionExpiredListeners.forEach((cb) => cb());
      }
    }
  });
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const accessExp = getAccessExpiresAt();
      if (getStoredRefreshToken() && accessExp - Date.now() < REFRESH_LEAD_MS) {
        void ensureFreshAccessToken();
      }
    }
  });
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
  if (token) {
    writeStorage(STORAGE_KEYS.accessToken, token);
  } else {
    removeStorage(STORAGE_KEYS.accessToken);
  }
}

export function getAccessToken(): string | null {
  if (!inMemoryAccessToken) {
    const now = Date.now();
    const sessionExp = getSessionExpiresAt();
    const accessExp = getAccessExpiresAt();
    const stored = readStorage(STORAGE_KEYS.accessToken);
    if (stored && accessExp > now + 5_000 && (sessionExp === 0 || sessionExp > now)) {
      inMemoryAccessToken = stored;
    }
  }
  return inMemoryAccessToken;
}

function buildErrorMessage(status: number, body: ApiErrorBody | null): string {
  const rawMessage = body?.error?.message || body?.message;
  if (status === 429) return rawMessage || 'Rate limit exceeded. Please wait a moment and try again.';
  if (status === 401) return rawMessage || 'Authentication expired or invalid. Please sign in again.';
  if (status === 403) return rawMessage || 'You do not have permission for this action.';
  if (status === 404) return rawMessage || 'Requested resource was not found.';
  if (status === 412) return rawMessage || 'State changed by another user. Refreshing latest state.';
  return rawMessage || `Request failed with status ${status}`;
}

export async function silentRefresh(): Promise<AuthTokenResponse | null> {
  if (refreshPromise) return refreshPromise;

  const sessionExp = getSessionExpiresAt();
  if (sessionExp > 0 && Date.now() >= sessionExp) {
    clearAuthSession(true);
    return null;
  }

  const runRefresh = async (): Promise<AuthTokenResponse | null> => {
    const runFetch = async (): Promise<AuthTokenResponse | null> => {
      const latestSessionExp = getSessionExpiresAt();
      if (latestSessionExp > 0 && Date.now() >= latestSessionExp) {
        clearAuthSession(true);
        return null;
      }

      const initialRefresh = getStoredRefreshToken();
      try {
        const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            initialRefresh ? { refresh_token: initialRefresh } : {}
          ),
        });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            clearAuthSession(true);
          }
          return null;
        }
        const data = (await res.json()) as AuthTokenResponse;
        persistAuthSession(data, false);
        return data;
      } catch {
        // Keep stored tokens on transient network/offline errors
        return null;
      }
    };

    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (locks?.request) {
      return locks.request('odinmeet_auth_refresh_lock', async () => {
        // Another tab may have just rotated the token while we waited for the lock
        const freshAccess = readStorage(STORAGE_KEYS.accessToken);
        const freshExp = getAccessExpiresAt();
        if (freshAccess && freshExp > Date.now() + REFRESH_LEAD_MS) {
          inMemoryAccessToken = freshAccess;
          scheduleProactiveRefresh(Math.floor((freshExp - Date.now()) / 1000));
          return null;
        }
        return runFetch();
      });
    }
    return runFetch();
  };

  refreshPromise = runRefresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

function hasAuthMaterial(): boolean {
  return Boolean(
    inMemoryAccessToken ||
      readStorage(STORAGE_KEYS.accessToken) ||
      getStoredRefreshToken() ||
      getSessionExpiresAt() > 0
  );
}

export async function ensureFreshAccessToken(): Promise<string | null> {
  const now = Date.now();
  const sessionExp = getSessionExpiresAt();
  if (sessionExp > 0 && now >= sessionExp) {
    clearAuthSession(true);
    return null;
  }

  const current = getAccessToken();
  const accessExp = getAccessExpiresAt();
  if (current && accessExp > now + REFRESH_LEAD_MS) {
    return current;
  }

  if (hasAuthMaterial()) {
    await silentRefresh();
  }
  return getAccessToken();
}

export async function bootstrapSession(): Promise<UserProfile | null> {
  const now = Date.now();
  const sessionExp = getSessionExpiresAt();
  if (sessionExp > 0 && now >= sessionExp) {
    clearAuthSession(false);
    return null;
  }

  const token = await ensureFreshAccessToken();
  if (token) {
    try {
      return await usersApi.me();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        clearAuthSession(false);
        return null;
      }
    }
  }

  const refreshed = await silentRefresh();
  if (refreshed?.user && getAccessToken()) {
    return refreshed.user;
  }
  if (getAccessToken()) {
    try {
      return await usersApi.me();
    } catch {
      return null;
    }
  }
  return null;
}

async function rawFetch(
  path: string,
  options: RequestInit & { skipAuthRetry?: boolean } = {}
): Promise<Response> {
  const headers = new Headers(options.headers);
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !(options.body instanceof Blob) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  let res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (
    res.status === 401 &&
    !options.skipAuthRetry &&
    !path.startsWith('/api/v1/auth/') &&
    hasAuthMaterial()
  ) {
    const refreshed = await silentRefresh();
    if (refreshed?.access_token) {
      headers.set('Authorization', `Bearer ${refreshed.access_token}`);
      res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
        credentials: 'include',
      });
    }
  }

  if (!res.ok) {
    let errorBody: ApiErrorBody | null = null;
    try {
      errorBody = (await res.json()) as ApiErrorBody;
    } catch {
      errorBody = null;
    }
    throw new ApiError(
      res.status,
      buildErrorMessage(res.status, errorBody),
      errorBody?.error?.code,
      errorBody?.error?.request_id
    );
  }

  return res;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRetry?: boolean } = {}
): Promise<T> {
  const res = await rawFetch(path, options);
  if (res.status === 204) {
    return undefined as unknown as T;
  }
  const text = await res.text();
  if (!text) {
    return undefined as unknown as T;
  }
  return JSON.parse(text) as T;
}

export async function apiTextFetch(path: string, options: RequestInit = {}): Promise<string> {
  const res = await rawFetch(path, options);
  return res.text();
}

export const authApi = {
  async register(email: string, password: string, displayName: string): Promise<RegisterResponse> {
    const data = await apiFetch<RegisterResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        display_name: displayName,
        device_name: 'OdinMeet Web Studio',
      }),
      skipAuthRetry: true,
    });
    setAccessToken(data.auth.access_token);
    persistAuthSession(data.auth, true);
    return data;
  },

  async login(email: string, password: string): Promise<AuthTokenResponse> {
    const data = await apiFetch<AuthTokenResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        device_name: 'OdinMeet Web Studio',
      }),
      skipAuthRetry: true,
    });
    persistAuthSession(data, true);
    return data;
  },

  async guestLogin(displayName: string): Promise<AuthTokenResponse> {
    const data = await apiFetch<AuthTokenResponse>('/api/v1/auth/guest', {
      method: 'POST',
      body: JSON.stringify({
        display_name: displayName,
        device_name: 'OdinMeet Web Guest',
      }),
      skipAuthRetry: true,
    });
    persistAuthSession(data, true);
    return data;
  },

  async verifyEmail(token: string): Promise<MessageAck> {
    return apiFetch<MessageAck>('/api/v1/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
      skipAuthRetry: true,
    });
  },

  async requestPasswordReset(email: string): Promise<PasswordResetInitResponse> {
    return apiFetch<PasswordResetInitResponse>('/api/v1/auth/password-reset/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuthRetry: true,
    });
  },

  async confirmPasswordReset(token: string, newPassword: string): Promise<MessageAck> {
    return apiFetch<MessageAck>('/api/v1/auth/password-reset/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, new_password: newPassword }),
      skipAuthRetry: true,
    });
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<MessageAck> {
    return apiFetch<MessageAck>('/api/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });
  },

  listSessions(): Promise<UserSession[]> {
    return apiFetch<UserSession[]>('/api/v1/auth/sessions');
  },

  revokeSession(sessionId: string): Promise<void> {
    return apiFetch<void>(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  },

  oidcProviders(): Promise<string[]> {
    return apiFetch<string[]>('/api/v1/auth/oidc/providers', { skipAuthRetry: true });
  },

  oidcAuthorize(provider: string, redirectUri: string): Promise<OidcAuthorizeResponse> {
    return apiFetch<OidcAuthorizeResponse>(
      `/api/v1/auth/oidc/${encodeURIComponent(provider)}/authorize?redirect_uri=${encodeURIComponent(redirectUri)}`,
      { skipAuthRetry: true }
    );
  },

  async oidcCallback(
    provider: string,
    payload: { code: string; state: string; redirect_uri: string }
  ): Promise<AuthTokenResponse> {
    const data = await apiFetch<AuthTokenResponse>(
      `/api/v1/auth/oidc/${encodeURIComponent(provider)}/callback`,
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, device_name: 'OdinMeet Web Studio' }),
        skipAuthRetry: true,
      }
    );
    persistAuthSession(data, true);
    return data;
  },

  async logout(): Promise<void> {
    const storedRefresh = getStoredRefreshToken();
    try {
      await apiFetch('/api/v1/auth/logout', {
        method: 'POST',
        body: JSON.stringify(storedRefresh ? { refresh_token: storedRefresh } : {}),
        skipAuthRetry: true,
      });
    } finally {
      clearAuthSession(false);
    }
  },
};

export const usersApi = {
  me(): Promise<UserProfile> {
    return apiFetch<UserProfile>('/api/v1/users/me');
  },
  search(q = ''): Promise<UserProfile[]> {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    params.set('limit', '50');
    return apiFetch<UserProfile[]>(`/api/v1/users/search?${params.toString()}`);
  },
  updateMe(payload: { display_name?: string; avatar_url?: string | null }): Promise<UserProfile> {
    return apiFetch<UserProfile>('/api/v1/users/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  uploadAvatar(file: File): Promise<UserProfile> {
    return apiFetch<UserProfile>('/api/v1/users/me/avatar', {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'image/png' },
      body: file,
    });
  },
  removeAvatar(): Promise<UserProfile> {
    return apiFetch<UserProfile>('/api/v1/users/me/avatar', {
      method: 'DELETE',
    });
  },
  updateStatus(status: UserStatus): Promise<UserProfile> {
    return apiFetch<UserProfile>('/api/v1/users/me/status', {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  getPresence(userId: string): Promise<PresenceState> {
    return apiFetch<PresenceState>(`/api/v1/users/${encodeURIComponent(userId)}/presence`);
  },
  getPresenceBatch(userIds: string[]): Promise<PresenceState[]> {
    if (userIds.length === 0) return Promise.resolve([]);
    const params = new URLSearchParams({ ids: userIds.slice(0, 200).join(',') });
    return apiFetch<PresenceState[]>(`/api/v1/users/presence?${params.toString()}`);
  },
  setMyPresence(status: PresenceStatus): Promise<PresenceState> {
    return apiFetch<PresenceState>('/api/v1/users/me/presence', {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
  },
};

export const workspacesApi = {
  list(): Promise<WorkspaceWithRole[]> {
    return apiFetch<WorkspaceWithRole[]>('/api/v1/workspaces');
  },
  create(name: string, slug?: string): Promise<WorkspaceWithRole> {
    const resolvedSlug =
      slug?.trim() ||
      `${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')}-${Math.random().toString(36).slice(2, 6)}`;
    return apiFetch<WorkspaceWithRole>('/api/v1/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name, slug: resolvedSlug }),
    });
  },
  get(workspaceId: string): Promise<WorkspaceWithRole> {
    return apiFetch<WorkspaceWithRole>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}`);
  },
  update(workspaceId: string, payload: { name?: string; slug?: string }): Promise<Workspace> {
    return apiFetch<Workspace>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  remove(workspaceId: string): Promise<void> {
    return apiFetch<void>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}`, {
      method: 'DELETE',
    });
  },
  members(workspaceId: string): Promise<WorkspaceMemberDetail[]> {
    return apiFetch<WorkspaceMemberDetail[]>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members`
    );
  },
  changeMemberRole(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void> {
    return apiFetch<void>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }
    );
  },
  removeMember(workspaceId: string, userId: string): Promise<void> {
    return apiFetch<void>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  },
  transferOwnership(workspaceId: string, newOwnerId: string): Promise<Workspace> {
    return apiFetch<Workspace>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/transfer-ownership`,
      {
        method: 'POST',
        body: JSON.stringify({ new_owner_id: newOwnerId }),
      }
    );
  },
  inviteMember(
    workspaceId: string,
    email: string,
    role: WorkspaceRole = 'member'
  ): Promise<InvitationCreatedResponse> {
    return apiFetch<InvitationCreatedResponse>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
      {
        method: 'POST',
        body: JSON.stringify({ email, role }),
      }
    );
  },
  listInvitations(workspaceId: string): Promise<WorkspaceInvitation[]> {
    return apiFetch<WorkspaceInvitation[]>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/invitations`
    );
  },
  revokeInvitation(workspaceId: string, invitationId: string): Promise<void> {
    return apiFetch<void>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}`,
      { method: 'DELETE' }
    );
  },
  acceptInvitation(token: string): Promise<WorkspaceWithRole> {
    return apiFetch<WorkspaceWithRole>('/api/v1/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },
  auditLogs(workspaceId: string, limit = 50): Promise<AuditLog[]> {
    return apiFetch<AuditLog[]>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/audit-logs?limit=${limit}`
    );
  },
};

export const meetingsApi = {
  list(workspaceId?: string): Promise<Meeting[]> {
    const query = workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : '';
    return apiFetch<Meeting[]>(`/api/v1/meetings${query}`);
  },
  recent(limit = 15): Promise<Meeting[]> {
    return apiFetch<Meeting[]>(`/api/v1/meetings/recent?limit=${limit}`);
  },
  create(payload: CreateMeetingRequest): Promise<Meeting> {
    return apiFetch<Meeting>('/api/v1/meetings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  get(meetingId: string): Promise<Meeting> {
    return apiFetch<Meeting>(`/api/v1/meetings/${encodeURIComponent(meetingId)}`);
  },
  getByCode(joinCode: string): Promise<Meeting> {
    return apiFetch<Meeting>(`/api/v1/meetings/code/${encodeURIComponent(joinCode)}`);
  },
  update(meetingId: string, payload: UpdateMeetingRequest): Promise<Meeting> {
    return apiFetch<Meeting>(`/api/v1/meetings/${encodeURIComponent(meetingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  cancel(meetingId: string): Promise<Meeting> {
    return apiFetch<Meeting>(`/api/v1/meetings/${encodeURIComponent(meetingId)}/cancel`, {
      method: 'POST',
    });
  },
  remove(meetingId: string): Promise<void> {
    return apiFetch<void>(`/api/v1/meetings/${encodeURIComponent(meetingId)}`, {
      method: 'DELETE',
    });
  },
  join(
    meetingId: string,
    payload: { password?: string; guest_name?: string; guest_token?: string } = {}
  ): Promise<JoinMeetingResponse> {
    return apiFetch<JoinMeetingResponse>(`/api/v1/meetings/${encodeURIComponent(meetingId)}/join`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  leave(
    meetingId: string,
    guestToken?: string
  ): Promise<{ ended: boolean; meeting: Meeting }> {
    return apiFetch<{ ended: boolean; meeting: Meeting }>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/leave`,
      {
        method: 'POST',
        body: JSON.stringify(guestToken ? { guest_token: guestToken } : {}),
      }
    );
  },
  leaveKeepalive(meetingId: string, guestToken?: string): void {
    const token = getAccessToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    void fetch(`${API_BASE}/api/v1/meetings/${encodeURIComponent(meetingId)}/leave`, {
      method: 'POST',
      headers,
      body: JSON.stringify(guestToken ? { guest_token: guestToken } : {}),
      credentials: 'include',
      keepalive: true,
    }).catch(() => {});
  },
  end(meetingId: string): Promise<Meeting> {
    return apiFetch<Meeting>(`/api/v1/meetings/${encodeURIComponent(meetingId)}/end`, {
      method: 'POST',
    });
  },
  participants(meetingId: string): Promise<MeetingParticipant[]> {
    return apiFetch<MeetingParticipant[]>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/participants`
    );
  },
  updateParticipantRole(
    meetingId: string,
    userId: string,
    role: MeetingRole
  ): Promise<MeetingParticipant> {
    return apiFetch<MeetingParticipant>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/participants/${encodeURIComponent(userId)}/role`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }
    );
  },
  removeParticipant(meetingId: string, identity: string): Promise<void> {
    return apiFetch<void>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/participants/${encodeURIComponent(identity)}`,
      { method: 'DELETE' }
    );
  },
  admit(meetingId: string, userId: string): Promise<MeetingParticipant> {
    return apiFetch<MeetingParticipant>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/participants/${encodeURIComponent(userId)}/admit`,
      { method: 'POST' }
    );
  },
  reject(meetingId: string, userId: string): Promise<MeetingParticipant> {
    return apiFetch<MeetingParticipant>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/participants/${encodeURIComponent(userId)}/reject`,
      { method: 'POST' }
    );
  },
  lockMeeting(meetingId: string, isLocked: boolean): Promise<Meeting> {
    return apiFetch<Meeting>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/moderation/lock`,
      {
        method: 'POST',
        body: JSON.stringify({ is_locked: isLocked }),
      }
    );
  },
  muteAll(meetingId: string): Promise<ModerationSummary> {
    return apiFetch<ModerationSummary>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/moderation/mute-all`,
      { method: 'POST' }
    );
  },
  unmuteAll(meetingId: string): Promise<ModerationSummary> {
    return apiFetch<ModerationSummary>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/moderation/unmute-all`,
      { method: 'POST' }
    );
  },
  muteParticipant(
    meetingId: string,
    userId: string,
    muted: boolean,
    pushToTalkOnly?: boolean
  ): Promise<MeetingParticipant> {
    return apiFetch<MeetingParticipant>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/moderation/mute/${encodeURIComponent(userId)}`,
      {
        method: 'POST',
        body: JSON.stringify({ muted, push_to_talk_only: pushToTalkOnly }),
      }
    );
  },
  updatePublishingPolicy(
    meetingId: string,
    payload: { allow_participant_publish: boolean; allow_participant_media_control?: boolean }
  ): Promise<Meeting> {
    return apiFetch<Meeting>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/moderation/publishing-policy`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  requestToSpeak(meetingId: string): Promise<SpeakingRequest> {
    return apiFetch<SpeakingRequest>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/moderation/speaking-requests`,
      { method: 'POST' }
    );
  },
  listSpeakingRequests(meetingId: string): Promise<SpeakingRequest[]> {
    return apiFetch<SpeakingRequest[]>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/moderation/speaking-requests`
    );
  },
  decideSpeakingRequest(
    meetingId: string,
    requestId: string,
    approved: boolean
  ): Promise<SpeakingRequest> {
    return apiFetch<SpeakingRequest>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/moderation/speaking-requests/${encodeURIComponent(requestId)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify({ approved }),
      }
    );
  },
  getConversation(meetingId: string): Promise<Conversation> {
    return apiFetch<Conversation>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/conversation`
    );
  },
};

export const mediaApi = {
  get(meetingId: string): Promise<MediaSession | null> {
    return apiFetch<MediaSession | null>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/media`
    );
  },
  set(
    meetingId: string,
    payload: {
      media_url: string;
      media_type: MediaType;
      title?: string;
      duration_ms?: number;
      autoplay?: boolean;
      expected_revision?: number;
    }
  ): Promise<MediaSession> {
    return apiFetch<MediaSession>(`/api/v1/meetings/${encodeURIComponent(meetingId)}/media`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  control(
    meetingId: string,
    payload: {
      action: 'play' | 'pause' | 'seek' | 'set_rate';
      position_ms?: number;
      playback_rate?: number;
      expected_revision?: number;
    }
  ): Promise<MediaSession> {
    return apiFetch<MediaSession>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/media/control`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  clear(meetingId: string): Promise<void> {
    return apiFetch<void>(`/api/v1/meetings/${encodeURIComponent(meetingId)}/media`, {
      method: 'DELETE',
    });
  },
};

export const pollsApi = {
  list(meetingId: string): Promise<MeetingPoll[]> {
    return apiFetch<MeetingPoll[]>(`/api/v1/meetings/${encodeURIComponent(meetingId)}/polls`);
  },
  create(meetingId: string, question: string, options: string[]): Promise<MeetingPoll> {
    return apiFetch<MeetingPoll>(`/api/v1/meetings/${encodeURIComponent(meetingId)}/polls`, {
      method: 'POST',
      body: JSON.stringify({ question, options }),
    });
  },
  vote(meetingId: string, pollId: string, optionIndex: number): Promise<{ voted: boolean }> {
    return apiFetch<{ voted: boolean }>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/polls/${encodeURIComponent(pollId)}/vote`,
      {
        method: 'POST',
        body: JSON.stringify({ option_index: optionIndex }),
      }
    );
  },
  close(meetingId: string, pollId: string): Promise<{ closed: boolean }> {
    return apiFetch<{ closed: boolean }>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/polls/${encodeURIComponent(pollId)}/close`,
      { method: 'POST' }
    );
  },
};

export const breakoutsApi = {
  list(meetingId: string): Promise<BreakoutRoom[]> {
    return apiFetch<BreakoutRoom[]>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts`
    );
  },
  create(
    meetingId: string,
    name: string,
    enforceAssignments = false
  ): Promise<BreakoutRoom> {
    return apiFetch<BreakoutRoom>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts`,
      {
        method: 'POST',
        body: JSON.stringify({ name, enforce_assignments: enforceAssignments }),
      }
    );
  },
  updatePolicy(
    meetingId: string,
    roomId: string,
    enforceAssignments: boolean
  ): Promise<BreakoutRoom> {
    return apiFetch<BreakoutRoom>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/${encodeURIComponent(roomId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ enforce_assignments: enforceAssignments }),
      }
    );
  },
  assign(meetingId: string, roomId: string, userId: string): Promise<BreakoutAssignment> {
    return apiFetch<BreakoutAssignment>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/${encodeURIComponent(roomId)}/assign`,
      {
        method: 'POST',
        body: JSON.stringify({ user_id: userId }),
      }
    );
  },
  assignments(meetingId: string, roomId: string): Promise<BreakoutAssignment[]> {
    return apiFetch<BreakoutAssignment[]>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/${encodeURIComponent(roomId)}/assignments`
    );
  },
  unassign(meetingId: string, roomId: string, userId: string): Promise<void> {
    return apiFetch<void>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/${encodeURIComponent(roomId)}/assignments/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  },
  join(meetingId: string, roomId: string): Promise<JoinBreakoutResponse> {
    return apiFetch<JoinBreakoutResponse>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/${encodeURIComponent(roomId)}/join`,
      { method: 'POST' }
    );
  },
  broadcast(meetingId: string, message: string): Promise<BreakoutBroadcastResponse> {
    return apiFetch<BreakoutBroadcastResponse>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/broadcast`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      }
    );
  },
  recall(meetingId: string, graceSecs = 15): Promise<BreakoutRecallResponse> {
    return apiFetch<BreakoutRecallResponse>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/recall`,
      {
        method: 'POST',
        body: JSON.stringify({ grace_secs: graceSecs }),
      }
    );
  },
  returnToMain(meetingId: string): Promise<ReturnToMainRoomResponse> {
    return apiFetch<ReturnToMainRoomResponse>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/return-main`,
      { method: 'POST' }
    );
  },
  closeAll(meetingId: string): Promise<{ closed_count: number }> {
    return apiFetch<{ closed_count: number }>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/breakouts/close-all`,
      { method: 'POST' }
    );
  },
};

export const recordingsApi = {
  list(meetingId: string): Promise<RecordingRecord[]> {
    return apiFetch<RecordingRecord[]>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/recordings`
    );
  },
  start(meetingId: string, layout = 'grid'): Promise<RecordingRecord> {
    return apiFetch<RecordingRecord>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/recordings/start`,
      {
        method: 'POST',
        body: JSON.stringify({ layout }),
      }
    );
  },
  stop(meetingId: string, recordingId: string): Promise<RecordingRecord> {
    return apiFetch<RecordingRecord>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/recordings/${encodeURIComponent(recordingId)}/stop`,
      { method: 'POST' }
    );
  },
  getDownload(
    meetingId: string,
    recordingId: string,
    disposition: 'attachment' | 'inline' = 'inline'
  ): Promise<RecordingDownloadResponse> {
    return apiFetch<RecordingDownloadResponse>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/recordings/${encodeURIComponent(recordingId)}/download?disposition=${disposition}`
    );
  },
  remove(meetingId: string, recordingId: string): Promise<void> {
    return apiFetch<void>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/recordings/${encodeURIComponent(recordingId)}`,
      { method: 'DELETE' }
    );
  },
};

export const aiApi = {
  ingestCaption(
    meetingId: string,
    payload: {
      text: string;
      language?: string;
      is_final?: boolean;
      start_ms?: number;
      end_ms?: number;
      confidence?: number;
    }
  ): Promise<IngestCaptionResponse> {
    return apiFetch<IngestCaptionResponse>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/captions`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  getTranscript(meetingId: string, limit = 200): Promise<TranscriptSegment[]> {
    return apiFetch<TranscriptSegment[]>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/transcript?format=json&limit=${limit}`
    );
  },
  downloadTranscriptText(meetingId: string, format: 'txt' | 'vtt'): Promise<string> {
    return apiTextFetch(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/transcript?format=${format}&limit=1000`
    );
  },
  generateSummary(meetingId: string, includeChat = true): Promise<MeetingSummary> {
    return apiFetch<MeetingSummary>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/summary`,
      {
        method: 'POST',
        body: JSON.stringify({ include_chat: includeChat }),
      }
    );
  },
  getSummary(meetingId: string): Promise<MeetingSummary> {
    return apiFetch<MeetingSummary>(
      `/api/v1/meetings/${encodeURIComponent(meetingId)}/summary`
    );
  },
};

export const conversationsApi = {
  list(workspaceId?: string): Promise<ConversationSummary[]> {
    const query = workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : '';
    return apiFetch<ConversationSummary[]>(`/api/v1/conversations${query}`);
  },
  recent(limit = 20): Promise<ConversationSummary[]> {
    return apiFetch<ConversationSummary[]>(`/api/v1/conversations/recent?limit=${limit}`);
  },
  createDm(peerUserId: string, workspaceId?: string): Promise<Conversation> {
    return apiFetch<Conversation>('/api/v1/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ peer_user_id: peerUserId, workspace_id: workspaceId }),
    });
  },
  createGroup(title: string, memberIds: string[], workspaceId?: string): Promise<Conversation> {
    return apiFetch<Conversation>('/api/v1/conversations/group', {
      method: 'POST',
      body: JSON.stringify({ title, member_ids: memberIds, workspace_id: workspaceId }),
    });
  },
  startCall(
    conversationId: string,
    callType: 'audio' | 'video' = 'video',
    title?: string
  ): Promise<{ meeting: Meeting; message: ChatMessage }> {
    return apiFetch<{ meeting: Meeting; message: ChatMessage }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/call`,
      {
        method: 'POST',
        body: JSON.stringify({ call_type: callType, title }),
      }
    );
  },
  update(conversationId: string, title: string): Promise<Conversation> {
    return apiFetch<Conversation>(`/api/v1/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  },
  remove(conversationId: string): Promise<void> {
    return apiFetch<void>(`/api/v1/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
    });
  },
  members(conversationId: string): Promise<ConversationMemberProfile[]> {
    return apiFetch<ConversationMemberProfile[]>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/members`
    );
  },
  addMembers(conversationId: string, userIds: string[]): Promise<ConversationMemberProfile[]> {
    return apiFetch<ConversationMemberProfile[]>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/members`,
      {
        method: 'POST',
        body: JSON.stringify({ user_ids: userIds }),
      }
    );
  },
  removeMember(conversationId: string, userId: string): Promise<void> {
    return apiFetch<void>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  },
  messages(conversationId: string, limit = 60): Promise<ChatMessage[]> {
    return apiFetch<ChatMessage[]>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/rich?limit=${limit}`
    );
  },
  sendMessage(
    conversationId: string,
    payload: {
      body: string;
      message_type?: 'text' | 'gif' | 'file';
      reply_to_id?: string | null;
      attachment_ids?: string[];
      metadata?: Record<string, unknown>;
      client_msg_id?: string;
    }
  ): Promise<ChatMessage> {
    return apiFetch<ChatMessage>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  editMessage(messageId: string, body: string): Promise<ChatMessage> {
    return apiFetch<ChatMessage>(`/api/v1/messages/${encodeURIComponent(messageId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ body }),
    });
  },
  deleteMessage(messageId: string): Promise<void> {
    return apiFetch<void>(`/api/v1/messages/${encodeURIComponent(messageId)}`, {
      method: 'DELETE',
    });
  },
  searchMessages(conversationId: string, q: string, limit = 25): Promise<ChatMessage[]> {
    return apiFetch<ChatMessage[]>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/search?q=${encodeURIComponent(q)}&limit=${limit}`
    );
  },
  searchGlobalMessages(q: string, limit = 25): Promise<ChatMessage[]> {
    return apiFetch<ChatMessage[]>(
      `/api/v1/messages/search?q=${encodeURIComponent(q)}&limit=${limit}`
    );
  },
  pinMessage(conversationId: string, messageId: string): Promise<{ pinned: boolean }> {
    return apiFetch<{ pinned: boolean }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/pin`,
      { method: 'POST' }
    );
  },
  unpinMessage(conversationId: string, messageId: string): Promise<void> {
    return apiFetch<void>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/pin`,
      { method: 'DELETE' }
    );
  },
  listPins(conversationId: string): Promise<PinnedMessageItem[]> {
    return apiFetch<PinnedMessageItem[]>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/pins`
    );
  },
  linkPreview(url: string): Promise<LinkPreviewResponse> {
    return apiFetch<LinkPreviewResponse>('/api/v1/chat/link-preview', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },
  listScheduledMessages(conversationId: string): Promise<ScheduledMessage[]> {
    return apiFetch<ScheduledMessage[]>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/scheduled-messages`
    );
  },
  scheduleMessage(
    conversationId: string,
    payload: {
      body: string;
      scheduled_for: string;
      message_type?: 'text' | 'gif' | 'file';
      metadata?: Record<string, unknown>;
      attachment_ids?: string[];
    }
  ): Promise<ScheduledMessage> {
    return apiFetch<ScheduledMessage>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/scheduled-messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  updateScheduledMessage(
    scheduledId: string,
    payload: { body?: string; scheduled_for?: string }
  ): Promise<ScheduledMessage> {
    return apiFetch<ScheduledMessage>(
      `/api/v1/scheduled-messages/${encodeURIComponent(scheduledId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },
  cancelScheduledMessage(scheduledId: string): Promise<void> {
    return apiFetch<void>(`/api/v1/scheduled-messages/${encodeURIComponent(scheduledId)}`, {
      method: 'DELETE',
    });
  },
  addReaction(messageId: string, emoji: string): Promise<void> {
    return apiFetch<void>(`/api/v1/messages/${encodeURIComponent(messageId)}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
  },
  removeReaction(messageId: string, emoji: string): Promise<void> {
    return apiFetch<void>(`/api/v1/messages/${encodeURIComponent(messageId)}/reactions`, {
      method: 'DELETE',
      body: JSON.stringify({ emoji }),
    });
  },
  markRead(conversationId: string, lastReadMessageId: string): Promise<ReadReceiptResponse> {
    return apiFetch<ReadReceiptResponse>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/read`,
      {
        method: 'POST',
        body: JSON.stringify({ last_read_message_id: lastReadMessageId }),
      }
    );
  },
  sendTyping(conversationId: string, isTyping = true): Promise<void> {
    return apiFetch<void>(`/api/v1/conversations/${encodeURIComponent(conversationId)}/typing`, {
      method: 'POST',
      body: JSON.stringify({ is_typing: isTyping }),
    });
  },
  getBackground(conversationId: string): Promise<BackgroundResponse> {
    return apiFetch<BackgroundResponse>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/background`
    );
  },
  updateBackground(
    conversationId: string,
    background: BackgroundSpec,
    scope: 'conversation' | 'personal' = 'conversation'
  ): Promise<BackgroundResponse> {
    return apiFetch<BackgroundResponse>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/background`,
      {
        method: 'PUT',
        body: JSON.stringify({ scope, background }),
      }
    );
  },
};

export const attachmentsApi = {
  presign(payload: {
    file_name: string;
    content_type: string;
    size_bytes: number;
    conversation_id?: string;
    workspace_id?: string;
    meeting_id?: string;
  }): Promise<PresignUploadResponse> {
    return apiFetch<PresignUploadResponse>('/api/v1/attachments/presign-upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async uploadToS3(uploadUrl: string, file: File, attachmentId?: string): Promise<void> {
    try {
      const res = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (res.ok) return;
      if (!attachmentId) {
        throw new ApiError(res.status, 'Failed uploading file to storage bucket.');
      }
    } catch (err) {
      if (!attachmentId) {
        throw err instanceof ApiError
          ? err
          : new ApiError(0, 'Failed uploading file to storage bucket.');
      }
    }

    await apiFetch<Attachment>(
      `/api/v1/attachments/${encodeURIComponent(attachmentId)}/upload`,
      {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      }
    );
  },
  complete(attachmentId: string, messageId?: string): Promise<Attachment> {
    return apiFetch<Attachment>(
      `/api/v1/attachments/${encodeURIComponent(attachmentId)}/complete`,
      {
        method: 'POST',
        body: JSON.stringify({ message_id: messageId }),
      }
    );
  },
  downloadUrl(attachmentId: string, inline = false): Promise<PresignDownloadResponse> {
    const suffix = inline ? '?inline=true' : '';
    return apiFetch<PresignDownloadResponse>(
      `/api/v1/attachments/${encodeURIComponent(attachmentId)}/download${suffix}`
    );
  },
  remove(attachmentId: string): Promise<void> {
    return apiFetch<void>(`/api/v1/attachments/${encodeURIComponent(attachmentId)}`, {
      method: 'DELETE',
    });
  },
};

export const gifsApi = {
  async search(q = '', limit = 24): Promise<GiphySearchResponse> {
    const trimmed = q.trim();
    const clientKey = (import.meta.env.VITE_GIPHY_API_KEY as string | undefined)?.trim();
    if (clientKey) {
      const endpoint = trimmed
        ? 'https://api.giphy.com/v1/gifs/search'
        : 'https://api.giphy.com/v1/gifs/trending';
      const params = new URLSearchParams({
        api_key: clientKey,
        limit: String(limit),
        rating: 'pg-13',
        lang: 'en',
      });
      if (trimmed) params.set('q', trimmed);
      const res = await fetch(`${endpoint}?${params.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as {
          data?: Array<{
            id: string;
            title?: string;
            images?: {
              downsized?: { url?: string };
              original?: { url?: string };
              fixed_width?: { url?: string };
              fixed_width_small?: { url?: string };
            };
          }>;
        };
        const items: GiphyItem[] = (json.data || [])
          .map((g) => {
            const gif_url =
              g.images?.downsized?.url ||
              g.images?.original?.url ||
              g.images?.fixed_width?.url ||
              '';
            const preview_url =
              g.images?.fixed_width_small?.url ||
              g.images?.fixed_width?.url ||
              gif_url;
            if (!gif_url) return null;
            return { id: g.id, title: g.title || 'GIF', preview_url, gif_url };
          })
          .filter((x): x is GiphyItem => Boolean(x));
        return { configured: true, items };
      }
    }

    const params = new URLSearchParams({ limit: String(limit) });
    if (trimmed) params.set('q', trimmed);
    return apiFetch<GiphySearchResponse>(`/api/v1/gifs?${params.toString()}`);
  },
};

export const callsApi = {
  ring(payload: {
    callee_id: string;
    conversation_id?: string;
    call_type?: 'audio' | 'video';
    title?: string;
  }): Promise<CallInvite> {
    return apiFetch<CallInvite>('/api/v1/calls/ring', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  accept(inviteId: string): Promise<CallInvite> {
    return apiFetch<CallInvite>(`/api/v1/calls/${encodeURIComponent(inviteId)}/accept`, {
      method: 'POST',
    });
  },
  decline(inviteId: string): Promise<CallInvite> {
    return apiFetch<CallInvite>(`/api/v1/calls/${encodeURIComponent(inviteId)}/decline`, {
      method: 'POST',
    });
  },
  end(inviteId: string): Promise<CallInvite> {
    return apiFetch<CallInvite>(`/api/v1/calls/${encodeURIComponent(inviteId)}/end`, {
      method: 'POST',
    });
  },
};

export const calendarApi = {
  downloadIcs(meetingId: string): Promise<string> {
    return apiTextFetch(`/api/v1/calendar/meetings/${encodeURIComponent(meetingId)}/ics`);
  },
  occurrences(meetingId: string, limit = 10): Promise<OccurrencesResponse> {
    return apiFetch<OccurrencesResponse>(
      `/api/v1/calendar/meetings/${encodeURIComponent(meetingId)}/occurrences?limit=${limit}`
    );
  },
  connections(): Promise<CalendarConnection[]> {
    return apiFetch<CalendarConnection[]>('/api/v1/calendar/connections');
  },
  authorize(provider: ExternalCalendarProvider, redirectUri: string): Promise<CalendarAuthorizeResponse> {
    return apiFetch<CalendarAuthorizeResponse>(
      `/api/v1/calendar/${encodeURIComponent(provider)}/authorize?redirect_uri=${encodeURIComponent(redirectUri)}`
    );
  },
  callback(
    provider: ExternalCalendarProvider,
    payload: { code: string; state: string; redirect_uri: string }
  ): Promise<CalendarConnection> {
    return apiFetch<CalendarConnection>(`/api/v1/calendar/${encodeURIComponent(provider)}/callback`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  disconnect(provider: ExternalCalendarProvider): Promise<{ disconnected: boolean }> {
    return apiFetch<{ disconnected: boolean }>(
      `/api/v1/calendar/${encodeURIComponent(provider)}/connection`,
      { method: 'DELETE' }
    );
  },
  syncMeeting(
    meetingId: string,
    providers?: ExternalCalendarProvider[]
  ): Promise<CalendarSyncResultItem[]> {
    return apiFetch<CalendarSyncResultItem[]>(
      `/api/v1/calendar/meetings/${encodeURIComponent(meetingId)}/sync`,
      {
        method: 'POST',
        body: JSON.stringify({ providers }),
      }
    );
  },
};

export const notificationsApi = {
  list(): Promise<NotificationJob[]> {
    return apiFetch<NotificationJob[]>('/api/v1/notifications');
  },
  listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
    return apiFetch<PushSubscriptionRecord[]>('/api/v1/notifications/push-subscriptions');
  },
  upsertPushSubscription(payload: {
    kind?: 'web_push' | 'fcm' | 'apns';
    endpoint: string;
    p256dh?: string;
    auth_secret?: string;
    device_token?: string;
  }): Promise<PushSubscriptionRecord> {
    return apiFetch<PushSubscriptionRecord>('/api/v1/notifications/push-subscriptions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  deletePushSubscription(id: string): Promise<{ deleted: boolean }> {
    return apiFetch<{ deleted: boolean }>(
      `/api/v1/notifications/push-subscriptions/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  },
};

export const adminApi = {
  overview(): Promise<AdminOverviewStats> {
    return apiFetch<AdminOverviewStats>('/api/v1/admin/overview');
  },
  listUsers(limit = 50, offset = 0): Promise<AdminUserView[]> {
    return apiFetch<AdminUserView[]>(`/api/v1/admin/users?limit=${limit}&offset=${offset}`);
  },
  updateUser(
    userId: string,
    payload: { display_name?: string; status?: UserStatus; is_platform_admin?: boolean }
  ): Promise<AdminUserView> {
    return apiFetch<AdminUserView>(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  deleteUser(userId: string): Promise<AdminActionAck> {
    return apiFetch<AdminActionAck>(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  },
  forceLogoutUser(userId: string): Promise<AdminActionAck> {
    return apiFetch<AdminActionAck>(
      `/api/v1/admin/users/${encodeURIComponent(userId)}/force-logout`,
      { method: 'POST' }
    );
  },
  forcePasswordReset(userId: string): Promise<AdminActionAck> {
    return apiFetch<AdminActionAck>(
      `/api/v1/admin/users/${encodeURIComponent(userId)}/force-password-reset`,
      { method: 'POST' }
    );
  },
  listWorkspaces(limit = 50, offset = 0): Promise<AdminWorkspaceView[]> {
    return apiFetch<AdminWorkspaceView[]>(
      `/api/v1/admin/workspaces?limit=${limit}&offset=${offset}`
    );
  },
  updateWorkspace(
    workspaceId: string,
    payload: { name?: string; slug?: string }
  ): Promise<AdminWorkspaceView> {
    return apiFetch<AdminWorkspaceView>(
      `/api/v1/admin/workspaces/${encodeURIComponent(workspaceId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },
  deleteWorkspace(workspaceId: string): Promise<AdminActionAck> {
    return apiFetch<AdminActionAck>(
      `/api/v1/admin/workspaces/${encodeURIComponent(workspaceId)}`,
      { method: 'DELETE' }
    );
  },
  listMeetings(limit = 50, offset = 0): Promise<Meeting[]> {
    return apiFetch<Meeting[]>(`/api/v1/admin/meetings?limit=${limit}&offset=${offset}`);
  },
  endMeeting(meetingId: string): Promise<AdminActionAck> {
    return apiFetch<AdminActionAck>(
      `/api/v1/admin/meetings/${encodeURIComponent(meetingId)}/end`,
      { method: 'POST' }
    );
  },
  listConversations(limit = 50, offset = 0): Promise<AdminConversationView[]> {
    return apiFetch<AdminConversationView[]>(
      `/api/v1/admin/conversations?limit=${limit}&offset=${offset}`
    );
  },
  auditLogs(limit = 50, offset = 0): Promise<AuditLog[]> {
    return apiFetch<AuditLog[]>(`/api/v1/admin/audit-logs?limit=${limit}&offset=${offset}`);
  },
};

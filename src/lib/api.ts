import type {
  ApiErrorBody,
  AuthTokenResponse,
  ChatMessage,
  ConversationSummary,
  CreateMeetingRequest,
  CreateWorkspaceRequest,
  JoinMeetingRequest,
  JoinMeetingResponse,
  LoginRequest,
  Meeting,
  MeetingParticipant,
  MessageAck,
  ModerationSummary,
  PresignAttachmentResponse,
  RegisterRequest,
  RegisterResponse,
  UserProfile,
  UserSession,
  Workspace,
  WorkspaceMemberDetail,
  WorkspaceWithRole,
} from '../types/api';

export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') || 'https://odinmeet-api.sauritlab.xyz';
export const LIVEKIT_URL = (import.meta.env.VITE_LIVEKIT_URL as string | undefined) || 'wss://odinmeet-zhitytki.livekit.cloud';

// In-memory JWT only (never persisted to localStorage/sessionStorage)
let accessToken: string | null = null;
let refreshPromise: Promise<AuthTokenResponse | null> | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setOnUnauthorized(cb: (() => void) | null) {
  onUnauthorizedCallback = cb;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let msg = `Request failed (${res.status})`;
  let code: string | undefined;
  try {
    const data = (await res.json()) as ApiErrorBody;
    if (data?.error?.message) {
      msg = data.error.message;
      code = data.error.code;
    } else if (data?.message) {
      msg = data.message;
    }
  } catch {
    const text = await res.text().catch(() => '');
    if (text) msg = text;
  }
  return new ApiError(res.status, msg, code);
}

export async function silentRefresh(): Promise<AuthTokenResponse | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        accessToken = null;
        return null;
      }
      const data = (await res.json()) as AuthTokenResponse;
      accessToken = data.access_token;
      return data;
    } catch {
      accessToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

interface RequestOptions extends RequestInit {
  skipAuthRefresh?: boolean;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { skipAuthRefresh = false, headers: customHeaders, ...rest } = options;

  const makeHeaders = (): HeadersInit => {
    const h: Record<string, string> = {};
    if (!(rest.body instanceof FormData)) {
      h['Content-Type'] = 'application/json';
    }
    if (accessToken) {
      h['Authorization'] = `Bearer ${accessToken}`;
    }
    if (customHeaders) {
      Object.assign(h, customHeaders);
    }
    return h;
  };

  let res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    credentials: 'include',
    headers: makeHeaders(),
  });

  if (res.status === 401 && !skipAuthRefresh) {
    const refreshed = await silentRefresh();
    if (refreshed?.access_token) {
      res = await fetch(`${API_BASE}${path}`, {
        ...rest,
        credentials: 'include',
        headers: makeHeaders(),
      });
    } else {
      onUnauthorizedCallback?.();
    }
  }

  if (!res.ok) {
    throw await parseError(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

// --- Auth ---
export const authApi = {
  login: async (body: LoginRequest) => {
    const data = await apiFetch<AuthTokenResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRefresh: true,
    });
    setAccessToken(data.access_token);
    return data;
  },
  register: async (body: RegisterRequest) => {
    const data = await apiFetch<RegisterResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRefresh: true,
    });
    setAccessToken(data.auth.access_token);
    return data;
  },
  logout: async () => {
    try {
      await apiFetch<MessageAck>('/api/v1/auth/logout', {
        method: 'POST',
        body: JSON.stringify({}),
        skipAuthRefresh: true,
      });
    } finally {
      setAccessToken(null);
    }
  },
  refresh: silentRefresh,
  sessions: () => apiFetch<UserSession[]>('/api/v1/auth/sessions'),
  revokeSession: (sessionId: string) =>
    apiFetch<MessageAck>(`/api/v1/auth/sessions/${sessionId}`, { method: 'DELETE' }),
};

// --- Users ---
export const usersApi = {
  me: () => apiFetch<UserProfile>('/api/v1/users/me'),
  updateMe: (body: { display_name?: string | null; avatar_url?: string | null }) =>
    apiFetch<UserProfile>('/api/v1/users/me', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updateStatus: (status: UserProfile['status']) =>
    apiFetch<UserProfile>('/api/v1/users/me/status', {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  search: (query?: string) => {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return apiFetch<UserProfile[]>(`/api/v1/users/search${qs}`);
  },
};

// --- Workspaces ---
export const workspacesApi = {
  list: () => apiFetch<WorkspaceWithRole[]>('/api/v1/workspaces'),
  create: (body: CreateWorkspaceRequest) =>
    apiFetch<Workspace>('/api/v1/workspaces', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  members: (workspaceId: string) =>
    apiFetch<WorkspaceMemberDetail[]>(`/api/v1/workspaces/${workspaceId}/members`),
};

// --- Meetings ---
export const meetingsApi = {
  list: () => apiFetch<Meeting[]>('/api/v1/meetings'),
  create: (body: CreateMeetingRequest) =>
    apiFetch<Meeting>('/api/v1/meetings', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getByCode: (joinCode: string) =>
    apiFetch<Meeting>(`/api/v1/meetings/code/${encodeURIComponent(joinCode)}`),
  join: (meetingId: string, body: JoinMeetingRequest = {}) =>
    apiFetch<JoinMeetingResponse>(`/api/v1/meetings/${meetingId}/join`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  participants: (meetingId: string) =>
    apiFetch<MeetingParticipant[]>(`/api/v1/meetings/${meetingId}/participants`),
  admit: (meetingId: string, userId: string) =>
    apiFetch<MeetingParticipant>(`/api/v1/meetings/${meetingId}/participants/${userId}/admit`, {
      method: 'POST',
    }),
  reject: (meetingId: string, userId: string) =>
    apiFetch<MeetingParticipant>(`/api/v1/meetings/${meetingId}/participants/${userId}/reject`, {
      method: 'POST',
    }),
  muteAll: (meetingId: string) =>
    apiFetch<ModerationSummary>(`/api/v1/meetings/${meetingId}/moderation/mute-all`, {
      method: 'POST',
    }),
  lockMeeting: (meetingId: string, locked: boolean) =>
    apiFetch<Meeting>(`/api/v1/meetings/${meetingId}/moderation/lock`, {
      method: 'POST',
      body: JSON.stringify({ is_locked: locked }),
    }),
};

// --- Conversations & Attachments ---
export const conversationsApi = {
  list: () => apiFetch<ConversationSummary[]>('/api/v1/conversations'),
  createDm: (participantId: string, workspaceId?: string) =>
    apiFetch<ConversationSummary>('/api/v1/conversations', {
      method: 'POST',
      body: JSON.stringify({
        kind: 'dm',
        participant_ids: [participantId],
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      }),
    }),
  createGroup: (title: string, participantIds: string[], workspaceId?: string) =>
    apiFetch<ConversationSummary>('/api/v1/conversations', {
      method: 'POST',
      body: JSON.stringify({
        kind: 'group',
        title,
        participant_ids: participantIds,
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      }),
    }),
  messages: (conversationId: string) =>
    apiFetch<ChatMessage[]>(`/api/v1/conversations/${conversationId}/messages`),
  sendMessage: (
    conversationId: string,
    payload: {
      body: string;
      attachment_ids?: string[];
      gif_url?: string;
      scheduled_for?: string;
    }
  ) =>
    apiFetch<ChatMessage>(`/api/v1/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleReaction: (conversationId: string, messageId: string, emoji: string) =>
    apiFetch<ChatMessage>(`/api/v1/conversations/${conversationId}/messages/${messageId}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    }),
  updateBackground: (conversationId: string, backgroundTheme: string) =>
    apiFetch<ConversationSummary>(`/api/v1/conversations/${conversationId}`, {
      method: 'PATCH',
      body: JSON.stringify({ background_theme: backgroundTheme }),
    }),
};

export const attachmentsApi = {
  presign: (file: File, conversationId?: string) =>
    apiFetch<PresignAttachmentResponse>('/api/v1/attachments/presign', {
      method: 'POST',
      body: JSON.stringify({
        file_name: file.name,
        content_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      }),
    }),
  uploadToPresignedUrl: async (url: string, file: File, headers?: Record<string, string>) => {
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        ...headers,
      },
      body: file,
    });
    if (!res.ok) {
      throw new ApiError(res.status, `File upload failed (${res.status})`);
    }
  },
  complete: (attachmentId: string) =>
    apiFetch<{ id: string; download_url?: string }>(`/api/v1/attachments/${attachmentId}/complete`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  getDownloadUrl: (attachmentId: string) =>
    apiFetch<{ download_url: string }>(`/api/v1/attachments/${attachmentId}/download`),
};

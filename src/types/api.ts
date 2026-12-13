export type UserStatus = 'active' | 'suspended' | 'deactivated';
export type WorkspaceRole = 'member' | 'host' | 'admin' | 'owner';
export type MeetingRole = 'guest' | 'participant' | 'cohost' | 'host' | 'admin' | 'owner';
export type MeetingStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
export type MeetingType = 'instant' | 'scheduled' | 'recurring';
export type WaitingStatus = 'admitted' | 'waiting' | 'rejected';
export type LiveKitTrackSource = 'camera' | 'microphone' | 'screen_share' | 'screen_share_audio';

export interface UserProfile {
  id: string;
  email: string;
  email_verified: boolean;
  display_name: string;
  avatar_url?: string | null;
  status: UserStatus;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  session_id: string;
  user: UserProfile;
}

export interface RegisterResponse {
  auth: AuthTokenResponse;
  verification_token_dev?: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
  device_name?: string | null;
}

export interface RegisterRequest {
  email: string;
  password: string;
  display_name: string;
  device_name?: string | null;
}

export interface MessageAck {
  message: string;
}

export interface UserSession {
  id: string;
  user_id: string;
  device_name?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  last_seen_at: string;
  created_at: string;
  revoked_at?: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface WorkspaceWithRole {
  workspace: Workspace;
  role: WorkspaceRole;
}

export interface WorkspaceMemberDetail {
  id: string;
  workspace_id: string;
  user_id: string;
  email: string;
  display_name: string;
  avatar_url?: string | null;
  role: WorkspaceRole;
  created_at: string;
}

export interface CreateWorkspaceRequest {
  name: string;
  slug: string;
}

export interface CreateMeetingRequest {
  workspace_id?: string | null;
  title: string;
  description?: string | null;
  meeting_type?: MeetingType | null;
  scheduled_start_at?: string | null;
  scheduled_end_at?: string | null;
  timezone?: string | null;
  rrule?: string | null;
  password?: string | null;
  waiting_room_enabled?: boolean | null;
  max_participants?: number | null;
  mute_on_entry?: boolean | null;
  allow_participant_publish?: boolean | null;
  allow_screen_share?: boolean | null;
  allow_chat?: boolean | null;
  allow_guest_join?: boolean | null;
  allow_participant_media_control?: boolean | null;
  invitee_emails?: string[] | null;
}

export interface Meeting {
  id: string;
  workspace_id: string;
  host_id: string;
  title: string;
  description?: string | null;
  join_code: string;
  meeting_type: MeetingType;
  status: MeetingStatus;
  waiting_room_enabled: boolean;
  is_locked: boolean;
  max_participants: number;
  mute_on_entry: boolean;
  allow_participant_publish: boolean;
  allow_screen_share: boolean;
  allow_chat: boolean;
  allow_guest_join: boolean;
  allow_participant_media_control: boolean;
  scheduled_start_at?: string | null;
  scheduled_end_at?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  timezone: string;
  rrule?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface JoinMeetingRequest {
  guest_name?: string | null;
  guest_token?: string | null;
  password?: string | null;
}

export interface IceServerInfo {
  urls: string[];
  username?: string | null;
  credential?: string | null;
}

export interface LiveKitPermissionProfile {
  room_join: boolean;
  can_publish: boolean;
  can_subscribe: boolean;
  can_publish_data: boolean;
  can_publish_sources: LiveKitTrackSource[];
  room_admin: boolean;
}

export interface JoinMeetingResponse {
  admitted: boolean;
  waiting_status: WaitingStatus;
  meeting: Meeting;
  role: MeetingRole;
  identity: string;
  guest_token?: string | null;
  room_name?: string | null;
  livekit_url?: string | null;
  livekit_token?: string | null;
  permissions?: LiveKitPermissionProfile | null;
  ice_servers: IceServerInfo[];
}

export interface MeetingParticipant {
  id: string;
  meeting_id: string;
  user_id?: string | null;
  display_name?: string | null;
  guest_name?: string | null;
  guest_identifier?: string | null;
  role: MeetingRole;
  waiting_status: WaitingStatus;
  is_server_muted: boolean;
  push_to_talk_only: boolean;
  can_publish_override?: boolean | null;
  joined_at?: string | null;
  left_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ModerationSummary {
  affected_count: number;
  livekit_synced: boolean;
}

// Conversation & Messaging types (for /api/v1/conversations, /api/v1/attachments/*, /ws/conversations/{id})
export interface ConversationSummary {
  id: string;
  workspace_id?: string;
  kind?: 'dm' | 'group' | 'meeting' | string;
  title?: string | null;
  unread_count?: number;
  last_message?: ChatMessage | null;
  last_message_preview?: string | null;
  last_message_at?: string | null;
  participants?: Array<{
    user_id: string;
    display_name: string;
    avatar_url?: string | null;
    status?: UserStatus;
  }>;
  background_theme?: string | null;
  updated_at?: string;
  created_at?: string;
}

export interface AttachmentInfo {
  id: string;
  file_name: string;
  content_type?: string;
  size_bytes?: number;
  download_url?: string;
}

export interface MessageReaction {
  emoji: string;
  count: number;
  user_ids?: string[];
  reacted_by_me?: boolean;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name?: string;
  sender_avatar?: string | null;
  body: string;
  gif_url?: string | null;
  attachments?: AttachmentInfo[];
  reactions?: MessageReaction[];
  scheduled_for?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface PresignAttachmentResponse {
  attachment_id: string;
  upload_url: string;
  headers?: Record<string, string>;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
  message?: string;
}

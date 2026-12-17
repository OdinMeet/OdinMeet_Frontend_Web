export type UserStatus = 'active' | 'away' | 'busy' | 'dnd' | 'suspended' | 'deactivated';
export type PresenceStatus =
  | 'free'
  | 'grinding'
  | 'not_available'
  | 'bye'
  | 'online'
  | 'away'
  | 'busy'
  | 'dnd'
  | 'offline';
export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'guest';
export type MeetingRole = 'host' | 'cohost' | 'participant' | 'guest';
export type MeetingType = 'instant' | 'scheduled' | 'recurring';
export type MeetingStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
export type WaitingStatus = 'waiting' | 'admitted' | 'rejected' | 'left';
export type SpeakingRequestStatus = 'pending' | 'approved' | 'rejected';
export type ConversationKind = 'direct' | 'group' | 'meeting' | 'dm';
export type MessageType = 'text' | 'gif' | 'file' | 'system';
export type ScheduledMessageStatus = 'pending' | 'processing' | 'sent' | 'cancelled' | 'failed';
export type AttachmentStatus = 'pending' | 'uploaded' | 'deleted';
export type MediaType = 'video' | 'audio' | 'stream';
export type ExternalCalendarProvider = 'google' | 'microsoft';

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    request_id?: string;
  };
  message?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  email_verified: boolean;
  display_name: string;
  avatar_url?: string | null;
  status: UserStatus;
  created_at: string;
}

export interface UserSession {
  id: string;
  user_id: string;
  device_name?: string | null;
  user_agent?: string | null;
  ip_address?: string | null;
  revoked_at?: string | null;
  last_seen_at: string;
  created_at: string;
}

export interface PresenceState {
  user_id: string;
  status: PresenceStatus | string;
  updated_at: string;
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

export interface MessageAck {
  message: string;
}

export interface PasswordResetInitResponse {
  message: string;
  reset_token_dev?: string | null;
}

export interface OidcAuthorizeResponse {
  provider: string;
  url: string;
  state: string;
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

export interface WorkspaceInvitation {
  id: string;
  workspace_id: string;
  email: string;
  role: WorkspaceRole;
  invited_by: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expires_at: string;
  accepted_at?: string | null;
  created_at: string;
}

export interface InvitationCreatedResponse {
  invitation: WorkspaceInvitation;
  invitation_token_dev?: string | null;
}

export interface AuditLog {
  id: string;
  workspace_id?: string | null;
  actor_id?: string | null;
  action: string;
  target_type: string;
  target_id?: string | null;
  metadata: Record<string, unknown>;
  ip_address?: string | null;
  created_at: string;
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
  timezone: string;
  rrule?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface CreateMeetingRequest {
  workspace_id?: string;
  title: string;
  description?: string;
  meeting_type?: MeetingType;
  password?: string;
  waiting_room_enabled?: boolean;
  max_participants?: number;
  mute_on_entry?: boolean;
  allow_participant_publish?: boolean;
  allow_screen_share?: boolean;
  allow_chat?: boolean;
  allow_guest_join?: boolean;
  allow_participant_media_control?: boolean;
  scheduled_start_at?: string;
  scheduled_end_at?: string;
  timezone?: string;
  rrule?: string;
  invitee_emails?: string[];
}

export interface UpdateMeetingRequest {
  title?: string;
  description?: string | null;
  password?: string | null;
  waiting_room_enabled?: boolean;
  is_locked?: boolean;
  max_participants?: number;
  mute_on_entry?: boolean;
  allow_participant_publish?: boolean;
  allow_screen_share?: boolean;
  allow_chat?: boolean;
  allow_guest_join?: boolean;
  allow_participant_media_control?: boolean;
  scheduled_start_at?: string | null;
  scheduled_end_at?: string | null;
  timezone?: string;
  rrule?: string | null;
}

export interface IceServerInfo {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface LiveKitPermissionProfile {
  can_publish: boolean;
  can_subscribe: boolean;
  can_publish_data: boolean;
  can_publish_sources: string[];
  hidden: boolean;
  recorder: boolean;
  room_admin: boolean;
}

export interface JoinMeetingResponse {
  admitted: boolean;
  waiting_status: WaitingStatus;
  meeting: Meeting;
  role: MeetingRole;
  identity: string;
  guest_token?: string;
  livekit_url?: string;
  livekit_token?: string;
  room_name?: string;
  permissions?: LiveKitPermissionProfile;
  ice_servers?: IceServerInfo[];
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

export interface SpeakingRequest {
  id: string;
  meeting_id: string;
  user_id?: string | null;
  participant_identity: string;
  status: SpeakingRequestStatus;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface ModerationSummary {
  affected_count: number;
  livekit_synced: boolean;
}

export interface MediaSession {
  id: string;
  meeting_id: string;
  media_url: string;
  media_type: MediaType;
  title?: string | null;
  duration_ms?: number | null;
  position_ms: number;
  is_playing: boolean;
  playback_rate: number;
  revision: number;
  controlled_by?: string | null;
  updated_at: string;
  created_at: string;
}

export interface BackgroundSpec {
  kind: 'none' | 'preset' | 'color' | 'gradient' | 'image';
  preset_id?: string;
  color?: string;
  gradient?: string;
  image_url?: string;
}

export interface BackgroundResponse {
  conversation_id: string;
  conversation_background: BackgroundSpec | Record<string, unknown>;
  personal_background?: BackgroundSpec | Record<string, unknown> | null;
}

export interface Conversation {
  id: string;
  workspace_id?: string | null;
  kind: ConversationKind;
  title?: string | null;
  meeting_id?: string | null;
  dm_pair_key?: string | null;
  background: BackgroundSpec | Record<string, unknown>;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface ConversationSummary {
  conversation: Conversation;
  unread_count: number;
}

export interface ConversationMemberProfile {
  id: string;
  conversation_id: string;
  user_id: string;
  display_name: string;
  email: string;
  avatar_url?: string | null;
  role: string;
  last_read_message_id?: string | null;
  last_read_at?: string | null;
  joined_at: string;
}

export interface Attachment {
  id: string;
  workspace_id?: string | null;
  meeting_id?: string | null;
  conversation_id?: string | null;
  uploaded_by: string;
  message_id?: string | null;
  object_key: string;
  bucket: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  status: AttachmentStatus;
  created_at: string;
  uploaded_at?: string | null;
  deleted_at?: string | null;
}

export interface PresignUploadResponse {
  attachment: Attachment;
  upload_url: string;
  expires_in_secs: number;
}

export interface PresignDownloadResponse {
  attachment: Attachment;
  download_url: string;
  expires_in_secs: number;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  reply_to_id?: string | null;
  message_type: MessageType;
  body: string;
  mentions: string[];
  metadata: Record<string, unknown>;
  client_msg_id?: string | null;
  edited_at?: string | null;
  deleted_at?: string | null;
  created_at: string;
  attachments?: Attachment[];
  reactions?: MessageReaction[];
}

export interface ScheduledMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  reply_to_id?: string | null;
  message_type: MessageType;
  body: string;
  mentions: string[];
  metadata: Record<string, unknown>;
  attachment_ids: string[];
  scheduled_for: string;
  status: ScheduledMessageStatus;
  sent_message_id?: string | null;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PinnedMessageItem {
  conversation_id: string;
  message_id: string;
  pinned_by: string;
  pinned_at: string;
  sender_id: string;
  body: string;
  message_created_at: string;
}

export interface LinkPreviewResponse {
  url: string;
  title?: string | null;
  description?: string | null;
  image?: string | null;
}

export interface ReadReceiptResponse {
  conversation_id: string;
  user_id: string;
  last_read_message_id: string;
  read_at: string;
}

export interface CallInvite {
  id: string;
  caller_id: string;
  callee_id: string;
  conversation_id?: string | null;
  meeting_id: string;
  call_type: 'audio' | 'video' | string;
  status: 'ringing' | 'accepted' | 'declined' | 'ended' | 'missed' | string;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface PollOptionView {
  index: number;
  text: string;
  votes: number;
}

export interface MeetingPoll {
  id: string;
  meeting_id: string;
  created_by: string;
  question: string;
  options: PollOptionView[];
  is_closed: boolean;
  my_vote?: number | null;
  created_at: string;
  closed_at?: string | null;
}

export interface BreakoutRoom {
  id: string;
  meeting_id: string;
  name: string;
  livekit_room_name: string;
  status: string;
  enforce_assignments: boolean;
  created_by: string;
  created_at: string;
  closed_at?: string | null;
}

export interface BreakoutAssignment {
  breakout_room_id: string;
  user_id: string;
  assigned_at: string;
}

export interface JoinBreakoutResponse {
  breakout_room: BreakoutRoom;
  livekit_url: string;
  livekit_token: string;
}

export interface ReturnToMainRoomResponse {
  meeting_id: string;
  room_name: string;
  livekit_url: string;
  livekit_token: string;
  permissions: LiveKitPermissionProfile;
  ice_servers: IceServerInfo[];
}

export interface BreakoutBroadcastResponse {
  rooms_notified: number;
  message: string;
}

export interface BreakoutRecallResponse {
  rooms_notified: number;
  grace_secs: number;
}

export interface RecordingRecord {
  id: string;
  meeting_id: string;
  workspace_id: string;
  egress_id?: string | null;
  object_key?: string | null;
  status: string;
  duration_secs?: number | null;
  size_bytes?: number | null;
  started_at: string;
  ended_at?: string | null;
  created_at: string;
}

export interface RecordingDownloadResponse {
  recording: RecordingRecord;
  download_url: string;
  stream_url: string;
  expires_in_secs: number;
}

export interface TranscriptSegment {
  id: string;
  meeting_id: string;
  speaker_user_id?: string | null;
  speaker_identity: string;
  speaker_name: string;
  text: string;
  language: string;
  start_ms?: number | null;
  end_ms?: number | null;
  confidence?: number | null;
  created_at: string;
}

export interface IngestCaptionResponse {
  stored: boolean;
  segment?: TranscriptSegment | null;
}

export interface MeetingSummary {
  id: string;
  meeting_id: string;
  generated_by?: string | null;
  provider: string;
  model: string;
  title: string;
  summary: string;
  key_points: string[];
  action_items: string[];
  decisions: string[];
  transcript_segment_count: number;
  created_at: string;
}

export interface CalendarConnection {
  id: string;
  user_id: string;
  provider: ExternalCalendarProvider | string;
  external_email?: string | null;
  expires_at?: string | null;
  scope?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CalendarAuthorizeResponse {
  provider: ExternalCalendarProvider;
  url: string;
  state: string;
}

export interface CalendarSyncResultItem {
  provider: string;
  external_event_id: string;
  synced_at: string;
}

export interface OccurrencesResponse {
  meeting_id: string;
  timezone: string;
  occurrences: string[];
}

export interface NotificationJob {
  id: string;
  workspace_id?: string | null;
  meeting_id?: string | null;
  user_id?: string | null;
  recipient_email: string;
  kind: string;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  max_attempts: number;
  run_at: string;
  last_error?: string | null;
  sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  kind: string;
  endpoint: string;
  p256dh?: string | null;
  auth_secret?: string | null;
  device_token?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminOverviewStats {
  total_users: number;
  active_users: number;
  total_workspaces: number;
  total_meetings: number;
  live_meetings: number;
  total_conversations: number;
  total_groups: number;
  total_messages_count: number;
}

export interface AdminUserView {
  id: string;
  email: string;
  email_verified: boolean;
  display_name: string;
  avatar_url?: string | null;
  status: string;
  is_platform_admin: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminWorkspaceView {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  member_count: number;
  meeting_count: number;
  created_at: string;
  updated_at: string;
}

export interface AdminConversationView {
  id: string;
  workspace_id?: string | null;
  kind: string;
  title?: string | null;
  meeting_id?: string | null;
  created_by: string;
  member_count: number;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface AdminActionAck {
  ok: boolean;
  message: string;
  revoked_sessions?: number;
}

export interface GiphyItem {
  id: string;
  title: string;
  preview_url: string;
  gif_url: string;
}

export interface GiphySearchResponse {
  configured: boolean;
  items: GiphyItem[];
}

export interface RealtimeEnvelope {
  id: string;
  channel: string;
  timestamp: string;
  event: {
    type: string;
    data: Record<string, unknown>;
  };
}

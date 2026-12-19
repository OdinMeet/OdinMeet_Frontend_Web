import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart2,
  Check,
  Columns2,
  Copy,
  Film,
  Focus,
  Grid,
  Hand,
  LayoutGrid,
  Link2,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Paperclip,
  Pencil,
  PhoneOff,
  Pin,
  Radio,
  Reply,
  RotateCcw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Smile,
  Trash2,
  Unlock,
  UserMinus,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type LocalParticipant,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import {
  ApiError,
  LIVEKIT_URL,
  attachmentsApi,
  breakoutsApi,
  conversationsApi,
  mediaApi,
  meetingsApi,
} from '../lib/api';
import { connectWebSocket, unwrapRealtimeEvent, type WsSubscription } from '../lib/ws';
import type {
  Attachment,
  BreakoutRoom,
  ChatMessage,
  JoinMeetingResponse,
  MediaSession,
  MediaType,
  MeetingParticipant,
  MeetingRole,
  MessageReaction,
  SpeakingRequest,
  UserProfile,
} from '../types/api';
import { Avatar } from './Avatar';
import {
  AttachmentItemView,
  AttachmentLightboxModal,
  type PreviewLightboxTarget,
} from './AttachmentPreview';
import { BreakoutsPanel, PollsPanel, RecordingsPanel } from './MeetingPanels';
import { GiphyPicker } from './GiphyPicker';
import { SharedMediaPlayer, normalizeMediaUrl } from './SharedMediaPlayer';
import {
  shouldUseNativeLiveKit,
  tauriInvoke,
  tauriListen,
  type NativeParticipantInfo,
  type NativeVideoFrameEvent,
} from '../lib/tauriLivekit';

type DrawerTab = 'chat' | 'participants' | 'polls' | 'breakouts' | 'recordings';
type MeetingViewLayout = 'gallery' | 'spotlight' | 'sidebar';

const MEETING_QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '👏', '✅', '🚀'];

interface MeetingChatItem {
  id: string;
  sender_id?: string;
  sender_name: string;
  body: string;
  message_type?: 'text' | 'gif' | 'file' | 'system';
  reply_to_id?: string | null;
  metadata?: Record<string, unknown>;
  attachments?: Attachment[];
  reactions?: MessageReaction[];
  edited_at?: string | null;
  created_at?: string;
  timestamp: string;
  is_mine?: boolean;
}

interface ParticipantTileProps {
  participant: Participant;
  isSpeaking: boolean;
  isLocal: boolean;
  compact?: boolean;
  isPinned?: boolean;
  onClick?: () => void;
}

const ParticipantTile: React.FC<ParticipantTileProps> = ({
  participant,
  isSpeaking,
  isLocal,
  compact = false,
  isPinned = false,
  onClick,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    const syncTracks = () => {
      const camPub = participant.getTrackPublication(Track.Source.Camera);
      const micPub = participant.getTrackPublication(Track.Source.Microphone);

      setIsMicOn(Boolean(micPub && !micPub.isMuted));

      const chosenTrack = camPub?.track;
      const isSubscribedOrLocal = chosenTrack && (isLocal || camPub?.isSubscribed);

      if (chosenTrack && isSubscribedOrLocal && videoRef.current && !chosenTrack.isMuted) {
        chosenTrack.attach(videoRef.current);
        setHasVideo(true);
      } else {
        if (videoRef.current) {
          chosenTrack?.detach(videoRef.current);
        }
        setHasVideo(false);
      }
    };

    syncTracks();
    participant.on('trackMuted', syncTracks);
    participant.on('trackUnmuted', syncTracks);
    participant.on('trackSubscribed', syncTracks);
    participant.on('trackUnsubscribed', syncTracks);
    participant.on('localTrackPublished', syncTracks);
    participant.on('localTrackUnpublished', syncTracks);

    return () => {
      participant.off('trackMuted', syncTracks);
      participant.off('trackUnmuted', syncTracks);
      participant.off('trackSubscribed', syncTracks);
      participant.off('trackUnsubscribed', syncTracks);
      participant.off('localTrackPublished', syncTracks);
      participant.off('localTrackUnpublished', syncTracks);
      if (el) {
        participant.getTrackPublication(Track.Source.Camera)?.track?.detach(el);
      }
    };
  }, [participant, isLocal]);

  const displayName = participant.name || participant.identity || 'Participant';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      title={onClick ? (isPinned ? 'Click to unpin' : 'Click to spotlight') : undefined}
      style={{
        position: 'relative',
        borderRadius: compact ? 10 : 14,
        overflow: 'hidden',
        background: 'var(--bg-dark-tile)',
        border: isSpeaking
          ? '2px solid var(--speaker-ring)'
          : isPinned
            ? '2px solid #D1B05A'
            : '1px solid rgba(255,255,255,0.1)',
        boxShadow: isSpeaking ? '0 0 0 1px rgba(209, 176, 90, 0.35)' : 'none',
        minHeight: compact ? 96 : 190,
        height: compact ? 106 : '100%',
        width: compact ? 168 : '100%',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: hasVideo ? 'block' : 'none',
        }}
      />

      {!hasVideo && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <Avatar name={displayName} size={compact ? 36 : 64} />
        </div>
      )}

      {/* Pin indicator */}
      {isPinned && (
        <div
          style={{
            position: 'absolute',
            left: 8,
            top: 8,
            padding: '2px 7px',
            borderRadius: 9999,
            background: '#D1B05A',
            color: '#0C181F',
            fontSize: 10,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
          }}
        >
          <Pin size={10} /> {compact ? '' : 'Pinned'}
        </div>
      )}

      {/* Name badge */}
      <div
        style={{
          position: 'absolute',
          left: compact ? 6 : 10,
          bottom: compact ? 6 : 10,
          maxWidth: compact ? 'calc(100% - 40px)' : 'calc(100% - 56px)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          padding: compact ? '2px 7px' : '4px 10px',
          borderRadius: 8,
          background: 'rgba(17, 21, 18, 0.76)',
          backdropFilter: 'blur(6px)',
          color: '#ffffff',
          fontSize: compact ? 10.5 : 12,
          fontWeight: 500,
        }}
      >
        {displayName}
        {isLocal ? ' (You)' : ''}
        {!compact && isSpeaking ? ' • Speaking' : ''}
      </div>

      {/* Mic status badge */}
      <div
        style={{
          position: 'absolute',
          right: compact ? 6 : 10,
          bottom: compact ? 6 : 10,
          width: compact ? 22 : 28,
          height: compact ? 22 : 28,
          borderRadius: 9999,
          background: isSpeaking ? 'var(--speaker-ring)' : 'rgba(17, 21, 18, 0.76)',
          color: isSpeaking ? '#0C181F' : '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        aria-label={isMicOn ? 'Microphone on' : 'Microphone muted'}
      >
        {isMicOn ? <Mic size={compact ? 11 : 14} /> : <MicOff size={compact ? 11 : 14} />}
      </div>
    </div>
  );
};

interface NativeParticipantTileProps {
  participant: NativeParticipantInfo;
  frame?: NativeVideoFrameEvent;
  isSpeaking: boolean;
  compact?: boolean;
  isPinned?: boolean;
  onClick?: () => void;
}

const NativeParticipantTile: React.FC<NativeParticipantTileProps> = ({
  participant,
  frame,
  isSpeaking,
  compact = false,
  isPinned = false,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const showVideo = Boolean(frame && !participant.is_cam_muted && frame.width > 0 && frame.height > 0);
  const isMicOn = !participant.is_mic_muted;
  const displayName = participant.name || participant.identity || 'Participant';

  useEffect(() => {
    if (!showVideo || !frame || !canvasRef.current) return;
    const canvas = canvasRef.current;
    if (canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas.width = frame.width;
      canvas.height = frame.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      const binary = atob(frame.rgba_b64);
      const expectedLen = frame.width * frame.height * 4;
      if (binary.length !== expectedLen) return;
      const bytes = new Uint8ClampedArray(expectedLen);
      for (let i = 0; i < expectedLen; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      ctx.putImageData(new ImageData(bytes, frame.width, frame.height), 0, 0);
    } catch {
      // Ignore malformed video frame
    }
  }, [frame, showVideo]);

  return (
    <div
      onClick={onClick}
      style={{
        position: 'relative',
        borderRadius: compact ? 12 : 16,
        overflow: 'hidden',
        background: '#171b18',
        border: isSpeaking
          ? '2px solid var(--speaker-ring)'
          : isPinned
            ? '2px solid rgba(209, 176, 90, 0.7)'
            : '1px solid rgba(255,255,255,0.08)',
        boxShadow: isSpeaking ? '0 0 0 1px rgba(209, 176, 90, 0.35)' : 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: compact ? 148 : '100%',
        height: compact ? 92 : '100%',
        minHeight: compact ? 92 : 210,
        flexShrink: 0,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: showVideo ? 'block' : 'none',
          transform: participant.is_local ? 'scaleX(-1)' : 'none',
        }}
      />
      {!showVideo && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: compact ? 4 : 10,
          }}
        >
          <Avatar name={displayName} size={compact ? 38 : 72} />
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          left: compact ? 6 : 10,
          bottom: compact ? 6 : 10,
          maxWidth: compact ? 'calc(100% - 40px)' : 'calc(100% - 56px)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          padding: compact ? '2px 7px' : '4px 10px',
          borderRadius: 8,
          background: 'rgba(17, 21, 18, 0.76)',
          backdropFilter: 'blur(6px)',
          color: '#ffffff',
          fontSize: compact ? 10.5 : 12,
          fontWeight: 500,
        }}
      >
        {displayName}
        {participant.is_local ? ' (You)' : ''}
        {!compact && isSpeaking ? ' • Speaking' : ''}
      </div>

      <div
        style={{
          position: 'absolute',
          right: compact ? 6 : 10,
          bottom: compact ? 6 : 10,
          width: compact ? 22 : 28,
          height: compact ? 22 : 28,
          borderRadius: 9999,
          background: isSpeaking ? 'var(--speaker-ring)' : 'rgba(17, 21, 18, 0.76)',
          color: isSpeaking ? '#0C181F' : '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        aria-label={isMicOn ? 'Microphone on' : 'Microphone muted'}
      >
        {isMicOn ? <Mic size={compact ? 11 : 14} /> : <MicOff size={compact ? 11 : 14} />}
      </div>
    </div>
  );
};

interface ScreenShareTileProps {
  participant: Participant;
  isLocal: boolean;
  mini?: boolean;
}

const ScreenShareTile: React.FC<ScreenShareTileProps> = ({
  participant,
  isLocal,
  mini = false,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    const syncScreen = () => {
      const pub = participant.getTrackPublication(Track.Source.ScreenShare);
      const track = pub?.track;
      const ready = track && (isLocal || pub?.isSubscribed) && !track.isMuted;
      if (ready && videoRef.current) {
        track.attach(videoRef.current);
      } else if (videoRef.current) {
        track?.detach(videoRef.current);
      }
    };
    syncScreen();
    participant.on('trackSubscribed', syncScreen);
    participant.on('trackUnsubscribed', syncScreen);
    participant.on('trackMuted', syncScreen);
    participant.on('trackUnmuted', syncScreen);
    participant.on('localTrackPublished', syncScreen);
    participant.on('localTrackUnpublished', syncScreen);
    return () => {
      participant.off('trackSubscribed', syncScreen);
      participant.off('trackUnsubscribed', syncScreen);
      participant.off('trackMuted', syncScreen);
      participant.off('trackUnmuted', syncScreen);
      participant.off('localTrackPublished', syncScreen);
      participant.off('localTrackUnpublished', syncScreen);
      if (el) {
        participant.getTrackPublication(Track.Source.ScreenShare)?.track?.detach(el);
      }
    };
  }, [participant, isLocal]);

  const owner = participant.name || participant.identity || 'Presenter';

  return (
    <div
      style={{
        position: 'relative',
        flex: 1,
        minHeight: mini ? 140 : 340,
        maxHeight: mini ? 170 : undefined,
        borderRadius: mini ? 10 : 16,
        overflow: 'hidden',
        background: '#050607',
        border: '1.5px solid rgba(209, 176, 90, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: 'block',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 10,
          top: 10,
          padding: '3px 9px',
          borderRadius: 9999,
          background: 'rgba(12, 24, 31, 0.85)',
          border: '1px solid rgba(209, 176, 90, 0.6)',
          color: '#D1B05A',
          fontSize: mini ? 10 : 11.5,
          fontWeight: 600,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
        }}
      >
        <MonitorUp size={mini ? 11 : 13} />
        {owner}
        {isLocal ? ' (You)' : ''} • Screen Share
      </div>
    </div>
  );
};

interface MeetingRoomProps {
  joinData: JoinMeetingResponse;
  initialMode?: 'audio' | 'video' | 'screen';
  initialMicEnabled?: boolean;
  initialCamEnabled?: boolean;
  currentUser?: UserProfile | null;
  minimized?: boolean;
  onMinimize?: () => void;
  onMaximize?: () => void;
  onLeave: () => void;
}

export const MeetingRoom: React.FC<MeetingRoomProps> = ({
  joinData,
  initialMode = 'video',
  initialMicEnabled = true,
  initialCamEnabled,
  currentUser,
  minimized = false,
  onMinimize,
  onMaximize,
  onLeave,
}) => {
  const [meeting, setMeeting] = useState(joinData.meeting);
  const [waitingStatus, setWaitingStatus] = useState(joinData.waiting_status);
  const [permissions, setPermissions] = useState(joinData.permissions);
  const [drawer, setDrawer] = useState<DrawerTab | null>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 860 ? null : 'chat'
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [viewLayout, setViewLayout] = useState<MeetingViewLayout>('gallery');
  const [pinnedIdentity, setPinnedIdentity] = useState<string | null>(null);
  const [lastSpeakerIdentity, setLastSpeakerIdentity] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Draggable minimized PiP position
  const [miniPos, setMiniPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 24 };
    return {
      x: Math.max(12, window.innerWidth - 372),
      y: Math.max(12, window.innerHeight - 330),
    };
  });
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const miniCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!minimized) return;
    const clampPos = () => {
      const cardW = miniCardRef.current?.offsetWidth || 352;
      const cardH = miniCardRef.current?.offsetHeight || 280;
      setMiniPos((prev) => ({
        x: Math.max(8, Math.min(prev.x, window.innerWidth - cardW - 8)),
        y: Math.max(8, Math.min(prev.y, window.innerHeight - cardH - 8)),
      }));
    };
    clampPos();
    window.addEventListener('resize', clampPos);
    return () => window.removeEventListener('resize', clampPos);
  }, [minimized]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st.dragging) return;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      const cardW = miniCardRef.current?.offsetWidth || 352;
      const cardH = miniCardRef.current?.offsetHeight || 280;
      const nextX = Math.max(8, Math.min(st.origX + dx, window.innerWidth - cardW - 8));
      const nextY = Math.max(8, Math.min(st.origY + dy, window.innerHeight - cardH - 8));
      setMiniPos({ x: nextX, y: nextY });
    };
    const onPointerUp = () => {
      dragStateRef.current.dragging = false;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  // Active LiveKit connection target (main room or breakout room)
  const [activeRoomTarget, setActiveRoomTarget] = useState<{
    url: string;
    token: string | undefined;
    breakout: BreakoutRoom | null;
  }>({
    url: joinData.livekit_url || LIVEKIT_URL,
    token: joinData.livekit_token,
    breakout: null,
  });

  // LiveKit state
  const usingNativeLk = useMemo(() => shouldUseNativeLiveKit(), []);
  const roomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement>(null);
  const [connected, setConnected] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [nativeParticipants, setNativeParticipants] = useState<NativeParticipantInfo[]>([]);
  const [nativeFrames, setNativeFrames] = useState<Record<string, NativeVideoFrameEvent>>({});
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<Set<string>>(new Set());
  const initialMediaRef = useRef({
    mic: initialMicEnabled,
    cam: initialCamEnabled ?? initialMode === 'video',
  });
  const [micEnabled, setMicEnabled] = useState(initialMicEnabled);
  const [camEnabled, setCamEnabled] = useState(initialCamEnabled ?? initialMode === 'video');
  const [screenEnabled, setScreenEnabled] = useState(false);

  // Screen share options popover
  const [showShareOptions, setShowShareOptions] = useState(false);
  const [shareResolution, setShareResolution] = useState<'1080p' | '720p'>('1080p');
  const [shareAudio, setShareAudio] = useState(true);

  // Persistent meeting chat + WS
  const wsRef = useRef<WsSubscription | null>(null);
  const leftOnceRef = useRef(false);

  const performLeave = useCallback(async () => {
    if (leftOnceRef.current) return;
    leftOnceRef.current = true;
    try {
      if (usingNativeLk) {
        await tauriInvoke('lk_disconnect').catch(() => {});
      } else {
        roomRef.current?.localParticipant.trackPublications.forEach((pub) => {
          pub.track?.stop();
        });
        await roomRef.current?.disconnect().catch(() => {});
      }
    } catch {
      // Ignore disconnect errors
    }
    await meetingsApi.leave(meeting.id, joinData.guest_token).catch(() => {});
    onLeave();
  }, [joinData.guest_token, meeting.id, onLeave, usingNativeLk]);

  const performEndForAll = useCallback(async () => {
    if (leftOnceRef.current) return;
    leftOnceRef.current = true;
    try {
      if (usingNativeLk) {
        await tauriInvoke('lk_disconnect').catch(() => {});
      } else {
        roomRef.current?.localParticipant.trackPublications.forEach((pub) => {
          pub.track?.stop();
        });
        await roomRef.current?.disconnect().catch(() => {});
      }
    } catch {
      // Ignore disconnect errors
    }
    await meetingsApi.end(meeting.id).catch(() => meetingsApi.leave(meeting.id, joinData.guest_token).catch(() => {}));
    onLeave();
  }, [joinData.guest_token, meeting.id, onLeave, usingNativeLk]);

  useEffect(() => {
    const onUnload = () => {
      if (!leftOnceRef.current) {
        meetingsApi.leaveKeepalive(meeting.id, joinData.guest_token);
      }
    };
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
    };
  }, [joinData.guest_token, meeting.id]);
  const [meetingConvId, setMeetingConvId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<MeetingChatItem[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [chatReplyTo, setChatReplyTo] = useState<MeetingChatItem | null>(null);
  const [chatEditingId, setChatEditingId] = useState<string | null>(null);
  const [chatEditDraft, setChatEditDraft] = useState('');
  const [chatReactPickerId, setChatReactPickerId] = useState<string | null>(null);
  const [chatShowEmoji, setChatShowEmoji] = useState(false);
  const [chatShowGif, setChatShowGif] = useState(false);
  const [chatSelectedGif, setChatSelectedGif] = useState<string | null>(null);
  const [chatLightboxTarget, setChatLightboxTarget] = useState<PreviewLightboxTarget | null>(null);
  const [chatPendingAtts, setChatPendingAtts] = useState<Array<{ id: string; name: string }>>([]);
  const [chatUploading, setChatUploading] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollEndRef = useRef<HTMLDivElement | null>(null);

  // Participants & Moderation
  const [backendParticipants, setBackendParticipants] = useState<MeetingParticipant[]>([]);
  const [speakingRequests, setSpeakingRequests] = useState<SpeakingRequest[]>([]);
  const [moderating, setModerating] = useState(false);

  // Shared Media Sync
  const [showMediaPanel, setShowMediaPanel] = useState(false);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaTypeInput, setMediaTypeInput] = useState<MediaType>('video');
  const [sharedMedia, setSharedMedia] = useState<MediaSession | null>(null);
  const sharedMediaRef = useRef<MediaSession | null>(null);
  sharedMediaRef.current = sharedMedia;

  const applyIncomingMediaSession = useCallback((incoming: MediaSession | null) => {
    if (!incoming) {
      setSharedMedia(null);
      return;
    }
    setSharedMedia((prev) => {
      if (!prev) return incoming;
      if (prev.id === incoming.id && incoming.revision <= prev.revision) {
        return prev;
      }
      return incoming;
    });
  }, []);

  // Studio Panels refresh signals
  const [pollsSignal, setPollsSignal] = useState(0);
  const [breakoutsSignal, setBreakoutsSignal] = useState(0);
  const [recordingsSignal, setRecordingsSignal] = useState(0);

  const isHostOrMod = useMemo(
    () => ['host', 'cohost', 'admin', 'owner'].includes(joinData.role),
    [joinData.role]
  );

  const canControlMedia = isHostOrMod || meeting.allow_participant_media_control;

  // Live meeting timer
  useEffect(() => {
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const formattedTimer = useMemo(() => {
    const mins = Math.floor(elapsedSec / 60);
    const secs = elapsedSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [elapsedSec]);

  // Connect LiveKit Room (re-runs on breakout switch)
  useEffect(() => {
    if (waitingStatus !== 'admitted' || !activeRoomTarget.token) return;

    if (usingNativeLk) {
      let cancelled = false;
      const unsubs: Array<() => void> = [];

      const connectNative = async () => {
        try {
          unsubs.push(
            await tauriListen<{ participants?: NativeParticipantInfo[] }>(
              'lk://connected',
              (payload) => {
                if (cancelled) return;
                setConnected(true);
                if (Array.isArray(payload?.participants)) {
                  setNativeParticipants(payload.participants);
                }
              }
            ),
            await tauriListen('lk://disconnected', () => {
              if (!cancelled) setConnected(false);
            }),
            await tauriListen<NativeParticipantInfo>('lk://participant_connected', (p) => {
              if (cancelled || !p?.identity) return;
              setNativeParticipants((prev) => {
                const idx = prev.findIndex((x) => x.identity === p.identity);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = { ...next[idx], ...p };
                  return next;
                }
                return [...prev, p];
              });
            }),
            await tauriListen<{ identity?: string }>('lk://participant_disconnected', (p) => {
              if (cancelled || !p?.identity) return;
              setNativeParticipants((prev) => prev.filter((x) => x.identity !== p.identity));
              setNativeFrames((prev) => {
                if (!(p.identity! in prev)) return prev;
                const next = { ...prev };
                delete next[p.identity!];
                return next;
              });
            }),
            await tauriListen<{ identities?: string[] }>('lk://active_speakers', (payload) => {
              if (cancelled) return;
              const ids = Array.isArray(payload?.identities) ? payload.identities : [];
              setActiveSpeakerIds(new Set(ids));
              if (ids[0]) setLastSpeakerIdentity(ids[0]);
            }),
            await tauriListen<{ topic?: string; payload?: string }>('lk://data_received', (ev) => {
              if (cancelled || ev?.topic !== 'media_sync' || !ev.payload) return;
              try {
                const parsed = JSON.parse(ev.payload) as {
                  type?: string;
                  data?: MediaSession;
                };
                if (parsed.type === 'media_state_updated' && parsed.data) {
                  applyIncomingMediaSession(parsed.data);
                } else if (parsed.type === 'media_cleared' || parsed.type === 'media_state_cleared') {
                  applyIncomingMediaSession(null);
                }
              } catch {
                // Ignore malformed frame
              }
            }),
            await tauriListen<NativeVideoFrameEvent>('lk://video_frame', (frame) => {
              if (cancelled || !frame?.participant_identity) return;
              setNativeFrames((prev) => ({
                ...prev,
                [frame.participant_identity]: frame,
              }));
            }),
            await tauriListen<{ message?: string }>('lk://error', (ev) => {
              if (!cancelled && ev?.message) {
                setError(ev.message);
              }
            })
          );

          if (cancelled) return;
          const initialList = await tauriInvoke<NativeParticipantInfo[]>('lk_connect', {
            url: activeRoomTarget.url,
            token: activeRoomTarget.token,
          });
          if (cancelled) {
            await tauriInvoke('lk_disconnect').catch(() => {});
            return;
          }
          setConnected(true);
          if (Array.isArray(initialList)) {
            setNativeParticipants(initialList);
          }

          if (permissions?.can_publish !== false) {
            if (initialMediaRef.current.mic) {
              await tauriInvoke('lk_set_mic_enabled', { enabled: true }).catch((e) => {
                setMicEnabled(false);
                setError(`Microphone error: ${e instanceof Error ? e.message : String(e)}`);
              });
            } else {
              setMicEnabled(false);
            }
            if (initialMediaRef.current.cam) {
              await tauriInvoke('lk_set_camera_enabled', { enabled: true }).catch((e) => {
                setCamEnabled(false);
                setError(`Camera error: ${e instanceof Error ? e.message : String(e)}`);
              });
            } else {
              setCamEnabled(false);
            }
          }
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }
      };

      void connectNative();

      return () => {
        cancelled = true;
        unsubs.forEach((u) => u());
        void tauriInvoke('lk_disconnect').catch(() => {});
      };
    }

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: {
        resolution: VideoPresets.h720.resolution,
      },
    });
    roomRef.current = room;

    const syncParticipants = () => {
      const list: Participant[] = [
        room.localParticipant,
        ...Array.from(room.remoteParticipants.values()),
      ];
      setParticipants(list);
    };

    const handleTrackSubscribed = (
      track: RemoteTrack,
      _pub: RemoteTrackPublication,
      _participant: RemoteParticipant
    ) => {
      if (track.kind === Track.Kind.Audio && audioContainerRef.current) {
        const el = track.attach();
        audioContainerRef.current.appendChild(el);
      }
      syncParticipants();
    };

    const handleTrackUnsubscribed = (track: RemoteTrack) => {
      track.detach().forEach((el) => el.remove());
      syncParticipants();
    };

    room
      .on(RoomEvent.ParticipantConnected, syncParticipants)
      .on(RoomEvent.ParticipantDisconnected, syncParticipants)
      .on(RoomEvent.TrackSubscribed, handleTrackSubscribed)
      .on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed)
      .on(RoomEvent.LocalTrackPublished, syncParticipants)
      .on(RoomEvent.LocalTrackUnpublished, syncParticipants)
      .on(RoomEvent.TrackMuted, syncParticipants)
      .on(RoomEvent.TrackUnmuted, syncParticipants)
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setActiveSpeakerIds(new Set(speakers.map((s) => s.identity)));
        const preferred =
          speakers.find((s) => s.identity !== room.localParticipant.identity) || speakers[0];
        if (preferred) {
          setLastSpeakerIdentity(preferred.identity);
        }
      })
      .on(RoomEvent.DataReceived, (payload, _p, _kind, topic) => {
        if (topic === 'media_sync') {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(payload)) as {
              type?: string;
              data?: MediaSession;
            };
            if (parsed.type === 'media_state_updated' && parsed.data) {
              applyIncomingMediaSession(parsed.data);
            } else if (parsed.type === 'media_cleared' || parsed.type === 'media_state_cleared') {
              applyIncomingMediaSession(null);
            }
          } catch {
            // Ignore malformed frame
          }
        }
      })
      .on(RoomEvent.Disconnected, () => {
        setConnected(false);
      });

    let cancelled = false;

    const connectRoom = async () => {
      try {
        await room.connect(activeRoomTarget.url, activeRoomTarget.token!);
        if (cancelled) {
          await room.disconnect();
          return;
        }
        setConnected(true);
        syncParticipants();

        const lp: LocalParticipant = room.localParticipant;
        if (permissions?.can_publish !== false) {
          if (initialMediaRef.current.mic) {
            await lp.setMicrophoneEnabled(true).catch((e) => {
              setMicEnabled(false);
              setError(`Microphone permission error: ${(e as Error).message}`);
            });
          } else {
            setMicEnabled(false);
          }

          if (initialMode === 'screen') {
            await lp
              .setScreenShareEnabled(true, { audio: true })
              .then(() => setScreenEnabled(true))
              .catch(() => {});
          }
          if (initialMediaRef.current.cam) {
            await lp.setCameraEnabled(true).catch((e) => {
              setCamEnabled(false);
              setError(`Camera permission error: ${(e as Error).message}`);
            });
          } else {
            setCamEnabled(false);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to connect to LiveKit room.');
        }
      }
    };

    void connectRoom();

    return () => {
      cancelled = true;
      room.localParticipant.trackPublications.forEach((pub) => {
        pub.track?.stop();
      });
      void room.disconnect();
      roomRef.current = null;
    };
  }, [activeRoomTarget, initialMode, permissions?.can_publish, waitingStatus, usingNativeLk, applyIncomingMediaSession]);

  // Poll / refresh join response while in Waiting Room so admission yields a live LiveKit token
  const refreshAdmission = useCallback(async () => {
    try {
      const res = await meetingsApi.join(meeting.id, {
        guest_token: joinData.guest_token,
      });
      setMeeting(res.meeting);
      setPermissions(res.permissions);
      setWaitingStatus(res.waiting_status);
      if (res.admitted && res.livekit_token) {
        setActiveRoomTarget({
          url: res.livekit_url || LIVEKIT_URL,
          token: res.livekit_token,
          breakout: null,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setWaitingStatus('rejected');
      }
    }
  }, [meeting.id, joinData.guest_token]);

  useEffect(() => {
    if (waitingStatus !== 'waiting') return;
    const id = window.setInterval(() => {
      void refreshAdmission();
    }, 3000);
    return () => window.clearInterval(id);
  }, [waitingStatus, refreshAdmission]);

  const resolveSenderName = useCallback(
    (senderId?: string | null) => {
      if (!senderId) return 'Participant';
      if (currentUser && senderId === currentUser.id) return 'You';
      const found = backendParticipants.find((p) => p.user_id === senderId);
      return found?.display_name || found?.guest_name || `Member ${senderId.slice(0, 6)}`;
    },
    [backendParticipants, currentUser]
  );

  const mapChatMessage = useCallback(
    (m: ChatMessage): MeetingChatItem => ({
      id: m.id,
      sender_id: m.sender_id,
      sender_name: resolveSenderName(m.sender_id),
      body: m.body,
      message_type: m.message_type,
      reply_to_id: m.reply_to_id,
      metadata: m.metadata,
      attachments: m.attachments,
      reactions: m.reactions,
      edited_at: m.edited_at,
      created_at: m.created_at,
      timestamp: new Date(m.created_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
      is_mine: Boolean(currentUser && m.sender_id === currentUser.id),
    }),
    [currentUser, resolveSenderName]
  );

  // Keep meeting chat scrolled to latest message
  useEffect(() => {
    if (drawer === 'chat') {
      chatScrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, drawer]);

  // Fetch initial shared media & meeting conversation when admitted (requires signed-in JWT)
  useEffect(() => {
    if (waitingStatus !== 'admitted' || !currentUser) return;

    mediaApi
      .get(meeting.id)
      .then((m) => applyIncomingMediaSession(m))
      .catch(() => {});

    meetingsApi
      .getConversation(meeting.id)
      .then((conv) => {
        setMeetingConvId(conv.id);
        return conversationsApi.messages(conv.id, 60);
      })
      .then((msgs) => {
        const ordered = [...msgs].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
        setChatMessages(ordered.map(mapChatMessage));
      })
      .catch(() => {
        // Guest without user JWT falls back to transient meeting WS chat
      });
  }, [meeting.id, waitingStatus, mapChatMessage]);

  // Subscribe to persistent meeting conversation WS when available
  useEffect(() => {
    if (!meetingConvId) return;
    const sub = connectWebSocket(`/ws/conversations/${meetingConvId}`, {
      onMessage: (raw) => {
        const parsed = unwrapRealtimeEvent(raw);
        if (!parsed) return;
        const { type, data } = parsed;

        if (type === 'message_created' && data.message) {
          const item = mapChatMessage(data.message as ChatMessage);
          setChatMessages((prev) => {
            if (prev.some((x) => x.id === item.id)) return prev;
            return [...prev, item].sort(
              (a, b) =>
                new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
            );
          });
        } else if (type === 'message_updated' && data.message) {
          const updated = data.message as ChatMessage;
          setChatMessages((prev) =>
            prev.map((m) =>
              m.id === updated.id
                ? {
                    ...m,
                    body: updated.body,
                    edited_at: updated.edited_at,
                    attachments: updated.attachments ?? m.attachments,
                  }
                : m
            )
          );
        } else if (type === 'message_deleted' && typeof data.message_id === 'string') {
          setChatMessages((prev) => prev.filter((m) => m.id !== data.message_id));
        } else if (type === 'reaction_added' && data.reaction) {
          const reaction = data.reaction as MessageReaction;
          setChatMessages((prev) =>
            prev.map((m) => {
              if (m.id !== reaction.message_id) return m;
              const existing = m.reactions || [];
              if (existing.some((r) => r.user_id === reaction.user_id && r.emoji === reaction.emoji)) {
                return m;
              }
              return { ...m, reactions: [...existing, reaction] };
            })
          );
        } else if (type === 'reaction_removed') {
          const msgId = data.message_id as string;
          const uid = data.user_id as string;
          const emoji = data.emoji as string;
          setChatMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    reactions: (m.reactions || []).filter(
                      (r) => !(r.user_id === uid && r.emoji === emoji)
                    ),
                  }
                : m
            )
          );
        }
      },
    });
    return () => sub.close();
  }, [meetingConvId, mapChatMessage]);

  // Connect /ws/meetings/{id} for moderation, media sync, polls, breakouts, recordings, captions
  useEffect(() => {
    if (!currentUser) return;
    const sub = connectWebSocket(`/ws/meetings/${meeting.id}`, {
      onMessage: (raw) => {
        const parsed = unwrapRealtimeEvent(raw);
        if (!parsed) return;
        const { type, data } = parsed;

        if (type === 'media_state_updated' && data.session) {
          applyIncomingMediaSession(data.session as MediaSession);
        } else if (type === 'media_cleared' || type === 'media_state_cleared') {
          applyIncomingMediaSession(null);
        } else if (type === 'poll_updated') {
          setPollsSignal((n) => n + 1);
        } else if (type === 'breakout_updated') {
          setBreakoutsSignal((n) => n + 1);
        } else if (type === 'breakout_broadcast' && typeof data.message === 'string') {
          setNotice(`Host Broadcast: ${data.message}`);
        } else if (type === 'breakout_recall') {
          const grace = Number(data.grace_secs || 15);
          setNotice(`Host recalled all breakout rooms back to main in ${grace}s.`);
        } else if (type === 'recording_updated') {
          setRecordingsSignal((n) => n + 1);
        } else if (type === 'meeting_locked' && typeof data.is_locked === 'boolean') {
          setMeeting((m) => ({ ...m, is_locked: data.is_locked as boolean }));
        } else if (type === 'meeting_ended' || (type === 'meeting_room_event' && data.event === 'room_finished')) {
          setNotice('This meeting has ended.');
          if (!leftOnceRef.current) {
            leftOnceRef.current = true;
            void roomRef.current?.disconnect().catch(() => {});
            onLeave();
          }
        } else if (type === 'participant_admitted' && data.user_id === currentUser?.id) {
          void refreshAdmission();
        } else if (type === 'waiting_room_decision') {
          if (data.decision === 'admitted') {
            void refreshAdmission();
          } else if (data.decision === 'rejected' && data.user_id === currentUser?.id) {
            setWaitingStatus('rejected');
          }
          void meetingsApi.participants(meeting.id).then(setBackendParticipants).catch(() => {});
        } else if (type === 'participant_rejected' && data.user_id === currentUser?.id) {
          setWaitingStatus('rejected');
        } else if (
          type === 'speaking_request_created' ||
          type === 'speaking_request_decided' ||
          type === 'participant_joined' ||
          type === 'participant_left' ||
          type === 'waiting_room_knock' ||
          type === 'waiting_room_decision'
        ) {
          void meetingsApi.participants(meeting.id).then(setBackendParticipants).catch(() => {});
          void meetingsApi.listSpeakingRequests(meeting.id).then(setSpeakingRequests).catch(() => {});
        } else if (type === 'chat' && typeof data.body === 'string' && !meetingConvId) {
          const sender = typeof data.sender_name === 'string' ? data.sender_name : 'Guest';
          if (sender === joinData.identity) return;
          setChatMessages((prev) => [
            ...prev,
            {
              id: `${Date.now()}-${Math.random()}`,
              sender_name: sender,
              body: data.body as string,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              is_mine: false,
            },
          ]);
        }
      },
      onError: () => {},
    });
    wsRef.current = sub;
    return () => {
      sub.close();
      wsRef.current = null;
    };
  }, [meeting.id, currentUser?.id]);

  // Poll participants & speaking requests when Participants or Breakouts drawer is open
  const loadParticipantsAndRequests = useCallback(() => {
    meetingsApi
      .participants(meeting.id)
      .then(setBackendParticipants)
      .catch(() => {});
    meetingsApi
      .listSpeakingRequests(meeting.id)
      .then(setSpeakingRequests)
      .catch(() => {});
  }, [meeting.id]);

  useEffect(() => {
    if (waitingStatus !== 'admitted' || !currentUser) return;
    loadParticipantsAndRequests();
    const id = window.setInterval(loadParticipantsAndRequests, 6000);
    return () => window.clearInterval(id);
  }, [waitingStatus, currentUser, loadParticipantsAndRequests]);

  const toggleMic = async () => {
    const next = !micEnabled;
    if (usingNativeLk) {
      try {
        await tauriInvoke('lk_set_mic_enabled', { enabled: next });
        setMicEnabled(next);
        setNativeParticipants((prev) =>
          prev.map((p) => (p.is_local ? { ...p, is_mic_muted: !next } : p))
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicEnabled(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to toggle microphone.');
    }
  };

  const toggleCam = async () => {
    const next = !camEnabled;
    if (usingNativeLk) {
      try {
        await tauriInvoke('lk_set_camera_enabled', { enabled: next });
        setCamEnabled(next);
        setNativeParticipants((prev) =>
          prev.map((p) => (p.is_local ? { ...p, is_cam_muted: !next } : p))
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setCameraEnabled(next);
      setCamEnabled(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to toggle camera.');
    }
  };

  const startOrStopScreenShare = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !screenEnabled;
    setShowShareOptions(false);
    try {
      await room.localParticipant.setScreenShareEnabled(next, {
        audio: shareAudio,
        resolution:
          shareResolution === '1080p'
            ? VideoPresets.h1080.resolution
            : VideoPresets.h720.resolution,
      });
      setScreenEnabled(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Screen share failed or was cancelled.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text && !chatSelectedGif && chatPendingAtts.length === 0) return;

    if (meetingConvId) {
      setChatSending(true);
      try {
        const msgType = chatSelectedGif
          ? 'gif'
          : chatPendingAtts.length > 0 && !text
            ? 'file'
            : 'text';
        const metadata = chatSelectedGif ? { gif_url: chatSelectedGif } : undefined;
        const attIds = chatPendingAtts.map((a) => a.id);

        const sent = await conversationsApi.sendMessage(meetingConvId, {
          body: text || (chatSelectedGif ? 'GIF' : 'Attachment'),
          message_type: msgType,
          reply_to_id: chatReplyTo?.id || undefined,
          attachment_ids: attIds.length ? attIds : undefined,
          metadata,
        });
        for (const att of chatPendingAtts) {
          await attachmentsApi.complete(att.id, sent.id).catch(() => {});
        }
        const refreshed = await conversationsApi.messages(meetingConvId, 60);
        const ordered = [...refreshed].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
        setChatMessages(ordered.map(mapChatMessage));
        setChatDraft('');
        setChatReplyTo(null);
        setChatSelectedGif(null);
        setChatPendingAtts([]);
        setChatShowEmoji(false);
        setChatShowGif(false);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed sending chat message.');
      } finally {
        setChatSending(false);
      }
    } else if (text) {
      setChatDraft('');
      setChatMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          sender_name: 'You',
          body: text,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          is_mine: true,
        },
      ]);
      wsRef.current?.send({ type: 'chat', body: text, sender_name: joinData.identity });
    }
  };

  const handleChatFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !meetingConvId) return;
    setChatUploading(true);
    setError(null);
    try {
      const presigned = await attachmentsApi.presign({
        file_name: file.name,
        content_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        conversation_id: meetingConvId,
        meeting_id: meeting.id,
      });
      await attachmentsApi.uploadToS3(presigned.upload_url, file, presigned.attachment.id);
      await attachmentsApi.complete(presigned.attachment.id);
      setChatPendingAtts((prev) => [...prev, { id: presigned.attachment.id, name: file.name }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attachment upload failed.');
    } finally {
      setChatUploading(false);
      e.target.value = '';
    }
  };

  const handleChatDownloadAtt = async (attachmentId: string, fileName: string) => {
    try {
      const res = await attachmentsApi.downloadUrl(attachmentId);
      const a = document.createElement('a');
      a.href = res.download_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = fileName;
      a.click();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to download attachment.');
    }
  };

  const handleChatSaveEdit = async (messageId: string) => {
    if (!chatEditDraft.trim()) return;
    try {
      const updated = await conversationsApi.editMessage(messageId, chatEditDraft.trim());
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, body: updated.body, edited_at: updated.edited_at } : m
        )
      );
      setChatEditingId(null);
      setChatEditDraft('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed editing message.');
    }
  };

  const handleChatDeleteMessage = async (messageId: string) => {
    try {
      await conversationsApi.deleteMessage(messageId);
      setChatMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed deleting message.');
    }
  };

  const handleChatToggleReaction = async (
    messageId: string,
    emoji: string,
    alreadyMine: boolean
  ) => {
    setChatReactPickerId(null);
    try {
      if (alreadyMine) {
        await conversationsApi.removeReaction(messageId, emoji);
      } else {
        await conversationsApi.addReaction(messageId, emoji);
      }
      if (meetingConvId) {
        const refreshed = await conversationsApi.messages(meetingConvId, 60);
        const ordered = [...refreshed].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
        setChatMessages(ordered.map(mapChatMessage));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reaction failed.');
    }
  };

  const handleShareMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeMediaUrl(mediaUrlInput);
    if (!normalized) return;
    try {
      const session = await mediaApi.set(meeting.id, {
        media_url: normalized,
        media_type: mediaTypeInput,
        autoplay: true,
        expected_revision: sharedMediaRef.current?.revision,
      });
      applyIncomingMediaSession(session);
      setMediaUrlInput('');
      setShowMediaPanel(false);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 412 || err.status === 409)) {
        const fresh = await mediaApi.get(meeting.id).catch(() => null);
        setSharedMedia(fresh);
        try {
          const retried = await mediaApi.set(meeting.id, {
            media_url: normalized,
            media_type: mediaTypeInput,
            autoplay: true,
            expected_revision: fresh?.revision,
          });
          setSharedMedia(retried);
          setMediaUrlInput('');
          setShowMediaPanel(false);
          setError(null);
          return;
        } catch (retryErr) {
          setError(
            retryErr instanceof ApiError ? retryErr.message : 'Unable to set shared media.'
          );
          return;
        }
      }
      setError(err instanceof ApiError ? err.message : 'Unable to set shared media.');
    }
  };

  const handleMediaControl = async (
    action: 'play' | 'pause' | 'seek' | 'set_rate',
    positionMs?: number,
    playbackRate?: number
  ) => {
    const current = sharedMediaRef.current;
    if (!current) return;
    try {
      const updated = await mediaApi.control(meeting.id, {
        action,
        position_ms: positionMs,
        playback_rate: playbackRate,
        expected_revision: current.revision,
      });
      applyIncomingMediaSession(updated);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 412 || err.status === 409)) {
        const fresh = await mediaApi.get(meeting.id).catch(() => null);
        setSharedMedia(fresh);
        if (fresh) {
          try {
            const retried = await mediaApi.control(meeting.id, {
              action,
              position_ms: positionMs,
              playback_rate: playbackRate,
              expected_revision: fresh.revision,
            });
            applyIncomingMediaSession(retried);
            return;
          } catch {
            // fall through
          }
        }
      }
      setError(err instanceof ApiError ? err.message : 'Media control failed.');
    }
  };

  const handleClearMedia = async () => {
    try {
      await mediaApi.clear(meeting.id);
      setSharedMedia(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed clearing media.');
    }
  };

  const handleJoinBreakout = async (room: BreakoutRoom) => {
    try {
      const res = await breakoutsApi.join(meeting.id, room.id);
      setActiveRoomTarget({
        url: res.livekit_url,
        token: res.livekit_token,
        breakout: res.breakout_room,
      });
      setNotice(`Joined breakout room: ${room.name}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cannot join breakout room.');
    }
  };

  const handleReturnMain = async () => {
    try {
      const res = await breakoutsApi.returnToMain(meeting.id);
      setActiveRoomTarget({
        url: res.livekit_url,
        token: res.livekit_token,
        breakout: null,
      });
      setNotice('Returned to Main Studio Room.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed returning to main room.');
    }
  };

  const handleMuteAll = async () => {
    setModerating(true);
    try {
      await meetingsApi.muteAll(meeting.id);
      loadParticipantsAndRequests();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to mute all.');
    } finally {
      setModerating(false);
    }
  };

  const handleUnmuteAll = async () => {
    setModerating(true);
    try {
      await meetingsApi.unmuteAll(meeting.id);
      loadParticipantsAndRequests();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to unmute all.');
    } finally {
      setModerating(false);
    }
  };

  const handleToggleLock = async () => {
    setModerating(true);
    try {
      const updated = await meetingsApi.lockMeeting(meeting.id, !meeting.is_locked);
      setMeeting(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update meeting lock.');
    } finally {
      setModerating(false);
    }
  };

  const handleTogglePublishingPolicy = async () => {
    setModerating(true);
    try {
      const updated = await meetingsApi.updatePublishingPolicy(meeting.id, {
        allow_participant_publish: !meeting.allow_participant_publish,
        allow_participant_media_control: meeting.allow_participant_media_control,
      });
      setMeeting(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed updating publishing policy.');
    } finally {
      setModerating(false);
    }
  };

  const handleToggleWaitingRoom = async () => {
    setModerating(true);
    try {
      const updated = await meetingsApi.update(meeting.id, {
        waiting_room_enabled: !meeting.waiting_room_enabled,
      });
      setMeeting(updated);
      setNotice(
        updated.waiting_room_enabled
          ? 'Waiting room enabled: guests require host admission.'
          : 'Waiting room disabled for workspace members.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed updating waiting room setting.');
    } finally {
      setModerating(false);
    }
  };

  const activeParticipantCount = usingNativeLk ? nativeParticipants.length : participants.length;
  const participantCount = Math.max(activeParticipantCount, backendParticipants.length || 1);
  const gridCols =
    activeParticipantCount <= 1
      ? '1fr'
      : activeParticipantCount <= 4
        ? 'repeat(2, 1fr)'
        : 'repeat(3, 1fr)';
  const pendingSpeaking = speakingRequests.filter((r) => r.status === 'pending');
  const waitingParticipants = backendParticipants.filter((p) => p.waiting_status === 'waiting');

  const screenSharers = useMemo(() => {
    return participants.filter((p) => {
      const pub = p.getTrackPublication(Track.Source.ScreenShare);
      const isLocal = p === roomRef.current?.localParticipant;
      return Boolean(pub?.track && !pub.isMuted && (isLocal || pub.isSubscribed));
    });
  }, [participants]);

  const activeScreenSharer = screenSharers[0] || null;
  const hasStageMedia = Boolean(sharedMedia || activeScreenSharer);

  const featuredParticipant = useMemo(() => {
    if (participants.length === 0) return null;
    if (pinnedIdentity) {
      const pinned = participants.find((p) => p.identity === pinnedIdentity);
      if (pinned) return pinned;
    }
    if (lastSpeakerIdentity) {
      const recent = participants.find((p) => p.identity === lastSpeakerIdentity);
      if (recent) return recent;
    }
    const remoteFirst = participants.find((p) => p !== roomRef.current?.localParticipant);
    return remoteFirst || participants[0];
  }, [participants, pinnedIdentity, lastSpeakerIdentity]);

  const lastVideoSpeakerRef = useRef<string | null>(null);
  const fullscreenVoiceFocus = useMemo(() => {
    const local = roomRef.current?.localParticipant;
    const videoEnabled = participants.filter((p) => {
      const camPub = p.getTrackPublication(Track.Source.Camera);
      const isLocal = p === local;
      return Boolean(camPub?.track && !camPub.isMuted && (isLocal || camPub.isSubscribed));
    });
    if (videoEnabled.length === 0) return null;

    const activeRemote = videoEnabled.find(
      (p) => p !== local && activeSpeakerIds.has(p.identity)
    );
    const activeAny = activeRemote || videoEnabled.find((p) => activeSpeakerIds.has(p.identity));
    if (activeAny) {
      lastVideoSpeakerRef.current = activeAny.identity;
    }

    const remembered = lastVideoSpeakerRef.current
      ? videoEnabled.find((p) => p.identity === lastVideoSpeakerRef.current)
      : undefined;
    const lastGlobal = lastSpeakerIdentity
      ? videoEnabled.find((p) => p.identity === lastSpeakerIdentity)
      : undefined;
    const remoteFirst = videoEnabled.find((p) => p !== local);
    const chosen = activeAny || remembered || lastGlobal || remoteFirst || videoEnabled[0];

    return {
      participant: chosen,
      isSpeaking: activeSpeakerIds.has(chosen.identity),
      isLocal: chosen === local,
    };
  }, [participants, activeSpeakerIds, lastSpeakerIdentity]);

  const effectiveLayout: MeetingViewLayout =
    hasStageMedia && viewLayout === 'gallery' ? 'spotlight' : viewLayout;

  const togglePinParticipant = (identity: string) => {
    setPinnedIdentity((prev) => {
      if (prev === identity) return null;
      if (viewLayout === 'gallery') setViewLayout('spotlight');
      return identity;
    });
  };

  if (waitingStatus === 'waiting') {
    return (
      <div className="studio-bg" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div
          style={{
            maxWidth: 420,
            width: '100%',
            background: '#ffffff',
            borderRadius: 20,
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
            padding: 28,
            textAlign: 'center',
          }}
        >
          <h1 style={{ margin: '0 0 8px', fontSize: 20 }}>Waiting Room</h1>
          <p style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--text-secondary)' }}>
            Waiting for the host to admit you to <strong>{meeting.title}</strong>…
          </p>
          <button type="button" className="pill-btn" onClick={() => void performLeave()}>
            Leave Waiting Room
          </button>
        </div>
      </div>
    );
  }

  if (waitingStatus === 'rejected') {
    return (
      <div className="studio-bg" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div
          style={{
            maxWidth: 420,
            width: '100%',
            background: '#ffffff',
            borderRadius: 20,
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
            padding: 28,
            textAlign: 'center',
          }}
        >
          <h1 style={{ margin: '0 0 8px', fontSize: 20 }}>Entry Declined</h1>
          <p style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--text-secondary)' }}>
            The host did not admit you to <strong>{meeting.title}</strong>.
          </p>
          <button type="button" className="pill-btn" onClick={() => void performLeave()}>
            Return to Studio
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Persistent audio container so remote audio NEVER drops when minimizing/maximizing */}
      <div ref={audioContainerRef} style={{ display: 'none' }} />

      {minimized ? (
        <div
          ref={miniCardRef}
          role="dialog"
          aria-label="Minimized active call"
          style={{
            position: 'fixed',
            left: miniPos.x,
            top: miniPos.y,
            width: 356,
            maxWidth: 'calc(100vw - 16px)',
            zIndex: 95,
            borderRadius: 16,
            background: '#121416',
            border: '1.5px solid #D1B05A',
            boxShadow: '0 22px 52px -12px rgba(0, 0, 0, 0.7)',
            color: '#F5F2EA',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Draggable Mini Header */}
          <div
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              dragStateRef.current = {
                dragging: true,
                startX: e.clientX,
                startY: e.clientY,
                origX: miniPos.x,
                origY: miniPos.y,
              };
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '9px 12px',
              background: '#1A1C1E',
              borderBottom: '1px solid rgba(209, 176, 90, 0.25)',
              cursor: 'grab',
              touchAction: 'none',
              userSelect: 'none',
            }}
            title="Drag to move call window"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 9999,
                  background: '#EF4444',
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: '#D1B05A',
                  fontVariantNumeric: 'tabular-nums',
                  flexShrink: 0,
                }}
              >
                {formattedTimer}
              </span>
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {meeting.title}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
              {onMaximize && (
                <button
                  type="button"
                  onClick={onMaximize}
                  title="Maximize call"
                  aria-label="Maximize call"
                  style={{
                    ...tinySquareBtn,
                    background: 'rgba(209, 176, 90, 0.2)',
                    color: '#EECB72',
                  }}
                >
                  <Maximize2 size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={() => void performLeave()}
                title="Disconnect call"
                aria-label="Disconnect call"
                style={{
                  ...tinySquareBtn,
                  background: '#BA1A1A',
                  color: '#FFFFFF',
                }}
              >
                <PhoneOff size={13} />
              </button>
            </div>
          </div>

          {/* Screen Share + People visible inside Minimized Floating Window */}
          <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {activeScreenSharer && (
              <ScreenShareTile
                participant={activeScreenSharer}
                isLocal={activeScreenSharer === roomRef.current?.localParticipant}
                mini
              />
            )}

            {sharedMedia && (
              <SharedMediaPlayer
                session={sharedMedia}
                canControl={canControlMedia}
                isHostOrMod={isHostOrMod}
                compact
                onControl={(action, pos, rate) =>
                  void handleMediaControl(action, pos, rate)
                }
                onClear={() => void handleClearMedia()}
              />
            )}

            {/* People strip inside mini widget */}
            <div
              style={{
                display: 'flex',
                gap: 8,
                overflowX: 'auto',
                paddingBottom: 2,
              }}
            >
              {usingNativeLk ? (
                nativeParticipants.length === 0 ? (
                  <div style={{ fontSize: 12, color: '#D0C5B2', padding: '6px 4px' }}>
                    Connecting call audio &amp; people…
                  </div>
                ) : (
                  nativeParticipants.map((p) => (
                    <NativeParticipantTile
                      key={p.identity}
                      participant={p}
                      frame={nativeFrames[p.identity]}
                      isSpeaking={activeSpeakerIds.has(p.identity)}
                      compact
                    />
                  ))
                )
              ) : participants.length === 0 ? (
                <div style={{ fontSize: 12, color: '#D0C5B2', padding: '6px 4px' }}>
                  Connecting call audio &amp; people…
                </div>
              ) : (
                participants.map((p) => (
                  <ParticipantTile
                    key={p.identity}
                    participant={p}
                    isSpeaking={activeSpeakerIds.has(p.identity)}
                    isLocal={p === roomRef.current?.localParticipant}
                    compact
                  />
                ))
              )}
            </div>
          </div>

          {/* Mini Bottom Action Strip */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              padding: '8px 12px',
              background: '#1A1C1E',
              borderTop: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => void toggleMic()}
                aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                style={{
                  ...tinySquareBtn,
                  width: 30,
                  height: 30,
                  borderRadius: 9999,
                  background: micEnabled ? 'rgba(255,255,255,0.12)' : '#B91C1C',
                }}
              >
                {micEnabled ? <Mic size={14} /> : <MicOff size={14} />}
              </button>
              <button
                type="button"
                onClick={() => void toggleCam()}
                aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
                style={{
                  ...tinySquareBtn,
                  width: 30,
                  height: 30,
                  borderRadius: 9999,
                  background: camEnabled ? 'rgba(255,255,255,0.12)' : '#B91C1C',
                }}
              >
                {camEnabled ? <Video size={14} /> : <VideoOff size={14} />}
              </button>
              <button
                type="button"
                onClick={() => void startOrStopScreenShare()}
                aria-label={screenEnabled ? 'Stop screen share' : 'Start screen share'}
                style={{
                  ...tinySquareBtn,
                  width: 30,
                  height: 30,
                  borderRadius: 9999,
                  background: screenEnabled ? '#D1B05A' : 'rgba(255,255,255,0.12)',
                  color: screenEnabled ? '#0C181F' : '#FFFFFF',
                }}
              >
                <MonitorUp size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {onMaximize && (
                <button
                  type="button"
                  onClick={onMaximize}
                  style={{
                    border: 'none',
                    borderRadius: 9999,
                    padding: '5px 11px',
                    background: '#D1B05A',
                    color: '#0C181F',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Maximize2 size={12} /> Maximize
                </button>
              )}
              <button
                type="button"
                onClick={() => void performLeave()}
                style={{
                  border: 'none',
                  borderRadius: 9999,
                  padding: '5px 11px',
                  background: '#BA1A1A',
                  color: '#FFFFFF',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="km-meeting-outer"
          style={{
            minHeight: '100vh',
            background: 'var(--bg-canvas)',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Outer Rounded Frame */}
          <div
            className="km-meeting-frame"
            style={{
              flex: 1,
              borderRadius: 20,
              border: '1px solid var(--border-subtle)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'var(--shadow-card)',
              background: 'var(--bg-dark-canvas)',
            }}
          >
            {/* Light Top Bar */}
            <header
              className="km-meeting-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 18px',
                background: '#ffffff',
                borderBottom: '1px solid var(--border-subtle)',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                {onMinimize && (
                  <button
                    type="button"
                    className="pill-btn"
                    onClick={onMinimize}
                    title="Minimize call window and return to Home"
                    aria-label="Back to Home"
                    style={{ fontWeight: 600, padding: '6px 12px' }}
                  >
                    <ArrowLeft size={14} />
                    <span>Back to Home</span>
                  </button>
                )}

                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 10px',
                    borderRadius: 9999,
                    background: '#FEF2F2',
                    color: '#B91C1C',
                    fontSize: 12.5,
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: 9999, background: '#EF4444' }} />
                  {formattedTimer}
                </span>

                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h1 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {meeting.title}
                </h1>
                {activeRoomTarget.breakout && (
                  <span
                    style={{
                      fontSize: 11,
                      padding: '2px 8px',
                      borderRadius: 9999,
                      background: 'var(--accent-green-light)',
                      color: 'var(--accent-green)',
                      fontWeight: 600,
                    }}
                  >
                    Breakout: {activeRoomTarget.breakout.name}
                  </span>
                )}
                {meeting.is_locked && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11,
                      padding: '2px 7px',
                      borderRadius: 9999,
                      background: '#FEF3C7',
                      color: '#92400E',
                      fontWeight: 600,
                    }}
                  >
                    <Lock size={11} /> Locked
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <span>
                  {participantCount} participant{participantCount === 1 ? '' : 's'} • Code:{' '}
                  <strong>{meeting.join_code}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(meeting.join_code)
                      .then(() => {
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 1800);
                      })
                      .catch(() => {});
                  }}
                  className="pill-btn"
                  title="Copy meeting code"
                  aria-label="Copy meeting code"
                  style={{ padding: '2px 8px', fontSize: 11, gap: 4 }}
                >
                  {copiedCode ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const joinUrl =
                      typeof window !== 'undefined'
                        ? `${window.location.origin}/join/${meeting.join_code}`
                        : `/join/${meeting.join_code}`;
                    const copyFallback = () => {
                      void navigator.clipboard
                        ?.writeText(joinUrl)
                        .then(() => {
                          setCopiedLink(true);
                          window.setTimeout(() => setCopiedLink(false), 1800);
                        })
                        .catch(() => {});
                    };
                    if (
                      typeof navigator !== 'undefined' &&
                      typeof navigator.share === 'function' &&
                      window.innerWidth <= 860
                    ) {
                      void navigator
                        .share({
                          title: meeting.title,
                          text: `Join ${meeting.title} on OdinMeet (Code: ${meeting.join_code})`,
                          url: joinUrl,
                        })
                        .catch(() => copyFallback());
                    } else {
                      copyFallback();
                    }
                  }}
                  className="pill-btn"
                  title="Copy or share invite link"
                  aria-label="Share meeting invite link"
                  style={{ padding: '2px 8px', fontSize: 11, gap: 4 }}
                >
                  {copiedLink ? <Check size={11} /> : <Link2 size={11} />}
                  <span>{copiedLink ? 'Link Copied' : 'Share Link'}</span>
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {/* Adjustable View Switcher (Gallery / Speaker Spotlight / Side Strip) */}
            <div
              role="group"
              aria-label="Adjust meeting view layout"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: 3,
                borderRadius: 9999,
                background: '#F3F3F6',
                border: '1px solid var(--border-subtle)',
                gap: 2,
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setViewLayout('gallery');
                  setPinnedIdentity(null);
                }}
                className={`pill-btn ${viewLayout === 'gallery' ? 'pill-btn-primary' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11.5, border: 'none' }}
                title="Gallery grid view"
              >
                <LayoutGrid size={13} /> Gallery
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('spotlight')}
                className={`pill-btn ${viewLayout === 'spotlight' ? 'pill-btn-primary' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11.5, border: 'none' }}
                title="Speaker spotlight view"
              >
                <Focus size={13} /> Spotlight
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('sidebar')}
                className={`pill-btn ${viewLayout === 'sidebar' ? 'pill-btn-primary' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11.5, border: 'none' }}
                title="Side participant strip view"
              >
                <Columns2 size={13} /> Sidebar
              </button>
            </div>

            <button
              type="button"
              onClick={() => setDrawer((d) => (d === 'chat' ? null : 'chat'))}
              className={`pill-btn ${drawer === 'chat' ? 'pill-btn-primary' : ''}`}
            >
              <MessageSquare size={14} /> Chat
            </button>
            <button
              type="button"
              onClick={() => setDrawer((d) => (d === 'participants' ? null : 'participants'))}
              className={`pill-btn ${drawer === 'participants' ? 'pill-btn-primary' : ''}`}
            >
              <Users size={14} /> Participants ({participantCount})
              {waitingParticipants.length > 0 && (
                <span
                  style={{
                    padding: '1px 7px',
                    borderRadius: 9999,
                    background: '#F59E0B',
                    color: '#111814',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {waitingParticipants.length} waiting
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                setDrawer((d) =>
                  d && ['polls', 'breakouts', 'recordings'].includes(d) ? null : 'polls'
                )
              }
              className={`pill-btn ${drawer && ['polls', 'breakouts', 'recordings'].includes(drawer) ? 'pill-btn-primary' : ''}`}
            >
              <SlidersHorizontal size={14} /> Studio Tools
            </button>
          </div>
        </header>

        {/* Dark Canvas + Right Frosted Drawer */}
        <div
          className="km-meeting-body"
          style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}
        >
          {/* Main Video Grid */}
          <div
            className="km-meeting-stage-col"
            style={{
              flex: 1,
              padding: 16,
              paddingBottom: 92,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overflowY: 'auto',
              position: 'relative',
            }}
          >
            {error && (
              <div className="error-banner" role="alert">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit' }}
                  aria-label="Dismiss error"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {notice && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '9px 14px',
                  borderRadius: 12,
                  background: 'rgba(74, 222, 128, 0.16)',
                  border: '1px solid rgba(74, 222, 128, 0.4)',
                  color: '#ffffff',
                  fontSize: 13,
                }}
              >
                <span>{notice}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {activeRoomTarget.breakout && (
                    <button
                      type="button"
                      className="pill-btn pill-btn-primary"
                      style={{ fontSize: 11.5, padding: '4px 10px' }}
                      onClick={() => void handleReturnMain()}
                    >
                      <RotateCcw size={12} /> Return to Main
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotice(null)}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#fff' }}
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )}

            {/* Live Waiting Room Knock Bar (Admit / Decline guests & external users directly) */}
            {waitingParticipants.length > 0 && (
              <div
                role="status"
                style={{
                  flexShrink: 0,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid rgba(74, 222, 128, 0.45)',
                  color: '#ffffff',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={15} style={{ color: 'var(--speaker-ring)' }} />
                  <span>
                    <strong>
                      {waitingParticipants
                        .map((wp) => wp.display_name || wp.guest_name || 'Guest')
                        .join(', ')}
                    </strong>{' '}
                    {waitingParticipants.length === 1 ? 'is' : 'are'} waiting to join
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {waitingParticipants.map((wp) => {
                    const targetId = wp.user_id || wp.id;
                    const wpLabel = wp.display_name || wp.guest_name || 'Guest';
                    return (
                      <div key={wp.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="pill-btn pill-btn-primary"
                          style={{ fontSize: 12, padding: '4px 10px' }}
                          onClick={() =>
                            void meetingsApi
                              .admit(meeting.id, targetId)
                              .then(() => loadParticipantsAndRequests())
                              .catch((err) =>
                                setError(err instanceof ApiError ? err.message : 'Unable to admit guest.')
                              )
                          }
                        >
                          <Check size={13} /> Admit {waitingParticipants.length > 1 ? wpLabel : ''}
                        </button>
                        <button
                          type="button"
                          className="pill-btn"
                          style={{
                            fontSize: 12,
                            padding: '4px 10px',
                            background: 'rgba(239, 68, 68, 0.25)',
                            color: '#FCA5A5',
                            borderColor: 'rgba(239, 68, 68, 0.45)',
                          }}
                          onClick={() =>
                            void meetingsApi
                              .reject(meeting.id, targetId)
                              .then(() => loadParticipantsAndRequests())
                              .catch((err) =>
                                setError(err instanceof ApiError ? err.message : 'Unable to decline guest.')
                              )
                          }
                        >
                          <X size={13} /> Decline
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!connected && activeParticipantCount === 0 ? (
              <div
                style={{
                  flex: 1,
                  display: 'grid',
                  placeItems: 'center',
                  color: 'rgba(255,255,255,0.65)',
                  fontSize: 14,
                }}
              >
                {usingNativeLk
                  ? 'Connecting via native Rust LiveKit engine…'
                  : 'Connecting to LiveKit studio room…'}
              </div>
            ) : usingNativeLk ? (
              <div
                className="km-meeting-grid"
                style={{
                  flex: 1,
                  display: 'grid',
                  gridTemplateColumns: gridCols,
                  gap: 12,
                }}
              >
                {nativeParticipants.map((p) => (
                  <NativeParticipantTile
                    key={p.identity}
                    participant={p}
                    frame={nativeFrames[p.identity]}
                    isSpeaking={activeSpeakerIds.has(p.identity)}
                    isPinned={pinnedIdentity === p.identity}
                    onClick={() => togglePinParticipant(p.identity)}
                  />
                ))}
              </div>
            ) : sharedMedia || activeScreenSharer || effectiveLayout !== 'gallery' ? (
              /* Featured Stage View (Media Playing / Screen Share / Speaker Spotlight / Sidebar Strip) */
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: viewLayout === 'sidebar' ? 'row' : 'column',
                  gap: 12,
                }}
              >
                {/* Big Featured Stage */}
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 320,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {sharedMedia && (
                    <SharedMediaPlayer
                      session={sharedMedia}
                      canControl={canControlMedia}
                      isHostOrMod={isHostOrMod}
                      voiceFocus={fullscreenVoiceFocus}
                      onShareTab={() => void startOrStopScreenShare()}
                      onControl={(action, pos, rate) =>
                        void handleMediaControl(action, pos, rate)
                      }
                      onClear={() => void handleClearMedia()}
                    />
                  )}

                  {activeScreenSharer && (
                    <ScreenShareTile
                      participant={activeScreenSharer}
                      isLocal={activeScreenSharer === roomRef.current?.localParticipant}
                    />
                  )}

                  {!sharedMedia && !activeScreenSharer && featuredParticipant && (
                    <ParticipantTile
                      participant={featuredParticipant}
                      isSpeaking={activeSpeakerIds.has(featuredParticipant.identity)}
                      isLocal={featuredParticipant === roomRef.current?.localParticipant}
                      isPinned={pinnedIdentity === featuredParticipant.identity}
                      onClick={() => togglePinParticipant(featuredParticipant.identity)}
                    />
                  )}
                </div>

                {/* Compact Small Participant Cards Strip */}
                {(sharedMedia || activeScreenSharer || participants.length > 1) && (
                  <div
                    style={
                      viewLayout === 'sidebar'
                        ? {
                            width: 190,
                            flexShrink: 0,
                            overflowY: 'auto',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                          }
                        : {
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            overflowX: 'auto',
                            flexShrink: 0,
                            paddingBottom: 2,
                          }
                    }
                  >
                    {(sharedMedia || activeScreenSharer
                      ? participants
                      : participants.filter((p) => p !== featuredParticipant)
                    ).map((p) => (
                      <ParticipantTile
                        key={p.identity}
                        participant={p}
                        isSpeaking={activeSpeakerIds.has(p.identity)}
                        isLocal={p === roomRef.current?.localParticipant}
                        compact
                        isPinned={pinnedIdentity === p.identity}
                        onClick={() => togglePinParticipant(p.identity)}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* Equal Gallery Grid View */
              <div
                className="km-meeting-grid"
                style={{
                  flex: 1,
                  display: 'grid',
                  gridTemplateColumns: gridCols,
                  gap: 12,
                }}
              >
                {participants.map((p) => (
                  <ParticipantTile
                    key={p.identity}
                    participant={p}
                    isSpeaking={activeSpeakerIds.has(p.identity)}
                    isLocal={p === roomRef.current?.localParticipant}
                    isPinned={pinnedIdentity === p.identity}
                    onClick={() => togglePinParticipant(p.identity)}
                  />
                ))}
              </div>
            )}

            {/* Floating White Bottom Control Dock */}
            <div
              className="km-meeting-dock"
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 18,
                transform: 'translateX(-50%)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 9999,
                background: '#ffffff',
                boxShadow: 'var(--shadow-dock)',
                zIndex: 10,
              }}
            >
              <button
                type="button"
                className="icon-circle-btn"
                onClick={() => void toggleMic()}
                aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                style={{
                  background: micEnabled ? '#F3F3F6' : '#FEE2E2',
                  color: micEnabled ? '#1A1C1E' : '#B91C1C',
                  borderColor: 'transparent',
                }}
              >
                {micEnabled ? <Mic size={16} /> : <MicOff size={16} />}
              </button>

              <button
                type="button"
                className="icon-circle-btn"
                onClick={() => void toggleCam()}
                aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
                style={{
                  background: camEnabled ? '#F3F3F6' : '#FEE2E2',
                  color: camEnabled ? '#1A1C1E' : '#B91C1C',
                  borderColor: 'transparent',
                }}
              >
                {camEnabled ? <Video size={16} /> : <VideoOff size={16} />}
              </button>

              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="icon-circle-btn"
                  onClick={() =>
                    screenEnabled ? void startOrStopScreenShare() : setShowShareOptions((p) => !p)
                  }
                  aria-label="Screen share options"
                  style={{
                    background: screenEnabled ? '#F5E1B5' : '#E0F2FE',
                    color: screenEnabled ? '#755B09' : '#0369A1',
                    borderColor: 'transparent',
                  }}
                >
                  <MonitorUp size={16} />
                </button>

                {showShareOptions && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 48,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      width: 220,
                      background: '#ffffff',
                      color: '#1A1C1E',
                      borderRadius: 14,
                      border: '1px solid var(--border-subtle)',
                      boxShadow: 'var(--shadow-card)',
                      padding: 12,
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>Screen Share Options</div>
                    <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      Quality
                      <select
                        value={shareResolution}
                        onChange={(e) => setShareResolution(e.target.value as '1080p' | '720p')}
                        style={{ fontSize: 12, borderRadius: 6, padding: '2px 6px' }}
                      >
                        <option value="1080p">1080p HD</option>
                        <option value="720p">720p Smooth</option>
                      </select>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={shareAudio}
                        onChange={(e) => setShareAudio(e.target.checked)}
                      />
                      Include system/tab audio
                    </label>
                    <button
                      type="button"
                      className="pill-btn pill-btn-primary"
                      onClick={() => void startOrStopScreenShare()}
                      style={{ justifyContent: 'center' }}
                    >
                      Start Screen Share
                    </button>
                  </div>
                )}
              </div>

              {canControlMedia && (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="icon-circle-btn"
                    onClick={() => setShowMediaPanel((p) => !p)}
                    aria-label="Play video or shared media"
                    title="Play video or media link"
                    style={{
                      background: sharedMedia || showMediaPanel ? '#F5E1B5' : '#F3F3F6',
                      color: sharedMedia || showMediaPanel ? '#755B09' : '#1A1C1E',
                      borderColor: 'transparent',
                    }}
                  >
                    <Film size={16} />
                  </button>

                  {showMediaPanel && (
                    <form
                      onSubmit={handleShareMedia}
                      style={{
                        position: 'absolute',
                        bottom: 48,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        width: 280,
                        background: '#ffffff',
                        color: '#1A1C1E',
                        borderRadius: 14,
                        border: '1px solid var(--border-subtle)',
                        boxShadow: 'var(--shadow-card)',
                        padding: 12,
                        display: 'grid',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#1A1C1E' }}>
                        Play Video / Media Link
                      </div>
                      <select
                        value={mediaTypeInput}
                        onChange={(e) => setMediaTypeInput(e.target.value as MediaType)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle)',
                          background: '#ffffff',
                          color: '#1A1C1E',
                          fontSize: 12.5,
                        }}
                      >
                        <option value="video">Any Video Link / MP4</option>
                        <option value="stream">Web Embed / Live Stream</option>
                        <option value="audio">Audio</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={mediaUrlInput}
                        onChange={(e) => setMediaUrlInput(e.target.value)}
                        placeholder="YouTube, Vimeo, MP4, or video link"
                        style={{
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle)',
                          background: '#ffffff',
                          color: '#1A1C1E',
                          fontSize: 12.5,
                        }}
                      />
                      <div style={{ fontSize: 11, color: '#4D4638', lineHeight: 1.35 }}>
                        Direct MP4/YouTube/Vimeo/Drive links play directly. Sites that block embedding can be shared via a browser tab with audio.
                      </div>
                      <button type="submit" className="pill-btn pill-btn-primary" style={{ justifyContent: 'center' }}>
                        Play for Everyone
                      </button>
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ justifyContent: 'center', fontSize: 12 }}
                        onClick={() => {
                          setShowMediaPanel(false);
                          void startOrStopScreenShare();
                        }}
                      >
                        <MonitorUp size={13} /> Share Browser Tab + Audio
                      </button>
                    </form>
                  )}
                </div>
              )}

              {!isHostOrMod && !meeting.allow_participant_publish && (
                <button
                  type="button"
                  className="icon-circle-btn"
                  onClick={() =>
                    void meetingsApi
                      .requestToSpeak(meeting.id)
                      .then(() => setNotice('Speaking request sent to host.'))
                      .catch((err) =>
                        setError(err instanceof ApiError ? err.message : 'Speaking request failed.')
                      )
                  }
                  aria-label="Request to speak"
                  title="Request to speak"
                  style={{ background: '#FEF3C7', color: '#92400E', borderColor: 'transparent' }}
                >
                  <Hand size={16} />
                </button>
              )}

              <span style={{ width: 1, height: 22, background: 'var(--border-subtle)', margin: '0 2px' }} />

              <button
                type="button"
                className="icon-circle-btn"
                onClick={() => void performLeave()}
                aria-label="Leave meeting"
                title="Leave meeting"
                style={{
                  background: 'var(--danger)',
                  color: '#ffffff',
                  borderColor: 'var(--danger)',
                }}
              >
                <PhoneOff size={16} />
              </button>
              {isHostOrMod && (
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => void performEndForAll()}
                  aria-label="End meeting for all"
                  title="End meeting for everyone"
                  style={{
                    background: '#93000A',
                    color: '#ffffff',
                    borderColor: '#93000A',
                    fontSize: 11.5,
                    padding: '6px 10px',
                  }}
                >
                  End All
                </button>
              )}
            </div>
          </div>

          {/* Frosted Dark-Glass Right Drawer */}
          {drawer && (
            <aside
              aria-label="Meeting Drawer"
              className="km-meeting-drawer"
              style={{
                width: 345,
                background: 'rgba(19, 25, 21, 0.88)',
                backdropFilter: 'blur(18px)',
                borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                flexDirection: 'column',
                color: '#ffffff',
              }}
            >
              {/* Compact Drawer Tab Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 10px',
                  borderBottom: '1px solid rgba(255,255,255,0.08)',
                  gap: 4,
                }}
              >
                {(
                  [
                    ['chat', 'Chat', <MessageSquare key="c" size={13} />],
                    ['participants', 'People', <Users key="p" size={13} />],
                    ['polls', 'Polls', <BarChart2 key="po" size={13} />],
                    ['breakouts', 'Rooms', <Grid key="b" size={13} />],
                    ['recordings', 'Rec', <Radio key="r" size={13} />],
                  ] as const
                ).map(([id, label, icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDrawer(id)}
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 2,
                      padding: '5px 2px',
                      borderRadius: 9,
                      border: 'none',
                      background: drawer === id ? 'var(--accent-green)' : 'transparent',
                      color: drawer === id ? '#ffffff' : 'rgba(255,255,255,0.68)',
                      cursor: 'pointer',
                      fontSize: 10.5,
                      fontWeight: 600,
                    }}
                  >
                    {icon}
                    <span>{label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setDrawer(null)}
                  className="km-meeting-drawer-close"
                  aria-label="Close drawer"
                  title="Close panel"
                >
                  <X size={15} />
                </button>
              </div>

              {drawer === 'chat' && (
                <>
                  <div
                    style={{
                      flex: 1,
                      overflowY: 'auto',
                      padding: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    {chatMessages.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.5)', textAlign: 'center', marginTop: 24 }}>
                        No meeting messages yet.
                      </div>
                    ) : (
                      chatMessages.map((m) => {
                        const displaySender = m.is_mine
                          ? 'You'
                          : m.sender_id
                            ? resolveSenderName(m.sender_id)
                            : m.sender_name;
                        const gifUrl =
                          typeof m.metadata?.gif_url === 'string'
                            ? m.metadata.gif_url
                            : undefined;
                        const replyTarget = m.reply_to_id
                          ? chatMessages.find((cand) => cand.id === m.reply_to_id)
                          : null;
                        const reactionGroups = new Map<
                          string,
                          { emoji: string; count: number; mine: boolean }
                        >();
                        for (const r of m.reactions || []) {
                          const ex = reactionGroups.get(r.emoji) || {
                            emoji: r.emoji,
                            count: 0,
                            mine: false,
                          };
                          ex.count += 1;
                          if (currentUser && r.user_id === currentUser.id) ex.mine = true;
                          reactionGroups.set(r.emoji, ex);
                        }

                        return (
                          <div
                            key={m.id}
                            className="km-meeting-msg-group"
                            style={{
                              alignItems: m.is_mine ? 'flex-end' : 'flex-start',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                flexWrap: 'wrap',
                                flexDirection: m.is_mine ? 'row-reverse' : 'row',
                              }}
                            >
                              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.62)' }}>
                                {displaySender} {m.timestamp}
                                {m.edited_at ? ' (edited)' : ''}
                              </span>

                              {meetingConvId && (
                                <div className="km-meeting-msg-actions">
                                  <button
                                    type="button"
                                    className="km-meeting-msg-act-btn"
                                    title="React with emoji"
                                    aria-label="React with emoji"
                                    onClick={() =>
                                      setChatReactPickerId((p) => (p === m.id ? null : m.id))
                                    }
                                  >
                                    <Smile size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className="km-meeting-msg-act-btn"
                                    title="Reply"
                                    aria-label="Reply to message"
                                    onClick={() => setChatReplyTo(m)}
                                  >
                                    <Reply size={12} />
                                  </button>
                                  {m.is_mine && (
                                    <button
                                      type="button"
                                      className="km-meeting-msg-act-btn"
                                      title="Edit message"
                                      aria-label="Edit message"
                                      onClick={() => {
                                        setChatEditingId(m.id);
                                        setChatEditDraft(m.body);
                                      }}
                                    >
                                      <Pencil size={12} />
                                    </button>
                                  )}
                                  {(m.is_mine || isHostOrMod) && (
                                    <button
                                      type="button"
                                      className="km-meeting-msg-act-btn danger"
                                      title="Delete message"
                                      aria-label="Delete message"
                                      onClick={() => void handleChatDeleteMessage(m.id)}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Quick Emoji Reaction Popover */}
                            {chatReactPickerId === m.id && (
                              <div
                                style={{
                                  display: 'flex',
                                  gap: 4,
                                  padding: '4px 6px',
                                  borderRadius: 9999,
                                  background: '#1C1F24',
                                  border: '1px solid rgba(209, 176, 90, 0.45)',
                                  boxShadow: '0 8px 20px rgba(0,0,0,0.45)',
                                }}
                              >
                                {MEETING_QUICK_EMOJIS.map((em) => {
                                  const mine = reactionGroups.get(em)?.mine || false;
                                  return (
                                    <button
                                      key={em}
                                      type="button"
                                      onClick={() => void handleChatToggleReaction(m.id, em, mine)}
                                      style={{
                                        border: 'none',
                                        background: mine
                                          ? 'rgba(209, 176, 90, 0.25)'
                                          : 'transparent',
                                        borderRadius: 9999,
                                        width: 26,
                                        height: 26,
                                        cursor: 'pointer',
                                        fontSize: 14,
                                      }}
                                    >
                                      {em}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {/* Message Bubble or Inline Editor */}
                            <div
                              style={{
                                maxWidth: '88%',
                                padding: '9px 12px',
                                borderRadius: 12,
                                background: m.is_mine
                                  ? 'var(--accent-green)'
                                  : 'rgba(255,255,255,0.09)',
                                color: '#ffffff',
                                fontSize: 13,
                                lineHeight: 1.4,
                                wordBreak: 'break-word',
                              }}
                            >
                              {replyTarget && (
                                <div
                                  style={{
                                    borderLeft: '2px solid #D1B05A',
                                    paddingLeft: 8,
                                    marginBottom: 6,
                                    fontSize: 11.5,
                                    color: 'rgba(255,255,255,0.78)',
                                  }}
                                >
                                  Replying to {replyTarget.sender_name}:{' '}
                                  {replyTarget.body.slice(0, 48)}
                                </div>
                              )}

                              {chatEditingId === m.id ? (
                                <div style={{ display: 'grid', gap: 6 }}>
                                  <input
                                    type="text"
                                    value={chatEditDraft}
                                    onChange={(e) => setChatEditDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleChatSaveEdit(m.id);
                                      }
                                    }}
                                    style={{
                                      borderRadius: 8,
                                      border: '1px solid rgba(255,255,255,0.28)',
                                      background: 'rgba(0,0,0,0.35)',
                                      color: '#ffffff',
                                      padding: '5px 8px',
                                      fontSize: 12.5,
                                    }}
                                  />
                                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                                    <button
                                      type="button"
                                      onClick={() => void handleChatSaveEdit(m.id)}
                                      style={{
                                        border: 'none',
                                        borderRadius: 9999,
                                        padding: '3px 9px',
                                        background: '#D1B05A',
                                        color: '#0C181F',
                                        fontSize: 11,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setChatEditingId(null)}
                                      style={{
                                        border: '1px solid rgba(255,255,255,0.25)',
                                        borderRadius: 9999,
                                        padding: '3px 9px',
                                        background: 'transparent',
                                        color: '#ffffff',
                                        fontSize: 11,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  {gifUrl && (
                                    <img
                                      src={gifUrl}
                                      alt="GIF"
                                      style={{
                                        maxWidth: '100%',
                                        maxHeight: 150,
                                        borderRadius: 8,
                                        display: 'block',
                                        marginBottom: m.body && m.body !== 'GIF' ? 6 : 0,
                                      }}
                                    />
                                  )}
                                  {(!gifUrl || (m.body && m.body !== 'GIF')) && (
                                    <div>{m.body}</div>
                                  )}
                                  {m.attachments && m.attachments.length > 0 && (
                                    <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                                      {m.attachments.map((att) => (
                                        <AttachmentItemView
                                          key={att.id}
                                          attachment={att}
                                          darkSurface
                                          compact
                                          onPreview={setChatLightboxTarget}
                                          onDownload={handleChatDownloadAtt}
                                        />
                                      ))}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>

                            {/* Reaction Pills */}
                            {reactionGroups.size > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {Array.from(reactionGroups.values()).map((rg) => (
                                  <button
                                    key={rg.emoji}
                                    type="button"
                                    onClick={() =>
                                      void handleChatToggleReaction(m.id, rg.emoji, rg.mine)
                                    }
                                    style={{
                                      borderRadius: 9999,
                                      padding: '2px 7px',
                                      fontSize: 11,
                                      cursor: 'pointer',
                                      border: rg.mine
                                        ? '1px solid #D1B05A'
                                        : '1px solid rgba(255,255,255,0.16)',
                                      background: rg.mine
                                        ? 'rgba(209, 176, 90, 0.2)'
                                        : 'rgba(255,255,255,0.06)',
                                      color: '#F5F2EA',
                                    }}
                                  >
                                    {rg.emoji} {rg.count}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                    <div ref={chatScrollEndRef} />
                  </div>

                  {/* Pending Reply / Attachment / GIF Chips */}
                  {(chatReplyTo || chatPendingAtts.length > 0 || chatSelectedGif) && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 6,
                        padding: '6px 12px',
                        borderTop: '1px solid rgba(255,255,255,0.08)',
                        background: 'rgba(255,255,255,0.04)',
                      }}
                    >
                      {chatReplyTo && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 11,
                            padding: '3px 8px',
                            borderRadius: 9999,
                            background: 'rgba(209, 176, 90, 0.2)',
                            color: '#EECB72',
                          }}
                        >
                          <Reply size={11} /> {chatReplyTo.body.slice(0, 28)}
                          <button
                            type="button"
                            onClick={() => setChatReplyTo(null)}
                            style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0 }}
                          >
                            <X size={11} />
                          </button>
                        </span>
                      )}
                      {chatPendingAtts.map((att) => (
                        <span
                          key={att.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 11,
                            padding: '3px 8px',
                            borderRadius: 9999,
                            background: 'rgba(21, 128, 61, 0.25)',
                            color: '#86EFAC',
                          }}
                        >
                          <Check size={11} /> {att.name}
                          <button
                            type="button"
                            onClick={() =>
                              setChatPendingAtts((p) => p.filter((x) => x.id !== att.id))
                            }
                            style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0 }}
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                      {chatSelectedGif && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 11,
                            padding: '3px 8px',
                            borderRadius: 9999,
                            background: 'rgba(209, 176, 90, 0.2)',
                            color: '#EECB72',
                          }}
                        >
                          GIF ready
                          <button
                            type="button"
                            onClick={() => setChatSelectedGif(null)}
                            style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0 }}
                          >
                            <X size={11} />
                          </button>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Emoji / GIF Picker Trays */}
                  {chatShowEmoji && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 6,
                        padding: '8px 12px',
                        borderTop: '1px solid rgba(255,255,255,0.08)',
                        background: 'rgba(255,255,255,0.04)',
                      }}
                    >
                      {MEETING_QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setChatDraft((d) => `${d}${em}`)}
                          style={{
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: 8,
                            width: 30,
                            height: 30,
                            background: 'rgba(255,255,255,0.06)',
                            cursor: 'pointer',
                            fontSize: 15,
                          }}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}

                  {chatShowGif && (
                    <GiphyPicker
                      compact
                      darkSurface
                      onSelect={(url) => {
                        setChatSelectedGif(url);
                        setChatShowGif(false);
                      }}
                    />
                  )}

                  <form
                    onSubmit={handleSendChat}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: 10,
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    {meetingConvId && (
                      <>
                        <input
                          ref={chatFileInputRef}
                          type="file"
                          style={{ display: 'none' }}
                          onChange={(e) => void handleChatFileSelect(e)}
                        />
                        <button
                          type="button"
                          disabled={chatUploading}
                          onClick={() => chatFileInputRef.current?.click()}
                          title="Attach file"
                          aria-label="Attach file"
                          className="km-meeting-msg-act-btn"
                          style={{ width: 28, height: 28, background: 'rgba(255,255,255,0.06)' }}
                        >
                          <Paperclip size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setChatShowEmoji((v) => !v);
                            setChatShowGif(false);
                          }}
                          title="Insert emoji"
                          aria-label="Insert emoji"
                          className="km-meeting-msg-act-btn"
                          style={{ width: 28, height: 28, background: 'rgba(255,255,255,0.06)' }}
                        >
                          <Smile size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setChatShowGif((v) => !v);
                            setChatShowEmoji(false);
                          }}
                          title="Add GIF"
                          aria-label="Add GIF"
                          className="km-meeting-msg-act-btn"
                          style={{
                            width: 28,
                            height: 28,
                            background: 'rgba(255,255,255,0.06)',
                            fontSize: 9.5,
                            fontWeight: 700,
                          }}
                        >
                          GIF
                        </button>
                      </>
                    )}
                    <input
                      type="text"
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      placeholder={chatUploading ? 'Uploading…' : 'Type a message...'}
                      aria-label="Type a meeting message"
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: '8px 12px',
                        borderRadius: 9999,
                        border: '1px solid rgba(255,255,255,0.14)',
                        background: 'rgba(255,255,255,0.06)',
                        color: '#ffffff',
                        fontSize: 13,
                        outline: 'none',
                      }}
                    />
                    <button
                      type="submit"
                      disabled={chatSending || chatUploading}
                      aria-label="Send meeting message"
                      style={{
                        width: 32,
                        height: 32,
                        flexShrink: 0,
                        borderRadius: 9999,
                        border: 'none',
                        background: 'var(--accent-green)',
                        color: '#ffffff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Send size={13} />
                    </button>
                  </form>
                </>
              )}

              {drawer === 'participants' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                  {isHostOrMod && (
                    <div
                      style={{
                        display: 'grid',
                        gap: 6,
                        padding: '10px 14px',
                        borderBottom: '1px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          disabled={moderating}
                          onClick={() => void handleMuteAll()}
                          className="pill-btn"
                          style={modBtnStyle}
                        >
                          <MicOff size={12} /> Mute All
                        </button>
                        <button
                          type="button"
                          disabled={moderating}
                          onClick={() => void handleUnmuteAll()}
                          className="pill-btn"
                          style={modBtnStyle}
                        >
                          <Volume2 size={12} /> Unmute All
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          disabled={moderating}
                          onClick={() => void handleToggleLock()}
                          className="pill-btn"
                          style={{
                            ...modBtnStyle,
                            background: meeting.is_locked ? '#FEF3C7' : modBtnStyle.background,
                            color: meeting.is_locked ? '#92400E' : '#ffffff',
                          }}
                        >
                          {meeting.is_locked ? <Unlock size={12} /> : <Lock size={12} />}
                          {meeting.is_locked ? 'Unlock' : 'Lock'}
                        </button>
                        <button
                          type="button"
                          disabled={moderating}
                          onClick={() => void handleTogglePublishingPolicy()}
                          className="pill-btn"
                          style={modBtnStyle}
                        >
                          <ShieldAlert size={12} />
                          {meeting.allow_participant_publish ? 'Restrict Mic' : 'Allow Mic'}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={moderating}
                        onClick={() => void handleToggleWaitingRoom()}
                        className="pill-btn"
                        style={{
                          ...modBtnStyle,
                          background: meeting.waiting_room_enabled
                            ? 'rgba(74, 222, 128, 0.22)'
                            : modBtnStyle.background,
                        }}
                      >
                        <Users size={12} />
                        Waiting Room: {meeting.waiting_room_enabled ? 'On (Admit Required)' : 'Off'}
                      </button>
                    </div>
                  )}

                  {waitingParticipants.length > 0 && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderBottom: '1px solid rgba(255,255,255,0.08)',
                        display: 'grid',
                        gap: 6,
                        background: 'rgba(74, 222, 128, 0.08)',
                      }}
                    >
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--speaker-ring)' }}>
                        Waiting to Join ({waitingParticipants.length})
                      </div>
                      {waitingParticipants.map((wp) => {
                        const wpLabel = wp.display_name || wp.guest_name || 'Guest';
                        const targetId = wp.user_id || wp.id;
                        return (
                          <div
                            key={wp.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 12,
                            }}
                          >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {wpLabel} ({wp.user_id ? 'User' : 'Guest'})
                            </span>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="pill-btn pill-btn-primary"
                                style={{ padding: '3px 9px', fontSize: 11 }}
                                onClick={() =>
                                  void meetingsApi
                                    .admit(meeting.id, targetId)
                                    .then(() => loadParticipantsAndRequests())
                                    .catch((err) =>
                                      setError(err instanceof ApiError ? err.message : 'Admit failed.')
                                    )
                                }
                              >
                                Admit
                              </button>
                              <button
                                type="button"
                                className="pill-btn"
                                style={{ ...modBtnStyle, padding: '3px 9px', fontSize: 11, flex: 0 }}
                                onClick={() =>
                                  void meetingsApi
                                    .reject(meeting.id, targetId)
                                    .then(() => loadParticipantsAndRequests())
                                    .catch((err) =>
                                      setError(err instanceof ApiError ? err.message : 'Decline failed.')
                                    )
                                }
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isHostOrMod && pendingSpeaking.length > 0 && (
                    <div style={{ padding: '8px 14px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'grid', gap: 6 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--speaker-ring)' }}>
                        Speaking Requests ({pendingSpeaking.length})
                      </div>
                      {pendingSpeaking.map((req) => (
                        <div key={req.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                          <span>{req.participant_identity}</span>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="pill-btn pill-btn-primary"
                              style={{ padding: '2px 8px', fontSize: 11 }}
                              onClick={() =>
                                void meetingsApi
                                  .decideSpeakingRequest(meeting.id, req.id, true)
                                  .then(() => loadParticipantsAndRequests())
                              }
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="pill-btn"
                              style={{ ...modBtnStyle, padding: '2px 8px', fontSize: 11, flex: 0 }}
                              onClick={() =>
                                void meetingsApi
                                  .decideSpeakingRequest(meeting.id, req.id, false)
                                  .then(() => loadParticipantsAndRequests())
                              }
                            >
                              Deny
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'grid', gap: 8, alignContent: 'start' }}>
                    {backendParticipants.map((bp) => {
                      const label = bp.display_name || bp.guest_name || 'Guest';
                      const identity = bp.user_id
                        ? `user:${bp.user_id}`
                        : `guest:${bp.guest_identifier || bp.id}`;
                      return (
                        <div
                          key={bp.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: 'rgba(255,255,255,0.06)',
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
                            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>
                              {bp.role} • {bp.waiting_status}
                              {bp.is_server_muted ? ' • Muted' : ''}
                            </div>
                          </div>

                          {bp.waiting_status === 'waiting' && (isHostOrMod || waitingStatus === 'admitted') && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="pill-btn pill-btn-primary"
                                onClick={() =>
                                  void meetingsApi
                                    .admit(meeting.id, bp.user_id || bp.id)
                                    .then(() => loadParticipantsAndRequests())
                                    .catch((err) =>
                                      setError(err instanceof ApiError ? err.message : 'Admit failed.')
                                    )
                                }
                                aria-label={`Admit ${label}`}
                                style={{ padding: '3px 9px', fontSize: 11 }}
                              >
                                Admit
                              </button>
                              <button
                                type="button"
                                className="pill-btn"
                                onClick={() =>
                                  void meetingsApi
                                    .reject(meeting.id, bp.user_id || bp.id)
                                    .then(() => loadParticipantsAndRequests())
                                    .catch((err) =>
                                      setError(err instanceof ApiError ? err.message : 'Reject failed.')
                                    )
                                }
                                aria-label={`Reject ${label}`}
                                style={{
                                  padding: '3px 8px',
                                  fontSize: 11,
                                  background: 'rgba(239, 68, 68, 0.25)',
                                  color: '#FCA5A5',
                                  borderColor: 'rgba(239, 68, 68, 0.45)',
                                }}
                              >
                                Decline
                              </button>
                            </div>
                          )}

                          {isHostOrMod &&
                            bp.waiting_status === 'admitted' &&
                            bp.user_id !== currentUser?.id && (
                              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                {bp.user_id && (
                                  <>
                                    <button
                                      type="button"
                                      title={bp.is_server_muted ? 'Unmute participant' : 'Mute participant'}
                                      onClick={() =>
                                        void meetingsApi
                                          .muteParticipant(meeting.id, bp.user_id!, !bp.is_server_muted)
                                          .then(() => loadParticipantsAndRequests())
                                      }
                                      style={{
                                        ...tinySquareBtn,
                                        background: bp.is_server_muted
                                          ? '#B91C1C'
                                          : 'rgba(255,255,255,0.12)',
                                      }}
                                      aria-label={`Toggle mute for ${label}`}
                                    >
                                      {bp.is_server_muted ? <MicOff size={12} /> : <Mic size={12} />}
                                    </button>
                                    <select
                                      value={bp.role}
                                      onChange={(e) =>
                                        void meetingsApi
                                          .updateParticipantRole(
                                            meeting.id,
                                            bp.user_id!,
                                            e.target.value as MeetingRole
                                          )
                                          .then(() => loadParticipantsAndRequests())
                                      }
                                      style={{
                                        fontSize: 10.5,
                                        padding: '3px 4px',
                                        borderRadius: 6,
                                        background: 'rgba(255,255,255,0.1)',
                                        color: '#fff',
                                        border: '1px solid rgba(255,255,255,0.14)',
                                      }}
                                    >
                                      <option value="participant">participant</option>
                                      <option value="cohost">cohost</option>
                                    </select>
                                  </>
                                )}
                                <button
                                  type="button"
                                  title="Remove from meeting"
                                  onClick={() =>
                                    void meetingsApi
                                      .removeParticipant(meeting.id, identity)
                                      .then(() => loadParticipantsAndRequests())
                                  }
                                  style={{ ...tinySquareBtn, background: 'rgba(239,68,68,0.28)' }}
                                  aria-label={`Remove ${label}`}
                                >
                                  <UserMinus size={12} />
                                </button>
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {drawer === 'polls' && (
                <PollsPanel
                  meetingId={meeting.id}
                  isHostOrMod={isHostOrMod}
                  refreshSignal={pollsSignal}
                  onError={setError}
                />
              )}

              {drawer === 'breakouts' && (
                <BreakoutsPanel
                  meetingId={meeting.id}
                  isHostOrMod={isHostOrMod}
                  activeBreakoutId={activeRoomTarget.breakout?.id || null}
                  participants={backendParticipants}
                  refreshSignal={breakoutsSignal}
                  onJoinBreakout={handleJoinBreakout}
                  onReturnMain={handleReturnMain}
                  onError={setError}
                  onInfo={setNotice}
                />
              )}

              {drawer === 'recordings' && (
                <RecordingsPanel
                  meetingId={meeting.id}
                  isHostOrMod={isHostOrMod}
                  refreshSignal={recordingsSignal}
                  onError={setError}
                />
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
      )}
      <AttachmentLightboxModal
        target={chatLightboxTarget}
        onClose={() => setChatLightboxTarget(null)}
        onDownload={handleChatDownloadAtt}
      />
    </>
  );
};

const modBtnStyle: React.CSSProperties = {
  flex: 1,
  justifyContent: 'center',
  background: 'rgba(255,255,255,0.1)',
  color: '#ffffff',
  borderColor: 'rgba(255,255,255,0.14)',
  fontSize: 11.5,
  padding: '5px 8px',
};

const tinySquareBtn: React.CSSProperties = {
  width: 26,
  height: 26,
  borderRadius: 7,
  border: 'none',
  color: '#ffffff',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

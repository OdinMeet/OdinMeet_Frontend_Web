import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart2,
  Captions,
  Check,
  Film,
  Grid,
  Hand,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Pause,
  PhoneOff,
  Play,
  Radio,
  RotateCcw,
  Send,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Sparkles,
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
  aiApi,
  breakoutsApi,
  conversationsApi,
  mediaApi,
  meetingsApi,
} from '../lib/api';
import { connectWebSocket, unwrapRealtimeEvent, type WsSubscription } from '../lib/ws';
import type {
  BreakoutRoom,
  ChatMessage,
  JoinMeetingResponse,
  MediaSession,
  MediaType,
  MeetingParticipant,
  MeetingRole,
  SpeakingRequest,
  TranscriptSegment,
  UserProfile,
} from '../types/api';
import { Avatar } from './Avatar';
import { AiPanel, BreakoutsPanel, PollsPanel, RecordingsPanel } from './MeetingPanels';

type DrawerTab = 'chat' | 'participants' | 'polls' | 'breakouts' | 'recordings' | 'ai';

interface MeetingChatItem {
  id: string;
  sender_name: string;
  body: string;
  timestamp: string;
  is_mine?: boolean;
}

interface ParticipantTileProps {
  participant: Participant;
  isSpeaking: boolean;
  isLocal: boolean;
}

const ParticipantTile: React.FC<ParticipantTileProps> = ({
  participant,
  isSpeaking,
  isLocal,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);

  useEffect(() => {
    const syncTracks = () => {
      const camPub = participant.getTrackPublication(Track.Source.Camera);
      const screenPub = participant.getTrackPublication(Track.Source.ScreenShare);
      const micPub = participant.getTrackPublication(Track.Source.Microphone);

      setIsMicOn(Boolean(micPub && !micPub.isMuted));

      const chosenTrack = screenPub?.track ?? camPub?.track;
      const isSubscribedOrLocal =
        chosenTrack && (isLocal || screenPub?.isSubscribed || camPub?.isSubscribed);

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
    };
  }, [participant, isLocal]);

  const displayName = participant.name || participant.identity || 'Participant';

  return (
    <div
      style={{
        position: 'relative',
        borderRadius: 14,
        overflow: 'hidden',
        background: 'var(--bg-dark-tile)',
        border: isSpeaking ? '2px solid var(--speaker-ring)' : '1px solid rgba(255,255,255,0.08)',
        boxShadow: isSpeaking ? '0 0 0 1px rgba(74, 222, 128, 0.3)' : 'none',
        minHeight: 190,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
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
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <Avatar name={displayName} size={64} />
        </div>
      )}

      {/* Name badge */}
      <div
        style={{
          position: 'absolute',
          left: 10,
          bottom: 10,
          padding: '4px 10px',
          borderRadius: 8,
          background: 'rgba(17, 21, 18, 0.72)',
          backdropFilter: 'blur(6px)',
          color: '#ffffff',
          fontSize: 12,
          fontWeight: 500,
        }}
      >
        {displayName}
        {isLocal ? ' (You)' : ''}
        {isSpeaking ? ' (Speaking)' : ''}
      </div>

      {/* Mic status badge */}
      <div
        style={{
          position: 'absolute',
          right: 10,
          bottom: 10,
          width: 28,
          height: 28,
          borderRadius: 9999,
          background: isSpeaking ? 'var(--speaker-ring)' : 'rgba(17, 21, 18, 0.72)',
          color: isSpeaking ? '#0B2412' : '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        aria-label={isMicOn ? 'Microphone on' : 'Microphone muted'}
      >
        {isMicOn ? <Mic size={14} /> : <MicOff size={14} />}
      </div>
    </div>
  );
};

interface MeetingRoomProps {
  joinData: JoinMeetingResponse;
  initialMode?: 'audio' | 'video' | 'screen';
  currentUser?: UserProfile | null;
  onLeave: () => void;
}

export const MeetingRoom: React.FC<MeetingRoomProps> = ({
  joinData,
  initialMode = 'video',
  currentUser,
  onLeave,
}) => {
  const [meeting, setMeeting] = useState(joinData.meeting);
  const [waitingStatus, setWaitingStatus] = useState(joinData.waiting_status);
  const [permissions, setPermissions] = useState(joinData.permissions);
  const [drawer, setDrawer] = useState<DrawerTab | null>('chat');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
  const roomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement>(null);
  const [connected, setConnected] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<Set<string>>(new Set());
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(initialMode === 'video');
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
      roomRef.current?.localParticipant.trackPublications.forEach((pub) => {
        pub.track?.stop();
      });
      await roomRef.current?.disconnect().catch(() => {});
    } catch {
      // Ignore disconnect errors
    }
    await meetingsApi.leave(meeting.id, joinData.guest_token).catch(() => {});
    onLeave();
  }, [joinData.guest_token, meeting.id, onLeave]);

  const performEndForAll = useCallback(async () => {
    if (leftOnceRef.current) return;
    leftOnceRef.current = true;
    try {
      roomRef.current?.localParticipant.trackPublications.forEach((pub) => {
        pub.track?.stop();
      });
      await roomRef.current?.disconnect().catch(() => {});
    } catch {
      // Ignore disconnect errors
    }
    await meetingsApi.end(meeting.id).catch(() => meetingsApi.leave(meeting.id, joinData.guest_token).catch(() => {}));
    onLeave();
  }, [joinData.guest_token, meeting.id, onLeave]);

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

  // Participants & Moderation
  const [backendParticipants, setBackendParticipants] = useState<MeetingParticipant[]>([]);
  const [speakingRequests, setSpeakingRequests] = useState<SpeakingRequest[]>([]);
  const [moderating, setModerating] = useState(false);

  // Shared Media Sync
  const [showMediaPanel, setShowMediaPanel] = useState(false);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaTypeInput, setMediaTypeInput] = useState<MediaType>('video');
  const [sharedMedia, setSharedMedia] = useState<MediaSession | null>(null);
  const sharedVideoRef = useRef<HTMLVideoElement | null>(null);

  // Studio Panels refresh signals
  const [pollsSignal, setPollsSignal] = useState(0);
  const [breakoutsSignal, setBreakoutsSignal] = useState(0);
  const [recordingsSignal, setRecordingsSignal] = useState(0);
  const [transcriptSignal, setTranscriptSignal] = useState(0);
  const [summarySignal, setSummarySignal] = useState(0);

  // Live Captions & Speech Recognition
  const [showCaptionsOverlay, setShowCaptionsOverlay] = useState(false);
  const [liveCaption, setLiveCaption] = useState<{ speaker: string; text: string } | null>(null);
  const [liveSpeechOn, setLiveSpeechOn] = useState(false);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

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
      })
      .on(RoomEvent.DataReceived, (payload, _p, _kind, topic) => {
        if (topic === 'media_sync') {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(payload)) as {
              type?: string;
              data?: MediaSession;
            };
            if (parsed.type === 'media_state_updated' && parsed.data) {
              setSharedMedia(parsed.data);
            } else if (parsed.type === 'media_state_cleared') {
              setSharedMedia(null);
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
          await lp.setMicrophoneEnabled(true).catch((e) => {
            setMicEnabled(false);
            setError(`Microphone permission error: ${(e as Error).message}`);
          });
          if (initialMode === 'video') {
            await lp.setCameraEnabled(true).catch((e) => {
              setCamEnabled(false);
              setError(`Camera permission error: ${(e as Error).message}`);
            });
          } else if (initialMode === 'screen') {
            await lp
              .setScreenShareEnabled(true, { audio: true })
              .then(() => setScreenEnabled(true))
              .catch(() => {});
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
  }, [activeRoomTarget, initialMode, permissions?.can_publish, waitingStatus]);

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

  // Fetch initial shared media & meeting conversation when admitted
  useEffect(() => {
    if (waitingStatus !== 'admitted') return;

    mediaApi
      .get(meeting.id)
      .then((m) => setSharedMedia(m))
      .catch(() => {});

    meetingsApi
      .getConversation(meeting.id)
      .then((conv) => {
        setMeetingConvId(conv.id);
        return conversationsApi.messages(conv.id, 60);
      })
      .then((msgs) => {
        setChatMessages(
          msgs.map((m: ChatMessage) => ({
            id: m.id,
            sender_name:
              currentUser && m.sender_id === currentUser.id
                ? 'You'
                : m.sender_id.slice(0, 8),
            body: m.body,
            timestamp: new Date(m.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            is_mine: Boolean(currentUser && m.sender_id === currentUser.id),
          }))
        );
      })
      .catch(() => {
        // Guest without user JWT falls back to transient meeting WS chat
      });
  }, [meeting.id, waitingStatus, currentUser]);

  // Subscribe to persistent meeting conversation WS when available
  useEffect(() => {
    if (!meetingConvId) return;
    const sub = connectWebSocket(`/ws/conversations/${meetingConvId}`, {
      onMessage: (raw) => {
        const parsed = unwrapRealtimeEvent(raw);
        if (!parsed || parsed.type !== 'message_created' || !parsed.data.message) return;
        const m = parsed.data.message as ChatMessage;
        setChatMessages((prev) => {
          if (prev.some((item) => item.id === m.id)) return prev;
          return [
            ...prev,
            {
              id: m.id,
              sender_name:
                currentUser && m.sender_id === currentUser.id ? 'You' : m.sender_id.slice(0, 8),
              body: m.body,
              timestamp: new Date(m.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
              is_mine: Boolean(currentUser && m.sender_id === currentUser.id),
            },
          ];
        });
      },
    });
    return () => sub.close();
  }, [meetingConvId, currentUser]);

  // Connect /ws/meetings/{id} for moderation, media sync, polls, breakouts, recordings, captions
  useEffect(() => {
    const sub = connectWebSocket(`/ws/meetings/${meeting.id}`, {
      onMessage: (raw) => {
        const parsed = unwrapRealtimeEvent(raw);
        if (!parsed) return;
        const { type, data } = parsed;

        if (type === 'media_state_updated' && data.session) {
          setSharedMedia(data.session as MediaSession);
        } else if (type === 'media_state_cleared') {
          setSharedMedia(null);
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
        } else if (type === 'caption_received' && data.segment) {
          const seg = data.segment as TranscriptSegment;
          setLiveCaption({ speaker: seg.speaker_name, text: seg.text });
          setShowCaptionsOverlay(true);
          setTranscriptSignal((n) => n + 1);
        } else if (type === 'meeting_summary_ready') {
          setSummarySignal((n) => n + 1);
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

  // Sync HTMLVideoElement playback when sharedMedia changes
  useEffect(() => {
    const el = sharedVideoRef.current;
    if (!el || !sharedMedia || sharedMedia.media_type === 'stream') return;
    const targetSec = (sharedMedia.position_ms || 0) / 1000;
    if (Math.abs(el.currentTime - targetSec) > 1.8) {
      el.currentTime = targetSec;
    }
    el.playbackRate = sharedMedia.playback_rate || 1;
    if (sharedMedia.is_playing) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [sharedMedia]);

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
    if (waitingStatus !== 'admitted') return;
    loadParticipantsAndRequests();
    const id = window.setInterval(loadParticipantsAndRequests, 6000);
    return () => window.clearInterval(id);
  }, [waitingStatus, loadParticipantsAndRequests]);

  // Browser Web Speech API live captions toggle
  const toggleLiveSpeech = () => {
    if (liveSpeechOn && speechRecRef.current) {
      speechRecRef.current.stop();
      speechRecRef.current = null;
      setLiveSpeechOn(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setShowCaptionsOverlay((v) => !v);
      setDrawer('ai');
      return;
    }

    const rec = new SpeechRec() as {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: (ev: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence?: number } }>;
      }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = res[0]?.transcript?.trim();
        if (!text) continue;
        setLiveCaption({ speaker: currentUser?.display_name || 'You', text });
        if (res.isFinal) {
          void aiApi
            .ingestCaption(meeting.id, {
              text,
              is_final: true,
              language: 'en',
              confidence: res[0]?.confidence,
            })
            .catch(() => {});
        }
      }
    };
    rec.onerror = () => setLiveSpeechOn(false);
    rec.onend = () => setLiveSpeechOn(false);
    rec.start();
    speechRecRef.current = rec;
    setLiveSpeechOn(true);
    setShowCaptionsOverlay(true);
  };

  useEffect(() => {
    return () => {
      speechRecRef.current?.stop();
    };
  }, []);

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !micEnabled;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicEnabled(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to toggle microphone.');
    }
  };

  const toggleCam = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !camEnabled;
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
    if (!text) return;
    setChatDraft('');
    if (meetingConvId) {
      try {
        const sent = await conversationsApi.sendMessage(meetingConvId, { body: text });
        setChatMessages((prev) =>
          prev.some((x) => x.id === sent.id)
            ? prev
            : [
                ...prev,
                {
                  id: sent.id,
                  sender_name: 'You',
                  body: sent.body,
                  timestamp: new Date(sent.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                  is_mine: true,
                },
              ]
        );
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed sending chat message.');
      }
    } else {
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

  const handleShareMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaUrlInput.trim()) return;
    try {
      const session = await mediaApi.set(meeting.id, {
        media_url: mediaUrlInput.trim(),
        media_type: mediaTypeInput,
        autoplay: true,
        expected_revision: sharedMedia?.revision,
      });
      setSharedMedia(session);
      setMediaUrlInput('');
      setShowMediaPanel(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 412) {
        const fresh = await mediaApi.get(meeting.id).catch(() => null);
        setSharedMedia(fresh);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to set shared media.');
    }
  };

  const handleMediaControl = async (
    action: 'play' | 'pause' | 'seek' | 'set_rate',
    positionMs?: number,
    playbackRate?: number
  ) => {
    if (!sharedMedia) return;
    try {
      const updated = await mediaApi.control(meeting.id, {
        action,
        position_ms: positionMs,
        playback_rate: playbackRate,
        expected_revision: sharedMedia.revision,
      });
      setSharedMedia(updated);
    } catch (err) {
      if (err instanceof ApiError && err.status === 412) {
        const fresh = await mediaApi.get(meeting.id).catch(() => null);
        setSharedMedia(fresh);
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

  const participantCount = Math.max(participants.length, backendParticipants.length || 1);
  const gridCols =
    participants.length <= 1 ? '1fr' : participants.length <= 4 ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)';
  const pendingSpeaking = speakingRequests.filter((r) => r.status === 'pending');
  const waitingParticipants = backendParticipants.filter((p) => p.waiting_status === 'waiting');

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
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas)',
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Hidden container for remote audio elements */}
      <div ref={audioContainerRef} style={{ display: 'none' }} />

      {/* Outer Rounded Frame */}
      <div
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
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
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                {participantCount} participant{participantCount === 1 ? '' : 's'} • Studio Call • Code:{' '}
                <strong>{meeting.join_code}</strong>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                  d && ['polls', 'breakouts', 'recordings', 'ai'].includes(d) ? null : 'polls'
                )
              }
              className={`pill-btn ${drawer && ['polls', 'breakouts', 'recordings', 'ai'].includes(drawer) ? 'pill-btn-primary' : ''}`}
            >
              <Sparkles size={14} /> Studio Tools
            </button>
          </div>
        </header>

        {/* Dark Canvas + Right Frosted Drawer */}
        <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
          {/* Main Video Grid */}
          <div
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

            {/* Collaborative External Media Player */}
            {sharedMedia && (
              <div
                style={{
                  display: 'grid',
                  gap: 8,
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.08)',
                  color: '#ffffff',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <Film size={16} style={{ color: 'var(--speaker-ring)', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {sharedMedia.title || sharedMedia.media_url} ({sharedMedia.playback_rate}x)
                    </span>
                  </div>
                  {canControlMedia && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() =>
                          void handleMediaControl(
                            'seek',
                            Math.max(0, (sharedMedia.position_ms || 0) - 10000)
                          )
                        }
                        className="pill-btn"
                        style={{ padding: '4px 8px', fontSize: 11.5 }}
                        aria-label="Seek backward 10 seconds"
                      >
                        <SkipBack size={12} /> -10s
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleMediaControl(sharedMedia.is_playing ? 'pause' : 'play')
                        }
                        className="pill-btn"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                      >
                        {sharedMedia.is_playing ? <Pause size={12} /> : <Play size={12} />}
                        {sharedMedia.is_playing ? 'Pause' : 'Play'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleMediaControl('seek', (sharedMedia.position_ms || 0) + 10000)
                        }
                        className="pill-btn"
                        style={{ padding: '4px 8px', fontSize: 11.5 }}
                        aria-label="Seek forward 10 seconds"
                      >
                        +10s <SkipForward size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleMediaControl(
                            'set_rate',
                            undefined,
                            sharedMedia.playback_rate >= 1.5 ? 1 : 1.5
                          )
                        }
                        className="pill-btn"
                        style={{ padding: '4px 8px', fontSize: 11.5 }}
                      >
                        {sharedMedia.playback_rate >= 1.5 ? '1x' : '1.5x'}
                      </button>
                      {isHostOrMod && (
                        <button
                          type="button"
                          onClick={() => void handleClearMedia()}
                          className="pill-btn"
                          style={{ padding: '4px 8px', fontSize: 12 }}
                        >
                          Close
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {sharedMedia.media_type !== 'stream' && (
                  <video
                    ref={sharedVideoRef}
                    src={sharedMedia.media_url}
                    controls={false}
                    playsInline
                    style={{
                      width: '100%',
                      maxHeight: 220,
                      borderRadius: 10,
                      background: '#000',
                      display: sharedMedia.media_type === 'audio' ? 'none' : 'block',
                    }}
                  />
                )}
              </div>
            )}

            {!connected && participants.length === 0 ? (
              <div
                style={{
                  flex: 1,
                  display: 'grid',
                  placeItems: 'center',
                  color: 'rgba(255,255,255,0.65)',
                  fontSize: 14,
                }}
              >
                Connecting to LiveKit studio room…
              </div>
            ) : (
              <div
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
                  />
                ))}
              </div>
            )}

            {/* Live AI Caption Overlay */}
            {showCaptionsOverlay && liveCaption && (
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  bottom: 78,
                  transform: 'translateX(-50%)',
                  maxWidth: '82%',
                  padding: '8px 14px',
                  borderRadius: 12,
                  background: 'rgba(11, 16, 13, 0.82)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: '#ffffff',
                  fontSize: 13,
                  textAlign: 'center',
                  zIndex: 8,
                }}
              >
                <strong style={{ color: 'var(--speaker-ring)' }}>{liveCaption.speaker}: </strong>
                {liveCaption.text}
              </div>
            )}

            {/* Floating White Bottom Control Dock */}
            <div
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
                  background: micEnabled ? 'var(--bg-sage-soft)' : '#FEE2E2',
                  color: micEnabled ? 'var(--text-primary)' : '#B91C1C',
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
                  background: camEnabled ? 'var(--bg-sage-soft)' : '#FEE2E2',
                  color: camEnabled ? 'var(--text-primary)' : '#B91C1C',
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
                    background: screenEnabled ? 'var(--accent-green-light)' : '#E0F2FE',
                    color: screenEnabled ? 'var(--accent-green)' : '#0369A1',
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
                    aria-label="Collaborative external media playback"
                    style={{ background: 'var(--bg-sage-soft)', borderColor: 'transparent' }}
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
                        width: 260,
                        background: '#ffffff',
                        borderRadius: 14,
                        border: '1px solid var(--border-subtle)',
                        boxShadow: 'var(--shadow-card)',
                        padding: 12,
                        display: 'grid',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 700 }}>Sync External Media</div>
                      <select
                        value={mediaTypeInput}
                        onChange={(e) => setMediaTypeInput(e.target.value as MediaType)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle)',
                          fontSize: 12.5,
                        }}
                      >
                        <option value="video">Video</option>
                        <option value="audio">Audio</option>
                        <option value="stream">External Stream Link</option>
                      </select>
                      <input
                        type="url"
                        required
                        value={mediaUrlInput}
                        onChange={(e) => setMediaUrlInput(e.target.value)}
                        placeholder="https://..."
                        style={{
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle)',
                          fontSize: 12.5,
                        }}
                      />
                      <button type="submit" className="pill-btn pill-btn-primary" style={{ justifyContent: 'center' }}>
                        Share Playback
                      </button>
                    </form>
                  )}
                </div>
              )}

              <button
                type="button"
                className="icon-circle-btn"
                onClick={toggleLiveSpeech}
                aria-label="Toggle live captions"
                style={{
                  background: liveSpeechOn ? 'var(--accent-green-light)' : 'var(--bg-sage-soft)',
                  color: liveSpeechOn ? 'var(--accent-green)' : 'var(--text-primary)',
                  borderColor: 'transparent',
                }}
              >
                <Captions size={16} />
              </button>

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
                    ['ai', 'AI', <Sparkles key="a" size={13} />],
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
                      chatMessages.map((m) => (
                        <div
                          key={m.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: m.is_mine ? 'flex-end' : 'flex-start',
                            gap: 4,
                          }}
                        >
                          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>
                            {m.sender_name} {m.timestamp}
                          </span>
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
                            }}
                          >
                            {m.body}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={handleSendChat}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: 12,
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <input
                      type="text"
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      placeholder="Type a message..."
                      aria-label="Type a meeting message"
                      style={{
                        flex: 1,
                        padding: '9px 14px',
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
                      aria-label="Send meeting message"
                      style={{
                        width: 34,
                        height: 34,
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
                      <Send size={14} />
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

              {drawer === 'ai' && (
                <AiPanel
                  meetingId={meeting.id}
                  liveSpeechOn={liveSpeechOn}
                  onToggleLiveSpeech={toggleLiveSpeech}
                  refreshSignal={transcriptSignal}
                  summarySignal={summarySignal}
                  onError={setError}
                />
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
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

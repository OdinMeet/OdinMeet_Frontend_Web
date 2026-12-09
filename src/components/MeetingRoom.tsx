import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Film,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Play,
  Pause,
  Send,
  ShieldAlert,
  Unlock,
  Users,
  Video,
  VideoOff,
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
import { ApiError, LIVEKIT_URL, meetingsApi } from '../lib/api';
import { connectWebSocket, type WsSubscription } from '../lib/ws';
import type { JoinMeetingResponse, MeetingParticipant } from '../types/api';
import { Avatar } from './Avatar';

interface MeetingChatItem {
  id: string;
  sender_name: string;
  body: string;
  timestamp: string;
  is_mine?: boolean;
}

interface SharedMediaState {
  url: string;
  playing: boolean;
  updatedBy: string;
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
          background: isSpeaking
            ? 'var(--speaker-ring)'
            : 'rgba(17, 21, 18, 0.72)',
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
  onLeave: () => void;
}

export const MeetingRoom: React.FC<MeetingRoomProps> = ({
  joinData,
  initialMode = 'video',
  onLeave,
}) => {
  const [meeting, setMeeting] = useState(joinData.meeting);
  const [waitingStatus, setWaitingStatus] = useState(joinData.waiting_status);
  const [drawer, setDrawer] = useState<'chat' | 'participants' | null>('chat');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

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

  // Chat & Moderation & External Media
  const wsRef = useRef<WsSubscription | null>(null);
  const [chatMessages, setChatMessages] = useState<MeetingChatItem[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [backendParticipants, setBackendParticipants] = useState<MeetingParticipant[]>([]);
  const [moderating, setModerating] = useState(false);

  const [showMediaPanel, setShowMediaPanel] = useState(false);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [sharedMedia, setSharedMedia] = useState<SharedMediaState | null>(null);

  const isHostOrMod = useMemo(
    () => ['host', 'cohost', 'admin', 'owner'].includes(joinData.role),
    [joinData.role]
  );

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

  // Connect LiveKit Room
  useEffect(() => {
    if (waitingStatus !== 'admitted' || !joinData.livekit_token) return;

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
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setActiveSpeakerIds(new Set(speakers.map((s) => s.identity)));
      })
      .on(RoomEvent.Disconnected, () => {
        setConnected(false);
      });

    let cancelled = false;

    const connectRoom = async () => {
      try {
        const targetUrl = joinData.livekit_url || LIVEKIT_URL;
        await room.connect(targetUrl, joinData.livekit_token!);
        if (cancelled) {
          await room.disconnect();
          return;
        }
        setConnected(true);
        syncParticipants();

        const lp: LocalParticipant = room.localParticipant;
        if (joinData.permissions?.can_publish !== false) {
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
            await lp.setScreenShareEnabled(true, { audio: true }).then(() => {
              setScreenEnabled(true);
            }).catch(() => {});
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
  }, [joinData, initialMode, waitingStatus]);

  // Connect /ws/meetings/{id} for chat, moderation, and collaborative media playback
  useEffect(() => {
    const sub = connectWebSocket(`/ws/meetings/${meeting.id}`, {
      onMessage: (raw) => {
        const evt = raw as {
          type?: string;
          id?: string;
          sender_name?: string;
          body?: string;
          created_at?: string;
          waiting_status?: JoinMeetingResponse['waiting_status'];
          media?: SharedMediaState;
          is_locked?: boolean;
        };
        if (evt.type === 'chat' && evt.body) {
          setChatMessages((prev) => [
            ...prev,
            {
              id: evt.id || `${Date.now()}`,
              sender_name: evt.sender_name || 'Participant',
              body: evt.body!,
              timestamp: new Date(evt.created_at || Date.now()).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
            },
          ]);
        } else if (evt.type === 'media_sync' && evt.media) {
          setSharedMedia(evt.media);
        } else if (evt.type === 'waiting_update' && evt.waiting_status) {
          setWaitingStatus(evt.waiting_status);
        } else if (typeof evt.is_locked === 'boolean') {
          setMeeting((m) => ({ ...m, is_locked: evt.is_locked! }));
        }
      },
      onError: () => {
        // Non-fatal if meeting WS is unavailable
      },
    });
    wsRef.current = sub;
    return () => {
      sub.close();
      wsRef.current = null;
    };
  }, [meeting.id]);

  // Poll participants when Participants drawer is open
  useEffect(() => {
    if (drawer !== 'participants') return;
    let cancelled = false;
    const load = () => {
      meetingsApi
        .participants(meeting.id)
        .then((list) => {
          if (!cancelled) setBackendParticipants(list);
        })
        .catch(() => {});
    };
    load();
    const id = window.setInterval(load, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [drawer, meeting.id]);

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

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text) return;
    const msg: MeetingChatItem = {
      id: `${Date.now()}`,
      sender_name: 'You',
      body: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      is_mine: true,
    };
    setChatMessages((prev) => [...prev, msg]);
    wsRef.current?.send({ type: 'chat', body: text, sender_name: joinData.identity });
    setChatDraft('');
  };

  const handleMuteAll = async () => {
    setModerating(true);
    try {
      await meetingsApi.muteAll(meeting.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to mute all participants.');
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

  const handleAdmit = async (userId: string) => {
    try {
      await meetingsApi.admit(meeting.id, userId);
      setBackendParticipants((prev) =>
        prev.map((p) => (p.user_id === userId ? { ...p, waiting_status: 'admitted' } : p))
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to admit participant.');
    }
  };

  const handleReject = async (userId: string) => {
    try {
      await meetingsApi.reject(meeting.id, userId);
      setBackendParticipants((prev) =>
        prev.map((p) => (p.user_id === userId ? { ...p, waiting_status: 'rejected' } : p))
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reject participant.');
    }
  };

  const handleShareMedia = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaUrlInput.trim()) return;
    const nextState: SharedMediaState = {
      url: mediaUrlInput.trim(),
      playing: true,
      updatedBy: joinData.identity,
    };
    setSharedMedia(nextState);
    wsRef.current?.send({ type: 'media_sync', media: nextState });
    setShowMediaPanel(false);
  };

  const toggleMediaPlayback = () => {
    if (!sharedMedia) return;
    const nextState = { ...sharedMedia, playing: !sharedMedia.playing };
    setSharedMedia(nextState);
    wsRef.current?.send({ type: 'media_sync', media: nextState });
  };

  const participantCount = Math.max(participants.length, backendParticipants.length || 1);
  const gridCols =
    participants.length <= 1 ? '1fr' : participants.length <= 4 ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)';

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
          <button type="button" className="pill-btn" onClick={onLeave}>
            Leave Waiting Room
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
              paddingBottom: 88,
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

            {/* Collaborative External Media Player */}
            {sharedMedia && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.08)',
                  color: '#ffffff',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <Film size={16} style={{ color: 'var(--speaker-ring)', flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Shared Media: {sharedMedia.url}
                  </span>
                </div>
                {isHostOrMod && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={toggleMediaPlayback}
                      className="pill-btn"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                    >
                      {sharedMedia.playing ? <Pause size={12} /> : <Play size={12} />}
                      {sharedMedia.playing ? 'Pause' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSharedMedia(null)}
                      className="pill-btn"
                      style={{ padding: '4px 8px', fontSize: 12 }}
                    >
                      Close
                    </button>
                  </div>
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
                onClick={toggleMic}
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
                onClick={toggleCam}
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

              {isHostOrMod && (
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

              <span style={{ width: 1, height: 22, background: 'var(--border-subtle)', margin: '0 2px' }} />

              <button
                type="button"
                className="icon-circle-btn"
                onClick={onLeave}
                aria-label="Leave meeting"
                style={{
                  background: 'var(--danger)',
                  color: '#ffffff',
                  borderColor: 'var(--danger)',
                }}
              >
                <PhoneOff size={16} />
              </button>
            </div>
          </div>

          {/* Frosted Dark-Glass Right Drawer */}
          {drawer && (
            <aside
              aria-label={drawer === 'chat' ? 'Meeting Chat' : 'Participants and Moderation'}
              style={{
                width: 330,
                background: 'rgba(19, 25, 21, 0.88)',
                backdropFilter: 'blur(18px)',
                borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                flexDirection: 'column',
                color: '#ffffff',
              }}
            >
              {drawer === 'chat' ? (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '14px 16px',
                      borderBottom: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 600 }}>Meeting Chat</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--speaker-ring)' }}>
                      Live
                    </span>
                  </div>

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
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '14px 16px',
                      borderBottom: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 600 }}>
                      Participants ({participantCount})
                    </span>
                    {isHostOrMod && (
                      <ShieldAlert size={15} style={{ color: 'var(--speaker-ring)' }} />
                    )}
                  </div>

                  {isHostOrMod && (
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        padding: '10px 14px',
                        borderBottom: '1px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      <button
                        type="button"
                        disabled={moderating}
                        onClick={handleMuteAll}
                        className="pill-btn"
                        style={{
                          flex: 1,
                          justifyContent: 'center',
                          background: 'rgba(255,255,255,0.1)',
                          color: '#ffffff',
                          borderColor: 'rgba(255,255,255,0.14)',
                          fontSize: 12,
                        }}
                      >
                        <MicOff size={13} /> Mute All
                      </button>
                      <button
                        type="button"
                        disabled={moderating}
                        onClick={handleToggleLock}
                        className="pill-btn"
                        style={{
                          flex: 1,
                          justifyContent: 'center',
                          background: meeting.is_locked ? '#FEF3C7' : 'rgba(255,255,255,0.1)',
                          color: meeting.is_locked ? '#92400E' : '#ffffff',
                          borderColor: 'rgba(255,255,255,0.14)',
                          fontSize: 12,
                        }}
                      >
                        {meeting.is_locked ? <Unlock size={13} /> : <Lock size={13} />}
                        {meeting.is_locked ? 'Unlock' : 'Lock'}
                      </button>
                    </div>
                  )}

                  <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'grid', gap: 8, alignContent: 'start' }}>
                    {backendParticipants.map((bp) => {
                      const label = bp.display_name || bp.guest_name || 'Guest';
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
                            </div>
                          </div>

                          {isHostOrMod && bp.waiting_status === 'waiting' && bp.user_id && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                onClick={() => handleAdmit(bp.user_id!)}
                                aria-label={`Admit ${label}`}
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 8,
                                  border: 'none',
                                  background: 'var(--accent-green)',
                                  color: '#ffffff',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReject(bp.user_id!)}
                                aria-label={`Reject ${label}`}
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 8,
                                  border: 'none',
                                  background: 'var(--danger)',
                                  color: '#ffffff',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <X size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};

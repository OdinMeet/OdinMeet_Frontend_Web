import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Track, type Participant } from 'livekit-client';
import {
  Captions,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MediaSession } from '../types/api';

type ResolvedKind = 'youtube' | 'iframe' | 'video' | 'audio';

interface ResolvedSource {
  kind: ResolvedKind;
  src: string;
  embedId?: string;
  originalUrl: string;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

const YOUTUBE_QUALITY_LEVELS: Array<{ id: string; label: string; short: string }> = [
  { id: 'auto', label: 'Auto (Recommended)', short: 'Auto' },
  { id: 'hd1080', label: '1080p HD', short: '1080p' },
  { id: 'hd720', label: '720p HD', short: '720p' },
  { id: 'large', label: '480p', short: '480p' },
  { id: 'medium', label: '360p', short: '360p' },
  { id: 'small', label: '240p', short: '240p' },
];

const QUALITY_SHORT_MAP: Record<string, string> = {
  auto: 'Auto',
  default: 'Auto',
  highres: '4K+',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};

const CAPTION_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'ja', label: 'Japanese' },
];

export interface VoiceFocusParticipant {
  participant: Participant;
  isSpeaking: boolean;
  isLocal: boolean;
}

interface VoiceFocusSquircleCardProps {
  voiceFocus: VoiceFocusParticipant;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onHide: () => void;
}

const VoiceFocusSquircleCard: React.FC<VoiceFocusSquircleCardProps> = ({
  voiceFocus,
  containerRef,
  onHide,
}) => {
  const { participant, isSpeaking, isLocal } = voiceFocus;
  const cardRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    const syncTracks = () => {
      const camPub = participant.getTrackPublication(Track.Source.Camera);
      const chosenTrack = camPub?.track;
      const canShow = Boolean(chosenTrack && !chosenTrack.isMuted && (isLocal || camPub?.isSubscribed));
      if (canShow && chosenTrack && videoRef.current) {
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

  const clampPos = useCallback(
    (x: number, y: number) => {
      const root = containerRef.current;
      const card = cardRef.current;
      if (!root || !card) return { x, y };
      const maxX = Math.max(8, root.clientWidth - card.offsetWidth - 8);
      const maxY = Math.max(54, root.clientHeight - card.offsetHeight - 96);
      return {
        x: Math.max(8, Math.min(maxX, x)),
        y: Math.max(54, Math.min(maxY, y)),
      };
    },
    [containerRef]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const root = containerRef.current;
    const card = cardRef.current;
    if (!root || !card) return;
    const rootRect = root.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const origX = cardRect.left - rootRect.left;
    const origY = cardRect.top - rootRect.top;

    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
    };
    setPos(clampPos(origX, origY));
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    setPos(clampPos(drag.origX + dx, drag.origY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const displayName = participant.name || participant.identity || 'Speaker';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      ref={cardRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      title="Drag to move speaker card"
      style={{
        position: 'absolute',
        zIndex: 38,
        ...(pos ? { left: pos.x, top: pos.y } : { right: 18, bottom: 108 }),
        width: 138,
        height: 138,
        borderRadius: 34,
        overflow: 'hidden',
        background: '#14171C',
        border: isSpeaking
          ? '2.5px solid #D1B05A'
          : '1.5px solid rgba(255, 255, 255, 0.24)',
        boxShadow: isSpeaking
          ? '0 0 0 3px rgba(209, 176, 90, 0.3), 0 16px 36px rgba(0,0,0,0.62)'
          : '0 16px 36px rgba(0,0,0,0.55)',
        cursor: dragging ? 'grabbing' : 'grab',
        touchAction: 'none',
        userSelect: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: dragging ? 'none' : 'border-color 150ms ease, box-shadow 150ms ease',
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
          objectFit: 'cover',
          display: hasVideo ? 'block' : 'none',
          transform: isLocal ? 'scaleX(-1)' : undefined,
          pointerEvents: 'none',
        }}
      />

      {!hasVideo && (
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 9999,
            background: 'rgba(209, 176, 90, 0.22)',
            border: '1px solid rgba(209, 176, 90, 0.5)',
            color: '#EECB72',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: 17,
            pointerEvents: 'none',
          }}
        >
          {initials || 'S'}
        </div>
      )}

      {/* Hide Speaker Card Button */}
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onHide();
        }}
        aria-label="Hide speaker video card"
        title="Hide speaker card"
        style={{
          position: 'absolute',
          top: 9,
          right: 9,
          width: 24,
          height: 24,
          borderRadius: 9999,
          border: '1px solid rgba(255,255,255,0.2)',
          background: 'rgba(12, 14, 16, 0.72)',
          color: '#F5F2EA',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <EyeOff size={12} />
      </button>

      {/* Voice Focus Name Pill */}
      <div
        style={{
          position: 'absolute',
          left: 10,
          right: 10,
          bottom: 9,
          padding: '3px 8px',
          borderRadius: 9999,
          background: 'rgba(12, 14, 16, 0.74)',
          backdropFilter: 'blur(6px)',
          border: '1px solid rgba(255,255,255,0.12)',
          color: '#F5F2EA',
          fontSize: 10.5,
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: 9999,
            flexShrink: 0,
            background: isSpeaking ? '#4ADE80' : '#D1B05A',
          }}
        />
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {isLocal ? 'You' : displayName}
        </span>
      </div>
    </div>
  );
};

export function normalizeMediaUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function formatTimeMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getExpectedPositionMs(
  session: MediaSession,
  knownDurationMs?: number,
  clockSkewMs = 0
): number {
  let pos = Math.max(0, session.position_ms || 0);
  if (session.is_playing) {
    const updatedMs = Date.parse(session.updated_at);
    if (Number.isFinite(updatedMs)) {
      const elapsed = Math.max(0, Date.now() - clockSkewMs - updatedMs);
      pos += elapsed * (session.playback_rate || 1);
    }
  }
  const dur = knownDurationMs && knownDurationMs > 0 ? knownDurationMs : session.duration_ms || 0;
  if (dur > 0) {
    pos = Math.min(pos, dur);
  }
  return Math.max(0, pos);
}

function extractYouTubeId(urlObj: URL): string | null {
  const host = urlObj.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = urlObj.pathname.split('/').filter(Boolean)[0];
    return id || null;
  }
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const v = urlObj.searchParams.get('v');
    if (v) return v;
    const parts = urlObj.pathname.split('/').filter(Boolean);
    if (
      parts.length >= 2 &&
      ['embed', 'shorts', 'live', 'v'].includes(parts[0])
    ) {
      return parts[1];
    }
  }
  return null;
}

function classifyMediaSource(
  rawUrl: string,
  mediaType: MediaSession['media_type'],
  forceKind?: 'video' | 'iframe',
  initialAutoplay = false
): ResolvedSource {
  const normalized = normalizeMediaUrl(rawUrl);

  if (forceKind === 'video') {
    return { kind: 'video', src: normalized, originalUrl: normalized };
  }

  let parsed: URL | null = null;
  try {
    parsed = new URL(normalized);
  } catch {
    parsed = null;
  }

  const apNum = initialAutoplay ? '1' : '0';
  const apBool = initialAutoplay ? 'true' : 'false';

  if (parsed) {
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname;

    // 1. YouTube (single OdinMeet controller bar with controls=0 & JS API sync)
    const ytId = extractYouTubeId(parsed);
    if (ytId) {
      const originParam =
        typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
      return {
        kind: 'youtube',
        src: `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=${apNum}&controls=0&enablejsapi=1&disablekb=1&modestbranding=1&rel=0&playsinline=1${originParam}`,
        embedId: ytId,
        originalUrl: normalized,
      };
    }

    // 2. Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = path.match(/\/(?:video\/)?(\d+)/);
      if (match?.[1]) {
        return {
          kind: 'iframe',
          src: `https://player.vimeo.com/video/${match[1]}?autoplay=${apNum}`,
          originalUrl: normalized,
        };
      }
    }

    // 3. Dailymotion
    if (host === 'dailymotion.com' || host === 'dai.ly') {
      const dmMatch =
        host === 'dai.ly'
          ? path.match(/^\/([a-zA-Z0-9]+)/)
          : path.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]+)/);
      if (dmMatch?.[1]) {
        return {
          kind: 'iframe',
          src: `https://www.dailymotion.com/embed/video/${dmMatch[1]}?autoplay=${apNum}`,
          originalUrl: normalized,
        };
      }
    }

    // 4. Loom
    if (host === 'loom.com' && (path.startsWith('/share/') || path.startsWith('/embed/'))) {
      const id = path.split('/').filter(Boolean)[1];
      if (id) {
        return {
          kind: 'iframe',
          src: `https://www.loom.com/embed/${encodeURIComponent(id)}?autoplay=${apNum}`,
          originalUrl: normalized,
        };
      }
    }

    // 5. Streamable
    if (host === 'streamable.com') {
      const id = path.split('/').filter(Boolean).pop();
      if (id) {
        return {
          kind: 'iframe',
          src: `https://streamable.com/e/${encodeURIComponent(id)}?autoplay=${apNum}`,
          originalUrl: normalized,
        };
      }
    }

    // 6. Google Drive video preview
    if (host === 'drive.google.com') {
      const m = path.match(/\/file\/d\/([^/]+)/);
      if (m?.[1]) {
        return {
          kind: 'iframe',
          src: `https://drive.google.com/file/d/${encodeURIComponent(m[1])}/preview`,
          originalUrl: normalized,
        };
      }
    }

    // 7. Twitch
    if (host === 'twitch.tv' || host === 'player.twitch.tv') {
      const parent = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
      const parts = path.split('/').filter(Boolean);
      if (parts[0] === 'videos' && parts[1]) {
        return {
          kind: 'iframe',
          src: `https://player.twitch.tv/?video=${encodeURIComponent(parts[1])}&parent=${encodeURIComponent(parent)}&autoplay=${apBool}`,
          originalUrl: normalized,
        };
      }
      if (parts[0] && host === 'twitch.tv') {
        return {
          kind: 'iframe',
          src: `https://player.twitch.tv/?channel=${encodeURIComponent(parts[0])}&parent=${encodeURIComponent(parent)}&autoplay=${apBool}`,
          originalUrl: normalized,
        };
      }
    }

    // 8. Wistia
    if (host.includes('wistia.') && (path.includes('/medias/') || path.includes('/embed/'))) {
      const id = path.split('/').filter(Boolean).pop();
      if (id) {
        return {
          kind: 'iframe',
          src: `https://fast.wistia.net/embed/iframe/${encodeURIComponent(id)}?autoPlay=${apBool}`,
          originalUrl: normalized,
        };
      }
    }

    if (forceKind === 'iframe') {
      return { kind: 'iframe', src: normalized, originalUrl: normalized };
    }

    const lowerPath = path.toLowerCase();
    if (
      mediaType === 'audio' ||
      /\.(mp3|wav|ogg|m4a|aac|flac|opus)(\?|$)/i.test(lowerPath)
    ) {
      return { kind: 'audio', src: normalized, originalUrl: normalized };
    }

    if (
      /\.(mp4|webm|mov|m4v|ogv|mkv|m3u8)(\?|$)/i.test(lowerPath) ||
      mediaType === 'video'
    ) {
      return { kind: 'video', src: normalized, originalUrl: normalized };
    }

    return { kind: 'iframe', src: normalized, originalUrl: normalized };
  }

  return {
    kind: mediaType === 'audio' ? 'audio' : mediaType === 'stream' ? 'iframe' : 'video',
    src: normalized,
    originalUrl: normalized,
  };
}

interface SharedMediaPlayerProps {
  session: MediaSession;
  canControl: boolean;
  isHostOrMod: boolean;
  compact?: boolean;
  voiceFocus?: VoiceFocusParticipant | null;
  onShareTab?: () => void;
  onControl: (
    action: 'play' | 'pause' | 'seek' | 'set_rate',
    positionMs?: number,
    playbackRate?: number
  ) => void;
  onClear: () => void;
}

export const SharedMediaPlayer: React.FC<SharedMediaPlayerProps> = ({
  session,
  canControl,
  isHostOrMod,
  compact = false,
  voiceFocus = null,
  onShareTab,
  onControl,
  onClear,
}) => {
  const playerRootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const controlsPopoverRef = useRef<HTMLDivElement | null>(null);

  const [forceMode, setForceMode] = useState<'video' | 'iframe' | undefined>(undefined);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [mutedForAutoplay, setMutedForAutoplay] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pipHidden, setPipHidden] = useState(false);
  const [openMenu, setOpenMenu] = useState<'none' | 'quality' | 'captions'>('none');
  const [selectedQuality, setSelectedQuality] = useState<string>('auto');
  const [ytAvailableQualities, setYtAvailableQualities] = useState<string[]>([]);
  const [ytCurrentQuality, setYtCurrentQuality] = useState<string | null>(null);
  const [nativeVideoRes, setNativeVideoRes] = useState<string | null>(null);
  const [captionsEnabled, setCaptionsEnabled] = useState<boolean>(false);
  const [captionLang, setCaptionLang] = useState<string>('en');
  const [nativeTracks, setNativeTracks] = useState<Array<{ index: number; label: string; lang: string }>>([]);
  const [selectedNativeTrackIdx, setSelectedNativeTrackIdx] = useState<number>(0);
  const [knownDurationMs, setKnownDurationMs] = useState<number>(session.duration_ms || 0);
  const [displayPosMs, setDisplayPosMs] = useState<number>(() =>
    getExpectedPositionMs(session, session.duration_ms || 0)
  );
  const [draggingSeekMs, setDraggingSeekMs] = useState<number | null>(null);
  const [embedAutoplay, setEmbedAutoplay] = useState<boolean>(session.is_playing);
  const ytDurationRef = useRef<number>(0);
  const ytReadyRef = useRef<boolean>(false);
  const ytCurrentTimeRef = useRef<{ posMs: number; updatedAtMs: number } | null>(null);
  const lastMediaUrlRef = useRef<string>(session.media_url);
  const sessionRef = useRef<MediaSession>(session);
  const canControlRef = useRef<boolean>(canControl);
  const draggingSeekRef = useRef<number | null>(draggingSeekMs);
  const selectedQualityRef = useRef<string>(selectedQuality);
  const captionsEnabledRef = useRef<boolean>(captionsEnabled);
  const captionLangRef = useRef<string>(captionLang);
  const clockSkewMsRef = useRef<number>(0);
  const anchorRef = useRef<{
    revision: number;
    mediaUrl: string;
    basePosMs: number;
    anchoredAtMs: number;
    isPlaying: boolean;
    rate: number;
  } | null>(null);
  const lastAppliedRevisionRef = useRef<{ revision: number; mediaUrl: string } | null>(null);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  const mutedForAutoplayRef = useRef(mutedForAutoplay);
  const knownDurationRef = useRef(knownDurationMs);

  sessionRef.current = session;
  canControlRef.current = canControl;
  draggingSeekRef.current = draggingSeekMs;
  selectedQualityRef.current = selectedQuality;
  captionsEnabledRef.current = captionsEnabled;
  captionLangRef.current = captionLang;
  volumeRef.current = volume;
  mutedRef.current = muted;
  mutedForAutoplayRef.current = mutedForAutoplay;
  knownDurationRef.current = knownDurationMs;

  useEffect(() => {
    if (lastMediaUrlRef.current !== session.media_url) {
      lastMediaUrlRef.current = session.media_url;
      setEmbedAutoplay(session.is_playing);
    }
    setForceMode(undefined);
    setMutedForAutoplay(false);
    setFallbackNotice(null);
    setDraggingSeekMs(null);
    setOpenMenu('none');
    setSelectedQuality('auto');
    setYtAvailableQualities([]);
    setYtCurrentQuality(null);
    setNativeVideoRes(null);
    setNativeTracks([]);
    setKnownDurationMs(session.duration_ms || 0);
    ytDurationRef.current = 0;
    ytReadyRef.current = false;
    ytCurrentTimeRef.current = null;
    lastAppliedRevisionRef.current = null;
  }, [session.media_url, session.media_type]);

  // Close Quality / Captions menus when clicking outside
  useEffect(() => {
    if (openMenu === 'none') return;
    const onDocDown = (e: PointerEvent) => {
      if (
        controlsPopoverRef.current &&
        !controlsPopoverRef.current.contains(e.target as Node)
      ) {
        setOpenMenu('none');
      }
    };
    document.addEventListener('pointerdown', onDocDown);
    return () => document.removeEventListener('pointerdown', onDocDown);
  }, [openMenu]);

  useEffect(() => {
    if (session.duration_ms && session.duration_ms > 0) {
      setKnownDurationMs((prev) => (prev > 0 ? prev : session.duration_ms || 0));
    }
  }, [session.duration_ms]);

  const resolved = useMemo(
    () => classifyMediaSource(session.media_url, session.media_type, forceMode, embedAutoplay),
    [session.media_url, session.media_type, forceMode, embedAutoplay]
  );

  // Compute expected synced position using local clock-skew-free anchor once a live update arrives
  const getAnchoredPositionMs = useCallback((s: MediaSession): number => {
    const anchor = anchorRef.current;
    const dur = knownDurationRef.current > 0 ? knownDurationRef.current : s.duration_ms || 0;
    if (anchor && anchor.revision === s.revision && anchor.mediaUrl === s.media_url) {
      let pos = anchor.basePosMs;
      if (anchor.isPlaying) {
        const elapsed = Math.max(0, Date.now() - anchor.anchoredAtMs);
        pos += elapsed * (anchor.rate || 1);
      }
      if (dur > 0) pos = Math.min(pos, dur);
      return Math.max(0, pos);
    }
    return getExpectedPositionMs(s, dur, clockSkewMsRef.current);
  }, []);

  // Apply local volume & mute settings to active HTML5 media or YouTube iframe
  useEffect(() => {
    const el = resolved.kind === 'video' ? videoRef.current : resolved.kind === 'audio' ? audioRef.current : null;
    if (el) {
      el.volume = volume;
      el.muted = muted || mutedForAutoplay;
    }
    if (resolved.kind === 'youtube' && ytReadyRef.current && iframeRef.current?.contentWindow) {
      const win = iframeRef.current.contentWindow;
      const send = (func: string, args: unknown[] = []) => {
        win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
      };
      send(muted || mutedForAutoplay ? 'mute' : 'unMute');
      send('setVolume', [Math.round(volume * 100)]);
    }
  }, [volume, muted, mutedForAutoplay, resolved.kind]);

  // Helper returning exact live position in milliseconds
  const readLivePositionMs = useCallback(() => {
    const el =
      resolved.kind === 'video'
        ? videoRef.current
        : resolved.kind === 'audio'
          ? audioRef.current
          : null;
    if (el && Number.isFinite(el.currentTime) && el.readyState >= 1) {
      return Math.round(el.currentTime * 1000);
    }
    if (resolved.kind === 'youtube' && ytCurrentTimeRef.current) {
      const sample = ytCurrentTimeRef.current;
      const age = sessionRef.current.is_playing
        ? Math.max(0, Date.now() - sample.updatedAtMs) * (sessionRef.current.playback_rate || 1)
        : 0;
      const est = sample.posMs + age;
      const dur = knownDurationRef.current;
      return Math.round(dur > 0 ? Math.min(est, dur) : est);
    }
    return Math.round(getAnchoredPositionMs(sessionRef.current));
  }, [resolved.kind, getAnchoredPositionMs]);

  // Sync HTMLVideoElement / HTMLAudioElement playback with server session state
  const applyHtmlMediaSync = useCallback(
    (forceSeek = false) => {
      if (resolved.kind !== 'video' && resolved.kind !== 'audio') return;
      const el = resolved.kind === 'video' ? videoRef.current : audioRef.current;
      if (!el) return;
      const s = sessionRef.current;

      const targetMs = getAnchoredPositionMs(s);
      const targetSec = targetMs / 1000;
      const thresholdSec = forceSeek ? 0.5 : s.is_playing ? 1.5 : 0.45;

      if (
        el.readyState >= 1 &&
        Number.isFinite(el.currentTime) &&
        Math.abs(el.currentTime - targetSec) > thresholdSec
      ) {
        try {
          el.currentTime = targetSec;
        } catch {
          // ignore before metadata loaded
        }
      }

      el.playbackRate = s.playback_rate || 1;
      el.volume = volumeRef.current;
      el.muted = mutedRef.current || mutedForAutoplayRef.current;

      if (s.is_playing) {
        if (el.paused) {
          void el.play().catch(() => {
            // Browser autoplay policy blocked unmuted autoplay: mute locally and play so sync stays intact
            el.muted = true;
            setMutedForAutoplay(true);
            void el.play().catch(() => {});
          });
        }
      } else if (!el.paused) {
        el.pause();
      }
    },
    [resolved.kind, getAnchoredPositionMs]
  );

  // Sync YouTube IFrame API via postMessage (only seeks when drift exceeds threshold)
  const syncYouTubePlayer = useCallback(
    (forceSeek = false) => {
      if (resolved.kind !== 'youtube' || !ytReadyRef.current || !iframeRef.current?.contentWindow) {
        return;
      }
      const s = sessionRef.current;
      const win = iframeRef.current.contentWindow;
      const sendCmd = (func: string, args: unknown[] = []) => {
        win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
      };

      const targetMs = getAnchoredPositionMs(s);
      const targetSec = Math.floor(targetMs / 1000);
      const liveYtMs = ytCurrentTimeRef.current
        ? ytCurrentTimeRef.current.posMs +
          (s.is_playing
            ? Math.max(0, Date.now() - ytCurrentTimeRef.current.updatedAtMs) * (s.playback_rate || 1)
            : 0)
        : null;
      const driftMs = liveYtMs !== null ? Math.abs(liveYtMs - targetMs) : null;
      const seekThresholdMs = forceSeek ? 900 : s.is_playing ? 1800 : 800;
      const shouldSeek =
        driftMs === null ? targetMs > 1000 || forceSeek : driftMs > seekThresholdMs;

      sendCmd('setPlaybackRate', [s.playback_rate || 1]);
      if (shouldSeek) {
        sendCmd('seekTo', [targetSec, true]);
        ytCurrentTimeRef.current = { posMs: targetMs, updatedAtMs: Date.now() };
      }
      sendCmd(s.is_playing ? 'playVideo' : 'pauseVideo');
      sendCmd(mutedRef.current || mutedForAutoplayRef.current ? 'mute' : 'unMute');
      sendCmd('setVolume', [Math.round(volumeRef.current * 100)]);
    },
    [resolved.kind, getAnchoredPositionMs]
  );

  // Apply authoritative session changes ONCE per revision (no duplicate seeks on re-renders)
  useEffect(() => {
    const prev = lastAppliedRevisionRef.current;
    if (prev && prev.revision === session.revision && prev.mediaUrl === session.media_url) {
      return;
    }

    const isLiveTransition = prev !== null && prev.mediaUrl === session.media_url;
    const updatedMs = Date.parse(session.updated_at);
    if (isLiveTransition && Number.isFinite(updatedMs)) {
      clockSkewMsRef.current = Date.now() - updatedMs;
    }

    anchorRef.current = {
      revision: session.revision,
      mediaUrl: session.media_url,
      basePosMs: Math.max(0, session.position_ms || 0),
      anchoredAtMs: isLiveTransition
        ? Date.now()
        : Number.isFinite(updatedMs)
          ? updatedMs + clockSkewMsRef.current
          : Date.now(),
      isPlaying: session.is_playing,
      rate: session.playback_rate || 1,
    };

    lastAppliedRevisionRef.current = {
      revision: session.revision,
      mediaUrl: session.media_url,
    };

    const forceSeek = !isLiveTransition;
    applyHtmlMediaSync(forceSeek);
    syncYouTubePlayer(forceSeek);
  }, [
    session.revision,
    session.media_url,
    session.is_playing,
    session.position_ms,
    session.playback_rate,
    session.updated_at,
    resolved.src,
    applyHtmlMediaSync,
    syncYouTubePlayer,
  ]);

  // Listen to YouTube IFrame API onReady, onStateChange, duration & time updates
  useEffect(() => {
    if (resolved.kind !== 'youtube') return;
    ytReadyRef.current = false;

    const sendListening = () => {
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'listening' }),
          '*'
        );
      }
    };
    const retryId = window.setInterval(() => {
      if (ytReadyRef.current) {
        window.clearInterval(retryId);
        return;
      }
      sendListening();
    }, 300);

    const onMessage = (e: MessageEvent) => {
      if (typeof e.data !== 'string') return;
      try {
        const msg = JSON.parse(e.data) as {
          event?: string;
          info?:
            | number
            | string
            | {
                duration?: number;
                currentTime?: number;
                playerState?: number;
                playbackQuality?: string;
                availableQualityLevels?: string[];
              };
        };

        if (msg.event === 'onReady') {
          ytReadyRef.current = true;
          window.clearInterval(retryId);
          syncYouTubePlayer(true);
          const win = iframeRef.current?.contentWindow;
          if (win) {
            if (selectedQualityRef.current !== 'auto') {
              win.postMessage(
                JSON.stringify({
                  event: 'command',
                  func: 'setPlaybackQuality',
                  args: [selectedQualityRef.current],
                }),
                '*'
              );
            }
            if (captionsEnabledRef.current) {
              win.postMessage(
                JSON.stringify({ event: 'command', func: 'loadModule', args: ['captions'] }),
                '*'
              );
              win.postMessage(
                JSON.stringify({
                  event: 'command',
                  func: 'setOption',
                  args: ['captions', 'track', { languageCode: captionLangRef.current }],
                }),
                '*'
              );
            }
          }
          return;
        }

        if (msg.event === 'onPlaybackQualityChange' && typeof msg.info === 'string') {
          setYtCurrentQuality(msg.info);
          return;
        }

        const enforceState = (playerState: number) => {
          const s = sessionRef.current;
          const win = iframeRef.current?.contentWindow;
          if (!win) return;
          // Enforce server pause state if autoplay/seekTo accidentally starts playback
          if (!s.is_playing && playerState === 1) {
            win.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*');
          } else if (s.is_playing && !canControlRef.current && playerState === 2) {
            win.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
          }
        };

        if (msg.event === 'onStateChange' && typeof msg.info === 'number') {
          enforceState(msg.info);
          return;
        }

        if (msg.event === 'infoDelivery' && msg.info && typeof msg.info === 'object') {
          if (typeof msg.info.duration === 'number' && msg.info.duration > 0) {
            const durMs = Math.round(msg.info.duration * 1000);
            ytDurationRef.current = durMs;
            setKnownDurationMs((prev) => (prev > 0 ? prev : durMs));
          }
          if (typeof msg.info.currentTime === 'number') {
            const posMs = Math.round(msg.info.currentTime * 1000);
            ytCurrentTimeRef.current = { posMs, updatedAtMs: Date.now() };
            if (draggingSeekRef.current === null) {
              setDisplayPosMs(posMs);
            }
          }
          if (typeof msg.info.playbackQuality === 'string') {
            setYtCurrentQuality(msg.info.playbackQuality);
          }
          if (Array.isArray(msg.info.availableQualityLevels)) {
            setYtAvailableQualities(msg.info.availableQualityLevels);
          }
          if (typeof msg.info.playerState === 'number') {
            enforceState(msg.info.playerState);
          }
        }
      } catch {
        // ignore unrelated postMessages
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.clearInterval(retryId);
      window.removeEventListener('message', onMessage);
    };
  }, [resolved.kind, resolved.src, syncYouTubePlayer]);

  // Smooth live timeline readout tick
  useEffect(() => {
    if (draggingSeekMs !== null) return;
    const tick = () => {
      const s = sessionRef.current;
      const el =
        resolved.kind === 'video'
          ? videoRef.current
          : resolved.kind === 'audio'
            ? audioRef.current
            : null;
      if (el && Number.isFinite(el.duration) && el.duration > 0) {
        const durMs = Math.round(el.duration * 1000);
        setKnownDurationMs((prev) => (Math.abs(prev - durMs) > 500 ? durMs : prev));
      }
      if (el && el.readyState >= 1) {
        setDisplayPosMs(Math.round(el.currentTime * 1000));
      } else if (resolved.kind === 'youtube' && ytCurrentTimeRef.current) {
        const sample = ytCurrentTimeRef.current;
        const est = s.is_playing
          ? sample.posMs + Math.max(0, Date.now() - sample.updatedAtMs) * (s.playback_rate || 1)
          : sample.posMs;
        setDisplayPosMs(Math.round(est));
      } else {
        setDisplayPosMs(Math.round(getAnchoredPositionMs(s)));
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [resolved.kind, draggingSeekMs, getAnchoredPositionMs]);

  // Track Fullscreen API state
  useEffect(() => {
    const onFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === playerRootRef.current));
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    const root = playerRootRef.current;
    if (!root) return;
    if (document.fullscreenElement === root) {
      void document.exitFullscreen().catch(() => {});
    } else if (root.requestFullscreen) {
      void root.requestFullscreen().catch(() => {});
    }
  };

  const handleTogglePlayPause = () => {
    if (!canControl) return;
    const liveMs = readLivePositionMs();
    onControl(session.is_playing ? 'pause' : 'play', liveMs);
  };

  const handleSkipBy = (deltaMs: number) => {
    if (!canControl) return;
    const liveMs = readLivePositionMs();
    const maxMs = knownDurationMs > 0 ? knownDurationMs : Number.MAX_SAFE_INTEGER;
    const target = Math.max(0, Math.min(maxMs, liveMs + deltaMs));
    onControl('seek', target);
  };

  const handleCycleRate = () => {
    if (!canControl) return;
    const idx = PLAYBACK_RATES.findIndex((r) => Math.abs(r - (session.playback_rate || 1)) < 0.05);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    onControl('set_rate', readLivePositionMs(), nextRate);
  };

  const handleMuteToggle = () => {
    if (mutedForAutoplay) {
      setMutedForAutoplay(false);
      setMuted(false);
      const el = videoRef.current || audioRef.current;
      if (el) {
        el.muted = false;
        if (session.is_playing) {
          void el.play().catch(() => {});
        }
      }
      return;
    }
    setMuted((m) => !m);
  };

  const handleSelectQuality = (qualityId: string) => {
    setSelectedQuality(qualityId);
    setOpenMenu('none');
    if (resolved.kind === 'youtube' && iframeRef.current?.contentWindow) {
      const targetQ = qualityId === 'auto' ? 'default' : qualityId;
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'setPlaybackQuality', args: [targetQ] }),
        '*'
      );
    }
  };

  const applyCaptionsState = useCallback(
    (enabled: boolean, lang: string, nativeIdx: number) => {
      if (resolved.kind === 'youtube' && iframeRef.current?.contentWindow) {
        const win = iframeRef.current.contentWindow;
        if (enabled) {
          win.postMessage(
            JSON.stringify({ event: 'command', func: 'loadModule', args: ['captions'] }),
            '*'
          );
          win.postMessage(
            JSON.stringify({
              event: 'command',
              func: 'setOption',
              args: ['captions', 'track', { languageCode: lang }],
            }),
            '*'
          );
        } else {
          win.postMessage(
            JSON.stringify({
              event: 'command',
              func: 'setOption',
              args: ['captions', 'track', {}],
            }),
            '*'
          );
          win.postMessage(
            JSON.stringify({ event: 'command', func: 'unloadModule', args: ['captions'] }),
            '*'
          );
        }
      } else if (resolved.kind === 'video' && videoRef.current) {
        const tracks = videoRef.current.textTracks;
        for (let i = 0; i < tracks.length; i += 1) {
          tracks[i].mode = enabled && i === nativeIdx ? 'showing' : 'disabled';
        }
      }
    },
    [resolved.kind]
  );

  const syncNativeVideoCapabilities = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.videoHeight > 0) {
      setNativeVideoRes(`${el.videoHeight}p`);
    }
    const list: Array<{ index: number; label: string; lang: string }> = [];
    for (let i = 0; i < el.textTracks.length; i += 1) {
      const t = el.textTracks[i];
      list.push({
        index: i,
        label: t.label || t.language || `Track ${i + 1}`,
        lang: t.language || '',
      });
    }
    setNativeTracks(list);
    applyCaptionsState(captionsEnabledRef.current, captionLangRef.current, selectedNativeTrackIdx);
  };

  const handleNativeMediaError = () => {
    if (resolved.kind === 'video' && forceMode !== 'iframe') {
      setForceMode('iframe');
      setFallbackNotice('Switched to embedded web player for this video link.');
    }
  };

  if (compact) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '8px 10px',
          borderRadius: 10,
          background: 'rgba(209, 176, 90, 0.14)',
          border: '1px solid rgba(209, 176, 90, 0.4)',
          color: '#F5F2EA',
          fontSize: 12,
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          <Film size={14} style={{ color: '#D1B05A', flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {session.title || session.media_url}
          </span>
        </span>
        {canControl && (
          <button
            type="button"
            onClick={handleTogglePlayPause}
            style={{
              border: 'none',
              borderRadius: 9999,
              padding: '3px 9px',
              background: '#D1B05A',
              color: '#0C181F',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {session.is_playing ? 'Pause' : 'Play'}
          </button>
        )}
      </div>
    );
  }

  const showUnifiedController =
    resolved.kind === 'video' || resolved.kind === 'audio' || resolved.kind === 'youtube';
  const effectiveDurationMs =
    knownDurationMs > 0 ? knownDurationMs : Math.max(displayPosMs + 60000, 120000);
  const currentScrubMs = draggingSeekMs !== null ? draggingSeekMs : displayPosMs;
  const progressPct = Math.min(100, Math.max(0, (currentScrubMs / effectiveDurationMs) * 100));
  const isEffectivelyMuted = muted || mutedForAutoplay || volume === 0;

  return (
    <div
      ref={playerRootRef}
      style={{
        flex: 1,
        minHeight: 360,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: isFullscreen ? 0 : 16,
        background: '#111317',
        border: isFullscreen ? 'none' : '1px solid rgba(209, 176, 90, 0.35)',
        color: '#ffffff',
        overflow: 'hidden',
      }}
    >
      {/* Clean Top Metadata Bar (No duplicate transport controls) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          padding: '10px 14px',
          background: 'rgba(20, 23, 28, 0.96)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
          <Film size={16} style={{ color: '#D1B05A', flexShrink: 0 }} />
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={resolved.originalUrl}
          >
            {session.title || session.media_url}
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 9999,
              fontSize: 10.5,
              fontWeight: 600,
              flexShrink: 0,
              background: session.is_playing
                ? 'rgba(21, 128, 61, 0.25)'
                : 'rgba(209, 176, 90, 0.16)',
              color: session.is_playing ? '#86EFAC' : '#EECB72',
              border: session.is_playing
                ? '1px solid rgba(134, 239, 172, 0.35)'
                : '1px solid rgba(209, 176, 90, 0.35)',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: 9999,
                background: session.is_playing ? '#4ADE80' : '#D1B05A',
              }}
            />
            {session.is_playing ? 'Synced Live' : 'Paused'}
          </span>
          {fallbackNotice && (
            <span style={{ fontSize: 11, color: '#D0C5B2' }}>{fallbackNotice}</span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {isFullscreen && voiceFocus && pipHidden && (
            <button
              type="button"
              onClick={() => setPipHidden(false)}
              className="pill-btn"
              style={{
                padding: '4px 10px',
                fontSize: 11.5,
                background: 'rgba(209, 176, 90, 0.18)',
                borderColor: 'rgba(209, 176, 90, 0.5)',
                color: '#EECB72',
              }}
              title="Show active speaker video card"
            >
              <Eye size={12} /> Show Speaker
            </button>
          )}

          {resolved.kind !== 'audio' && (
            <button
              type="button"
              onClick={() =>
                setForceMode((m) =>
                  m === 'iframe' || resolved.kind === 'iframe' || resolved.kind === 'youtube'
                    ? 'video'
                    : 'iframe'
                )
              }
              className="pill-btn"
              style={{ padding: '4px 9px', fontSize: 11.5 }}
              title="Switch between direct video player and embedded web player"
            >
              <RefreshCw size={12} />
              {resolved.kind === 'video' ? 'Embed Mode' : 'Video Mode'}
            </button>
          )}

          <a
            href={resolved.originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pill-btn"
            style={{ padding: '4px 9px', fontSize: 11.5, textDecoration: 'none' }}
            title="Open media link in a new tab"
          >
            <ExternalLink size={12} /> Open
          </a>

          {(isHostOrMod || canControl) && (
            <button
              type="button"
              onClick={onClear}
              className="pill-btn"
              style={{
                padding: '4px 9px',
                fontSize: 11.5,
                background: 'rgba(186, 26, 26, 0.28)',
                borderColor: 'rgba(186, 26, 26, 0.45)',
                color: '#FFDAD6',
              }}
              aria-label="Close shared media"
            >
              <X size={12} /> Close
            </button>
          )}
        </div>
      </div>

      {/* Blocked-iframe guidance bar for arbitrary webpages (e.g. X-Frame-Options: DENY) */}
      {resolved.kind === 'iframe' &&
        !resolved.src.includes('/embed') &&
        !resolved.src.includes('player.') &&
        !resolved.src.includes('drive.google.com') && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              padding: '8px 14px',
              background: 'rgba(209, 176, 90, 0.14)',
              borderBottom: '1px solid rgba(209, 176, 90, 0.28)',
              fontSize: 12,
              color: '#F5F2EA',
            }}
          >
            <span>
              If this site shows <strong>"refused to connect"</strong>, it blocks iframe embedding. Open it in a tab and share that tab with audio.
            </span>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <a
                href={resolved.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pill-btn"
                style={{ padding: '4px 10px', fontSize: 11.5, textDecoration: 'none' }}
              >
                <ExternalLink size={12} /> Open in Tab
              </a>
              {onShareTab && (
                <button
                  type="button"
                  onClick={onShareTab}
                  className="pill-btn pill-btn-primary"
                  style={{ padding: '4px 10px', fontSize: 11.5 }}
                >
                  Share Tab + Audio
                </button>
              )}
            </div>
          </div>
        )}

      {/* Large Media Stage (Clean, zero duplicate browser control bars) */}
      <div
        style={{
          flex: 1,
          minHeight: 260,
          background: '#050608',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {resolved.kind === 'video' && (
          <video
            key={resolved.src}
            ref={videoRef}
            src={resolved.src}
            playsInline
            onClick={canControl ? handleTogglePlayPause : undefined}
            onLoadedMetadata={() => {
              syncNativeVideoCapabilities();
              applyHtmlMediaSync(true);
            }}
            onError={handleNativeMediaError}
            style={{
              width: '100%',
              height: '100%',
              maxHeight: '100%',
              objectFit: 'contain',
              display: 'block',
              cursor: canControl ? 'pointer' : 'default',
            }}
          />
        )}

        {resolved.kind === 'audio' && (
          <div
            style={{
              padding: 28,
              width: '100%',
              maxWidth: 480,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: 9999,
                background: 'rgba(209, 176, 90, 0.16)',
                border: '1px solid rgba(209, 176, 90, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Volume2 size={32} style={{ color: '#D1B05A' }} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#F5F2EA' }}>
                {session.title || 'Synced Audio Stream'}
              </div>
              <div style={{ fontSize: 12, color: '#D0C5B2', marginTop: 4 }}>
                {session.is_playing ? 'Playing in sync for everyone' : 'Paused by host'}
              </div>
            </div>
            <audio
              key={resolved.src}
              ref={audioRef}
              src={resolved.src}
              onLoadedMetadata={() => applyHtmlMediaSync(true)}
              style={{ display: 'none' }}
            />
          </div>
        )}

        {(resolved.kind === 'youtube' || resolved.kind === 'iframe') && (
          <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 280 }}>
            <iframe
              key={resolved.src}
              ref={iframeRef}
              src={resolved.src}
              title={session.title || 'Shared Meeting Media'}
              onLoad={() => {
                if (resolved.kind === 'youtube' && iframeRef.current?.contentWindow) {
                  iframeRef.current.contentWindow.postMessage(
                    JSON.stringify({ event: 'listening' }),
                    '*'
                  );
                }
              }}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              style={{
                width: '100%',
                height: '100%',
                minHeight: 280,
                border: 'none',
                display: 'block',
                pointerEvents: resolved.kind === 'youtube' ? 'none' : 'auto',
              }}
            />
            {resolved.kind === 'youtube' && (
              <div
                onClick={canControl ? handleTogglePlayPause : undefined}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  cursor: canControl ? 'pointer' : 'default',
                  background: 'transparent',
                }}
              />
            )}
          </div>
        )}
        {isFullscreen && voiceFocus && !pipHidden && (
          <VoiceFocusSquircleCard
            voiceFocus={voiceFocus}
            containerRef={playerRootRef}
            onHide={() => setPipHidden(true)}
          />
        )}
      </div>

      {/* Single Unified Synced Media Controller Bar */}
      {showUnifiedController && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '10px 14px 12px',
            background: 'linear-gradient(180deg, rgba(18, 20, 24, 0.96) 0%, #0C0E10 100%)',
            borderTop: '1px solid rgba(209, 176, 90, 0.22)',
          }}
        >
          {/* Progress & Seek Scrubber */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                fontFamily: 'Fira Code, monospace',
                fontSize: 11,
                color: '#F5F2EA',
                fontVariantNumeric: 'tabular-nums',
                minWidth: 40,
              }}
            >
              {formatTimeMs(currentScrubMs)}
            </span>

            <input
              type="range"
              aria-label="Seek shared media timeline"
              min={0}
              max={effectiveDurationMs}
              step={500}
              value={Math.min(effectiveDurationMs, currentScrubMs)}
              disabled={!canControl}
              onChange={(e) => {
                if (!canControl) return;
                setDraggingSeekMs(Number(e.target.value));
              }}
              onMouseUp={() => {
                if (!canControl || draggingSeekMs === null) return;
                onControl('seek', draggingSeekMs);
                setDraggingSeekMs(null);
              }}
              onTouchEnd={() => {
                if (!canControl || draggingSeekMs === null) return;
                onControl('seek', draggingSeekMs);
                setDraggingSeekMs(null);
              }}
              onKeyUp={() => {
                if (!canControl || draggingSeekMs === null) return;
                onControl('seek', draggingSeekMs);
                setDraggingSeekMs(null);
              }}
              style={{
                flex: 1,
                height: 5,
                appearance: 'none',
                WebkitAppearance: 'none',
                borderRadius: 9999,
                outline: 'none',
                cursor: canControl ? 'pointer' : 'default',
                accentColor: '#D1B05A',
                background: `linear-gradient(to right, #D1B05A 0%, #D1B05A ${progressPct}%, rgba(255,255,255,0.2) ${progressPct}%, rgba(255,255,255,0.2) 100%)`,
              }}
            />

            <span
              style={{
                fontFamily: 'Fira Code, monospace',
                fontSize: 11,
                color: '#D0C5B2',
                fontVariantNumeric: 'tabular-nums',
                minWidth: 40,
                textAlign: 'right',
              }}
            >
              {knownDurationMs > 0 ? formatTimeMs(knownDurationMs) : 'LIVE'}
            </span>
          </div>

          {/* Control Buttons Row (Exactly 1 button/control per function) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            {/* Left: Synced Transport & Speed */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {canControl ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleSkipBy(-10000)}
                    aria-label="Seek backward 10 seconds"
                    title="Back 10s (synced)"
                    style={{
                      height: 32,
                      padding: '0 10px',
                      borderRadius: 9999,
                      border: '1px solid rgba(255,255,255,0.14)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#F5F2EA',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <SkipBack size={13} /> 10s
                  </button>

                  <button
                    type="button"
                    onClick={handleTogglePlayPause}
                    aria-label={session.is_playing ? 'Pause for everyone' : 'Play for everyone'}
                    title={session.is_playing ? 'Pause for everyone' : 'Play for everyone'}
                    style={{
                      height: 34,
                      padding: '0 14px',
                      borderRadius: 9999,
                      border: 'none',
                      background: '#D1B05A',
                      color: '#0C181F',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      boxShadow: '0 4px 12px rgba(209, 176, 90, 0.35)',
                    }}
                  >
                    {session.is_playing ? <Pause size={14} /> : <Play size={14} />}
                    <span>{session.is_playing ? 'Pause' : 'Play'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSkipBy(10000)}
                    aria-label="Seek forward 10 seconds"
                    title="Forward 10s (synced)"
                    style={{
                      height: 32,
                      padding: '0 10px',
                      borderRadius: 9999,
                      border: '1px solid rgba(255,255,255,0.14)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#F5F2EA',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    10s <SkipForward size={13} />
                  </button>

                  <button
                    type="button"
                    onClick={handleCycleRate}
                    aria-label="Change playback speed"
                    title="Cycle playback speed (synced)"
                    style={{
                      height: 32,
                      padding: '0 10px',
                      borderRadius: 9999,
                      border: '1px solid rgba(255,255,255,0.14)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#EECB72',
                      fontFamily: 'Fira Code, monospace',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {session.playback_rate || 1}x
                  </button>
                </>
              ) : (
                <span
                  style={{
                    fontSize: 12,
                    color: '#D0C5B2',
                    padding: '4px 10px',
                    borderRadius: 9999,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  {session.is_playing ? 'Host playing' : 'Host paused'} • {session.playback_rate || 1}x
                </span>
              )}
            </div>

            {/* Right: Quality, Captions, Local Volume / Mute & Single Fullscreen Toggle */}
            <div
              ref={controlsPopoverRef}
              style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8 }}
            >
              {(resolved.kind === 'youtube' || resolved.kind === 'video') && (
                <>
                  {/* Captions (CC) Control */}
                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu((m) => (m === 'captions' ? 'none' : 'captions'))
                      }
                      aria-label="Captions and subtitles"
                      aria-expanded={openMenu === 'captions'}
                      title={captionsEnabled ? 'Captions On' : 'Captions Off'}
                      style={{
                        height: 32,
                        padding: '0 10px',
                        borderRadius: 9999,
                        border: captionsEnabled
                          ? '1px solid #D1B05A'
                          : '1px solid rgba(255,255,255,0.14)',
                        background: captionsEnabled
                          ? 'rgba(209, 176, 90, 0.22)'
                          : 'rgba(255,255,255,0.06)',
                        color: captionsEnabled ? '#EECB72' : '#F5F2EA',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <Captions size={14} />
                      <span>CC</span>
                    </button>

                    {openMenu === 'captions' && (
                      <div
                        role="menu"
                        aria-label="Caption settings"
                        style={{
                          position: 'absolute',
                          bottom: 'calc(100% + 8px)',
                          right: 0,
                          width: 210,
                          borderRadius: 12,
                          background: '#16191F',
                          border: '1px solid rgba(209, 176, 90, 0.45)',
                          boxShadow: '0 14px 36px rgba(0,0,0,0.6)',
                          padding: 8,
                          zIndex: 50,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const next = !captionsEnabled;
                            setCaptionsEnabled(next);
                            applyCaptionsState(next, captionLang, selectedNativeTrackIdx);
                            if (!next) setOpenMenu('none');
                          }}
                          style={{
                            width: '100%',
                            padding: '7px 10px',
                            borderRadius: 8,
                            border: 'none',
                            background: captionsEnabled
                              ? 'rgba(209, 176, 90, 0.22)'
                              : 'rgba(255,255,255,0.08)',
                            color: captionsEnabled ? '#EECB72' : '#F5F2EA',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span>{captionsEnabled ? 'Captions: ON' : 'Captions: OFF'}</span>
                          <span>{captionsEnabled ? 'Disable' : 'Enable'}</span>
                        </button>

                        {resolved.kind === 'youtube' ? (
                          <div style={{ display: 'grid', gap: 2 }}>
                            <div style={{ fontSize: 10.5, color: '#D0C5B2', padding: '2px 4px' }}>
                              Subtitle Language
                            </div>
                            {CAPTION_LANGUAGES.map((lang) => {
                              const active = captionsEnabled && captionLang === lang.code;
                              return (
                                <button
                                  key={lang.code}
                                  type="button"
                                  onClick={() => {
                                    setCaptionLang(lang.code);
                                    setCaptionsEnabled(true);
                                    applyCaptionsState(true, lang.code, selectedNativeTrackIdx);
                                    setOpenMenu('none');
                                  }}
                                  style={{
                                    width: '100%',
                                    padding: '5px 8px',
                                    borderRadius: 7,
                                    border: 'none',
                                    background: active
                                      ? 'rgba(209, 176, 90, 0.18)'
                                      : 'transparent',
                                    color: active ? '#EECB72' : '#F5F2EA',
                                    fontSize: 12,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    textAlign: 'left',
                                  }}
                                >
                                  <span>{lang.label}</span>
                                  {active && <Check size={12} />}
                                </button>
                              );
                            })}
                          </div>
                        ) : nativeTracks.length > 0 ? (
                          <div style={{ display: 'grid', gap: 2 }}>
                            <div style={{ fontSize: 10.5, color: '#D0C5B2', padding: '2px 4px' }}>
                              Subtitle Tracks
                            </div>
                            {nativeTracks.map((tr) => {
                              const active = captionsEnabled && selectedNativeTrackIdx === tr.index;
                              return (
                                <button
                                  key={tr.index}
                                  type="button"
                                  onClick={() => {
                                    setSelectedNativeTrackIdx(tr.index);
                                    setCaptionsEnabled(true);
                                    applyCaptionsState(true, captionLang, tr.index);
                                    setOpenMenu('none');
                                  }}
                                  style={{
                                    width: '100%',
                                    padding: '5px 8px',
                                    borderRadius: 7,
                                    border: 'none',
                                    background: active
                                      ? 'rgba(209, 176, 90, 0.18)'
                                      : 'transparent',
                                    color: active ? '#EECB72' : '#F5F2EA',
                                    fontSize: 12,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    textAlign: 'left',
                                  }}
                                >
                                  <span>{tr.label}</span>
                                  {active && <Check size={12} />}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div style={{ fontSize: 11, color: '#D0C5B2', padding: '2px 6px' }}>
                            No subtitle track embedded in this video source.
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quality Control */}
                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu((m) => (m === 'quality' ? 'none' : 'quality'))
                      }
                      aria-label="Video quality"
                      aria-expanded={openMenu === 'quality'}
                      title="Video quality"
                      style={{
                        height: 32,
                        padding: '0 10px',
                        borderRadius: 9999,
                        border:
                          selectedQuality !== 'auto'
                            ? '1px solid #D1B05A'
                            : '1px solid rgba(255,255,255,0.14)',
                        background:
                          selectedQuality !== 'auto'
                            ? 'rgba(209, 176, 90, 0.2)'
                            : 'rgba(255,255,255,0.06)',
                        color: selectedQuality !== 'auto' ? '#EECB72' : '#F5F2EA',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <SlidersHorizontal size={13} />
                      <span>
                        {selectedQuality === 'auto'
                          ? ytCurrentQuality && QUALITY_SHORT_MAP[ytCurrentQuality]
                            ? `Auto (${QUALITY_SHORT_MAP[ytCurrentQuality]})`
                            : nativeVideoRes
                              ? `Auto (${nativeVideoRes})`
                              : 'Auto'
                          : QUALITY_SHORT_MAP[selectedQuality] || selectedQuality}
                      </span>
                    </button>

                    {openMenu === 'quality' && (
                      <div
                        role="menu"
                        aria-label="Quality settings"
                        style={{
                          position: 'absolute',
                          bottom: 'calc(100% + 8px)',
                          right: 0,
                          width: 196,
                          borderRadius: 12,
                          background: '#16191F',
                          border: '1px solid rgba(209, 176, 90, 0.45)',
                          boxShadow: '0 14px 36px rgba(0,0,0,0.6)',
                          padding: 8,
                          zIndex: 50,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                        }}
                      >
                        <div style={{ fontSize: 10.5, color: '#D0C5B2', padding: '2px 6px 4px' }}>
                          Playback Quality
                        </div>
                        {resolved.kind === 'youtube' ? (
                          (ytAvailableQualities.length > 0
                            ? [
                                { id: 'auto', label: 'Auto (Recommended)' },
                                ...ytAvailableQualities
                                  .filter((q) => q !== 'auto' && q !== 'default')
                                  .map((q) => ({
                                    id: q,
                                    label:
                                      YOUTUBE_QUALITY_LEVELS.find((l) => l.id === q)?.label ||
                                      QUALITY_SHORT_MAP[q] ||
                                      q,
                                  })),
                              ]
                            : YOUTUBE_QUALITY_LEVELS
                          ).map((opt) => {
                            const active = selectedQuality === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleSelectQuality(opt.id)}
                                style={{
                                  width: '100%',
                                  padding: '6px 8px',
                                  borderRadius: 7,
                                  border: 'none',
                                  background: active
                                    ? 'rgba(209, 176, 90, 0.18)'
                                    : 'transparent',
                                  color: active ? '#EECB72' : '#F5F2EA',
                                  fontSize: 12,
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  textAlign: 'left',
                                }}
                              >
                                <span>{opt.label}</span>
                                {active && <Check size={12} />}
                              </button>
                            );
                          })
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSelectQuality('auto')}
                              style={{
                                width: '100%',
                                padding: '6px 8px',
                                borderRadius: 7,
                                border: 'none',
                                background: 'rgba(209, 176, 90, 0.18)',
                                color: '#EECB72',
                                fontSize: 12,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                textAlign: 'left',
                              }}
                            >
                              <span>
                                {nativeVideoRes ? `Source (${nativeVideoRes})` : 'Auto (Source)'}
                              </span>
                              <Check size={12} />
                            </button>
                            <div style={{ fontSize: 10.5, color: '#D0C5B2', padding: '4px 6px 2px' }}>
                              Direct stream uses native source resolution.
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={handleMuteToggle}
                aria-label={isEffectivelyMuted ? 'Unmute media audio' : 'Mute media audio'}
                title={
                  mutedForAutoplay
                    ? 'Browser muted autoplay — click to unmute'
                    : isEffectivelyMuted
                      ? 'Unmute'
                      : 'Mute'
                }
                style={{
                  height: 32,
                  padding: mutedForAutoplay ? '0 10px' : '0 8px',
                  borderRadius: 9999,
                  border: mutedForAutoplay
                    ? '1px solid #D1B05A'
                    : '1px solid rgba(255,255,255,0.14)',
                  background: mutedForAutoplay
                    ? 'rgba(209, 176, 90, 0.2)'
                    : 'rgba(255,255,255,0.06)',
                  color: mutedForAutoplay ? '#EECB72' : '#F5F2EA',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isEffectivelyMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                {mutedForAutoplay && <span>Unmute</span>}
              </button>

              <input
                type="range"
                aria-label="Local media volume"
                min={0}
                max={1}
                step={0.05}
                value={isEffectivelyMuted ? 0 : volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setMuted(v === 0);
                  if (v > 0) setMutedForAutoplay(false);
                }}
                style={{
                  width: 72,
                  height: 4,
                  accentColor: '#D1B05A',
                  cursor: 'pointer',
                }}
              />

              {resolved.kind !== 'audio' && (
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9999,
                    border: '1px solid rgba(255,255,255,0.14)',
                    background: 'rgba(255,255,255,0.06)',
                    color: '#F5F2EA',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

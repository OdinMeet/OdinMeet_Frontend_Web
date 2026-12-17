import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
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

function getExpectedPositionMs(session: MediaSession, knownDurationMs?: number): number {
  let pos = Math.max(0, session.position_ms || 0);
  if (session.is_playing) {
    const updatedMs = Date.parse(session.updated_at);
    if (Number.isFinite(updatedMs)) {
      const elapsed = Math.max(0, Date.now() - updatedMs);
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
  forceKind?: 'video' | 'iframe'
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

  if (parsed) {
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname;

    // 1. YouTube (single OdinMeet controller bar with controls=0 & JS API sync)
    const ytId = extractYouTubeId(parsed);
    if (ytId) {
      return {
        kind: 'youtube',
        src: `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&controls=0&enablejsapi=1&modestbranding=1&rel=0&playsinline=1`,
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
          src: `https://player.vimeo.com/video/${match[1]}?autoplay=1`,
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
          src: `https://www.dailymotion.com/embed/video/${dmMatch[1]}?autoplay=1`,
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
          src: `https://www.loom.com/embed/${encodeURIComponent(id)}?autoplay=1`,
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
          src: `https://streamable.com/e/${encodeURIComponent(id)}?autoplay=1`,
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
          src: `https://player.twitch.tv/?video=${encodeURIComponent(parts[1])}&parent=${encodeURIComponent(parent)}&autoplay=true`,
          originalUrl: normalized,
        };
      }
      if (parts[0] && host === 'twitch.tv') {
        return {
          kind: 'iframe',
          src: `https://player.twitch.tv/?channel=${encodeURIComponent(parts[0])}&parent=${encodeURIComponent(parent)}&autoplay=true`,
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
          src: `https://fast.wistia.net/embed/iframe/${encodeURIComponent(id)}?autoPlay=true`,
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
  onShareTab,
  onControl,
  onClear,
}) => {
  const playerRootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const [forceMode, setForceMode] = useState<'video' | 'iframe' | undefined>(undefined);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [mutedForAutoplay, setMutedForAutoplay] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [knownDurationMs, setKnownDurationMs] = useState<number>(session.duration_ms || 0);
  const [displayPosMs, setDisplayPosMs] = useState<number>(() =>
    getExpectedPositionMs(session, session.duration_ms || 0)
  );
  const [draggingSeekMs, setDraggingSeekMs] = useState<number | null>(null);
  const ytDurationRef = useRef<number>(0);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  const mutedForAutoplayRef = useRef(mutedForAutoplay);
  const knownDurationRef = useRef(knownDurationMs);

  volumeRef.current = volume;
  mutedRef.current = muted;
  mutedForAutoplayRef.current = mutedForAutoplay;
  knownDurationRef.current = knownDurationMs;

  useEffect(() => {
    setForceMode(undefined);
    setMutedForAutoplay(false);
    setFallbackNotice(null);
    setDraggingSeekMs(null);
    setKnownDurationMs(session.duration_ms || 0);
    ytDurationRef.current = 0;
  }, [session.media_url, session.media_type, session.duration_ms]);

  const resolved = useMemo(
    () => classifyMediaSource(session.media_url, session.media_type, forceMode),
    [session.media_url, session.media_type, forceMode]
  );

  // Apply local volume & mute settings to active HTML5 media or YouTube iframe
  useEffect(() => {
    const el = resolved.kind === 'video' ? videoRef.current : resolved.kind === 'audio' ? audioRef.current : null;
    if (el) {
      el.volume = volume;
      el.muted = muted || mutedForAutoplay;
    }
    if (resolved.kind === 'youtube' && iframeRef.current?.contentWindow) {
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
    return Math.round(getExpectedPositionMs(session, knownDurationMs));
  }, [resolved.kind, session, knownDurationMs]);

  // Sync HTMLVideoElement / HTMLAudioElement playback with server session state
  const applyHtmlMediaSync = useCallback(
    (forceSeek = false) => {
      if (resolved.kind !== 'video' && resolved.kind !== 'audio') return;
      const el = resolved.kind === 'video' ? videoRef.current : audioRef.current;
      if (!el) return;

      const targetMs = getExpectedPositionMs(session, knownDurationRef.current);
      const targetSec = targetMs / 1000;
      const thresholdSec = forceSeek || !session.is_playing ? 0.35 : 1.4;

      if (
        Number.isFinite(el.currentTime) &&
        Math.abs(el.currentTime - targetSec) > thresholdSec
      ) {
        try {
          el.currentTime = targetSec;
        } catch {
          // ignore before metadata loaded
        }
      }

      el.playbackRate = session.playback_rate || 1;
      el.volume = volumeRef.current;
      el.muted = mutedRef.current || mutedForAutoplayRef.current;

      if (session.is_playing) {
        void el.play().catch(() => {
          // Browser autoplay policy blocked unmuted autoplay: mute locally and play so sync stays intact
          el.muted = true;
          setMutedForAutoplay(true);
          void el.play().catch(() => {});
        });
      } else {
        el.pause();
      }
    },
    [resolved.kind, session]
  );

  useEffect(() => {
    applyHtmlMediaSync(true);
  }, [
    applyHtmlMediaSync,
    session.revision,
    session.is_playing,
    session.position_ms,
    session.playback_rate,
    resolved.src,
  ]);

  // Sync YouTube IFrame API via postMessage
  const syncYouTubePlayer = useCallback(() => {
    if (resolved.kind !== 'youtube' || !iframeRef.current?.contentWindow) return;
    const win = iframeRef.current.contentWindow;
    const sendCmd = (func: string, args: unknown[] = []) => {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    };
    const targetSec = Math.floor(
      getExpectedPositionMs(session, knownDurationRef.current) / 1000
    );
    sendCmd('setPlaybackRate', [session.playback_rate || 1]);
    sendCmd('seekTo', [targetSec, true]);
    sendCmd(session.is_playing ? 'playVideo' : 'pauseVideo');
    sendCmd(mutedRef.current || mutedForAutoplayRef.current ? 'mute' : 'unMute');
    sendCmd('setVolume', [Math.round(volumeRef.current * 100)]);
  }, [resolved.kind, session]);

  useEffect(() => {
    syncYouTubePlayer();
  }, [
    syncYouTubePlayer,
    session.revision,
    session.is_playing,
    session.position_ms,
    session.playback_rate,
  ]);

  // Listen to YouTube IFrame API duration / time updates
  useEffect(() => {
    if (resolved.kind !== 'youtube') return;
    const onMessage = (e: MessageEvent) => {
      if (typeof e.data !== 'string') return;
      try {
        const msg = JSON.parse(e.data) as {
          event?: string;
          info?: { duration?: number; currentTime?: number };
        };
        if (msg.event === 'infoDelivery' && msg.info) {
          if (typeof msg.info.duration === 'number' && msg.info.duration > 0) {
            const durMs = Math.round(msg.info.duration * 1000);
            ytDurationRef.current = durMs;
            setKnownDurationMs((prev) => (prev > 0 ? prev : durMs));
          }
          if (typeof msg.info.currentTime === 'number' && draggingSeekMs === null) {
            setDisplayPosMs(Math.round(msg.info.currentTime * 1000));
          }
        }
      } catch {
        // ignore unrelated postMessages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [resolved.kind, draggingSeekMs]);

  // Smooth live timeline readout tick
  useEffect(() => {
    if (draggingSeekMs !== null) return;
    const tick = () => {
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
      } else {
        setDisplayPosMs(Math.round(getExpectedPositionMs(session, knownDurationMs)));
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [resolved.kind, session, knownDurationMs, draggingSeekMs]);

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
            onLoadedMetadata={() => applyHtmlMediaSync(true)}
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
                syncYouTubePlayer();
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
            }}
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

            {/* Right: Local Volume / Mute & Single Fullscreen Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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

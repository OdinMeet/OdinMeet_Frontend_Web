import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Film,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Volume2,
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

export function normalizeMediaUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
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

    // 1. YouTube
    const ytId = extractYouTubeId(parsed);
    if (ytId) {
      return {
        kind: 'youtube',
        src: `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&enablejsapi=1&rel=0&playsinline=1`,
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
      /\.(mp3|wav|ogg|aac|flac|m4a|opus)$/.test(lowerPath)
    ) {
      return { kind: 'audio', src: normalized, originalUrl: normalized };
    }

    if (/\.(mp4|webm|ogv|mov|m4v|m3u8|mkv)$/.test(lowerPath)) {
      return { kind: 'video', src: normalized, originalUrl: normalized };
    }
  }

  if (forceKind === 'iframe' || mediaType === 'stream') {
    return { kind: 'iframe', src: normalized, originalUrl: normalized };
  }

  // Generic video link: start with native <video>, auto-fallback to <iframe> if decode fails
  return { kind: 'video', src: normalized, originalUrl: normalized };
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [forceMode, setForceMode] = useState<'video' | 'iframe' | undefined>(undefined);
  const [mutedForAutoplay, setMutedForAutoplay] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  useEffect(() => {
    setForceMode(undefined);
    setMutedForAutoplay(false);
    setFallbackNotice(null);
  }, [session.media_url, session.media_type]);

  const resolved = useMemo(
    () => classifyMediaSource(session.media_url, session.media_type, forceMode),
    [session.media_url, session.media_type, forceMode]
  );

  // Sync HTMLVideoElement / HTMLAudioElement playback with server session state
  useEffect(() => {
    if (resolved.kind !== 'video' && resolved.kind !== 'audio') return;
    const el = resolved.kind === 'video' ? videoRef.current : audioRef.current;
    if (!el) return;

    const targetSec = (session.position_ms || 0) / 1000;
    if (Number.isFinite(el.currentTime) && Math.abs(el.currentTime - targetSec) > 1.8) {
      try {
        el.currentTime = targetSec;
      } catch {
        // ignore before metadata loaded
      }
    }
    el.playbackRate = session.playback_rate || 1;

    if (session.is_playing) {
      void el.play().catch(() => {
        // Browsers block unmuted autoplay before user interaction — mute and retry so video still plays
        el.muted = true;
        setMutedForAutoplay(true);
        void el.play().catch(() => {});
      });
    } else {
      el.pause();
    }
  }, [session, resolved.kind, resolved.src]);

  // Sync YouTube IFrame API via postMessage
  useEffect(() => {
    if (resolved.kind !== 'youtube' || !iframeRef.current?.contentWindow) return;
    const win = iframeRef.current.contentWindow;
    const sendCmd = (func: string, args: unknown[] = []) => {
      win.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    };
    sendCmd('setPlaybackRate', [session.playback_rate || 1]);
    if (typeof session.position_ms === 'number' && session.position_ms > 0) {
      sendCmd('seekTo', [Math.floor(session.position_ms / 1000), true]);
    }
    sendCmd(session.is_playing ? 'playVideo' : 'pauseVideo');
  }, [
    resolved.kind,
    session.is_playing,
    session.position_ms,
    session.playback_rate,
    session.revision,
  ]);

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
            onClick={() => onControl(session.is_playing ? 'pause' : 'play')}
            style={{
              border: 'none',
              borderRadius: 9999,
              padding: '3px 8px',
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

  return (
    <div
      style={{
        flex: 1,
        minHeight: 360,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 12,
        borderRadius: 16,
        background: '#16181B',
        border: '1px solid rgba(209, 176, 90, 0.35)',
        color: '#ffffff',
        overflow: 'hidden',
      }}
    >
      {/* Controls & Info Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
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
            {session.title || session.media_url} ({session.playback_rate}x)
          </span>
          {fallbackNotice && (
            <span style={{ fontSize: 11, color: '#D0C5B2' }}>{fallbackNotice}</span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {mutedForAutoplay && resolved.kind === 'video' && (
            <button
              type="button"
              className="pill-btn pill-btn-primary"
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              onClick={() => {
                if (videoRef.current) {
                  videoRef.current.muted = false;
                  void videoRef.current.play().catch(() => {});
                }
                setMutedForAutoplay(false);
              }}
            >
              <Volume2 size={12} /> Unmute
            </button>
          )}

          {canControl && (
            <>
              <button
                type="button"
                onClick={() =>
                  onControl('seek', Math.max(0, (session.position_ms || 0) - 10000))
                }
                className="pill-btn"
                style={{ padding: '4px 8px', fontSize: 11.5 }}
                aria-label="Seek backward 10 seconds"
              >
                <SkipBack size={12} /> -10s
              </button>
              <button
                type="button"
                onClick={() => onControl(session.is_playing ? 'pause' : 'play')}
                className="pill-btn pill-btn-primary"
                style={{ padding: '4px 11px', fontSize: 12 }}
              >
                {session.is_playing ? <Pause size={12} /> : <Play size={12} />}
                {session.is_playing ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => onControl('seek', (session.position_ms || 0) + 10000)}
                className="pill-btn"
                style={{ padding: '4px 8px', fontSize: 11.5 }}
                aria-label="Seek forward 10 seconds"
              >
                +10s <SkipForward size={12} />
              </button>
              <button
                type="button"
                onClick={() =>
                  onControl('set_rate', undefined, session.playback_rate >= 1.5 ? 1 : 1.5)
                }
                className="pill-btn"
                style={{ padding: '4px 8px', fontSize: 11.5 }}
              >
                {session.playback_rate >= 1.5 ? '1x' : '1.5x'}
              </button>
            </>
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
              style={{ padding: '4px 8px', fontSize: 11.5 }}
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
            style={{ padding: '4px 8px', fontSize: 11.5, textDecoration: 'none' }}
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
                padding: '4px 8px',
                fontSize: 11.5,
                background: 'rgba(186, 26, 26, 0.25)',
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
      {resolved.kind === 'iframe' && !resolved.src.includes('/embed') && !resolved.src.includes('player.') && !resolved.src.includes('drive.google.com') && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(209, 176, 90, 0.14)',
            border: '1px solid rgba(209, 176, 90, 0.35)',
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

      {/* Large Media Stage */}
      <div
        style={{
          flex: 1,
          minHeight: 300,
          borderRadius: 12,
          overflow: 'hidden',
          background: '#000000',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
        }}
      >
        {resolved.kind === 'video' && (
          <video
            key={resolved.src}
            ref={videoRef}
            src={resolved.src}
            controls
            playsInline
            onError={handleNativeMediaError}
            style={{
              width: '100%',
              height: '100%',
              maxHeight: '100%',
              objectFit: 'contain',
              display: 'block',
            }}
          />
        )}

        {resolved.kind === 'audio' && (
          <div
            style={{
              padding: 24,
              width: '100%',
              maxWidth: 520,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <Volume2 size={36} style={{ color: '#D1B05A' }} />
            <audio
              key={resolved.src}
              ref={audioRef}
              src={resolved.src}
              controls
              style={{ width: '100%' }}
            />
          </div>
        )}

        {(resolved.kind === 'youtube' || resolved.kind === 'iframe') && (
          <iframe
            key={resolved.src}
            ref={iframeRef}
            src={resolved.src}
            title={session.title || 'Shared Meeting Media'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            style={{
              width: '100%',
              height: '100%',
              minHeight: 320,
              border: 'none',
              display: 'block',
            }}
          />
        )}
      </div>
    </div>
  );
};

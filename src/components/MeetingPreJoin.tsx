import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Link2,
  Lock,
  Mic,
  MicOff,
  Video,
  VideoOff,
} from 'lucide-react';
import type { Meeting, UserProfile } from '../types/api';
import { Avatar } from './Avatar';

interface MeetingPreJoinProps {
  meeting: Meeting;
  displayName: string;
  avatarUrl?: string | null;
  currentUser?: UserProfile | null;
  initialMode?: 'audio' | 'video' | 'screen';
  showPasswordField?: boolean;
  joining?: boolean;
  error?: string | null;
  onCancel: () => void;
  onJoin: (opts: {
    micEnabled: boolean;
    camEnabled: boolean;
    password?: string;
  }) => void;
}

export const MeetingPreJoin: React.FC<MeetingPreJoinProps> = ({
  meeting,
  displayName,
  avatarUrl,
  initialMode = 'video',
  showPasswordField = true,
  joining = false,
  error = null,
  onCancel,
  onJoin,
}) => {
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(initialMode !== 'audio');
  const [passwordDraft, setPasswordDraft] = useState('');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [hasLiveVideo, setHasLiveVideo] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const shareJoinLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/join/${meeting.join_code}`
      : `/join/${meeting.join_code}`;

  const handleCopyInvite = async (kind: 'code' | 'link') => {
    const text = kind === 'code' ? meeting.join_code : shareJoinLink;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamStream = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setHasLiveVideo(false);
  }, []);

  const stopMicStream = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setVideoDevices(list.filter((d) => d.kind === 'videoinput'));
      setAudioDevices(list.filter((d) => d.kind === 'audioinput'));
    } catch {
      // ignore enumeration errors
    }
  }, []);

  // Manage camera preview stream
  useEffect(() => {
    let cancelled = false;
    if (!camEnabled) {
      stopCamStream();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice('Camera preview is unavailable in this browser.');
      setCamEnabled(false);
      return;
    }

    const startCam = async () => {
      stopCamStream();
      try {
        const attempts: MediaStreamConstraints[] = selectedVideoId
          ? [
              {
                video: {
                  deviceId: { exact: selectedVideoId },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
                audio: false,
              },
              { video: { deviceId: { ideal: selectedVideoId } }, audio: false },
              { video: true, audio: false },
            ]
          : [
              {
                video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
                audio: false,
              },
              { video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
              { video: true, audio: false },
            ];

        let stream: MediaStream | null = null;
        let lastErr: unknown = null;
        for (const constraints of attempts) {
          try {
            stream = await navigator.mediaDevices.getUserMedia(constraints);
            break;
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message.toLowerCase() : '';
            const name = err instanceof Error ? err.name : '';
            const isConstraintErr =
              name === 'OverconstrainedError' ||
              name === 'TypeError' ||
              msg.includes('constraint');
            if (!isConstraintErr) break;
          }
        }
        if (!stream) throw lastErr || new Error('Unable to access camera.');
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        camStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setHasLiveVideo(true);
        setMediaNotice(null);
        void refreshDevices();
      } catch (err) {
        if (!cancelled) {
          setCamEnabled(false);
          setHasLiveVideo(false);
          setMediaNotice(
            err instanceof Error
              ? `Camera unavailable: ${err.message}`
              : 'Unable to access camera.'
          );
        }
      }
    };

    void startCam();
    return () => {
      cancelled = true;
      stopCamStream();
    };
  }, [camEnabled, selectedVideoId, stopCamStream, refreshDevices]);

  // Manage microphone preview & live audio meter
  useEffect(() => {
    let cancelled = false;
    if (!micEnabled) {
      stopMicStream();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicEnabled(false);
      return;
    }

    const startMic = async () => {
      stopMicStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: selectedAudioId ? { deviceId: { exact: selectedAudioId } } : true,
          video: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = stream;
        void refreshDevices();

        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (cancelled) return;
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) sum += data[i];
            const avg = sum / Math.max(1, data.length);
            setAudioLevel(Math.min(100, Math.round((avg / 90) * 100)));
            rafRef.current = window.requestAnimationFrame(tick);
          };
          rafRef.current = window.requestAnimationFrame(tick);
        }
      } catch (err) {
        if (!cancelled) {
          setMicEnabled(false);
          setMediaNotice(
            err instanceof Error
              ? `Microphone unavailable: ${err.message}`
              : 'Unable to access microphone.'
          );
        }
      }
    };

    void startMic();
    return () => {
      cancelled = true;
      stopMicStream();
    };
  }, [micEnabled, selectedAudioId, stopMicStream, refreshDevices]);

  // Cleanup all hardware streams on unmount
  useEffect(() => {
    return () => {
      stopCamStream();
      stopMicStream();
    };
  }, [stopCamStream, stopMicStream]);

  const handleConfirmJoin = (e: React.FormEvent) => {
    e.preventDefault();
    stopCamStream();
    stopMicStream();
    onJoin({
      micEnabled,
      camEnabled,
      password: passwordDraft.trim() || undefined,
    });
  };

  return (
    <div
      className="km-prejoin-shell"
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--km-surface, #F9F9FC)',
        color: 'var(--km-on-surface, #1A1C1E)',
        display: 'flex',
        flexDirection: 'column',
        padding: '18px 20px',
        boxSizing: 'border-box',
        fontFamily: 'Work Sans, sans-serif',
      }}
    >
      {/* Top Bar */}
      <div
        style={{
          width: '100%',
          maxWidth: 980,
          margin: '0 auto 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <button
          type="button"
          className="km-pill-secondary"
          onClick={() => {
            stopCamStream();
            stopMicStream();
            onCancel();
          }}
          style={{ padding: '7px 14px', fontSize: 12.5 }}
        >
          <ArrowLeft size={14} />
          <span>Back</span>
        </button>

        <div className="km-brand-pill">
          <img src="/odinmeet-logo.png" alt="OdinMeet logo" />
        </div>
      </div>

      {/* Centered Green Room Card */}
      <div
        className="km-prejoin-card"
        style={{
          width: '100%',
          maxWidth: 980,
          margin: 'auto',
          borderRadius: 22,
          border: '1px solid var(--km-outline-variant, #D0C5B2)',
          backgroundColor: 'var(--km-surface-container-lowest, #FFFFFF)',
          boxShadow: 'var(--km-popover-shadow, 0 18px 44px -12px rgba(24,29,23,0.16))',
          padding: 24,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 24,
          alignItems: 'center',
        }}
      >
        {/* Left: Camera Selfie Preview Stage */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '16 / 10',
              minHeight: 260,
              borderRadius: 16,
              overflow: 'hidden',
              background: '#0C0E10',
              border: '1px solid var(--km-outline-variant, #4D4638)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scaleX(-1)',
                display: hasLiveVideo && camEnabled ? 'block' : 'none',
              }}
            />

            {(!hasLiveVideo || !camEnabled) && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                  color: '#F5F2EA',
                }}
              >
                <Avatar name={displayName} avatarUrl={avatarUrl} size={92} />
                <span style={{ fontSize: 13, color: '#D0C5B2' }}>
                  {camEnabled ? 'Starting camera preview…' : 'Camera is off'}
                </span>
              </div>
            )}

            {/* Top-left preview badge + voice level bar */}
            <div
              style={{
                position: 'absolute',
                left: 12,
                top: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '4px 10px',
                borderRadius: 9999,
                background: 'rgba(12, 14, 16, 0.72)',
                backdropFilter: 'blur(8px)',
                color: '#F5F2EA',
                fontSize: 11.5,
                fontWeight: 500,
              }}
            >
              <span>{displayName}</span>
              {micEnabled ? (
                <span
                  style={{
                    width: 28,
                    height: 6,
                    borderRadius: 9999,
                    background: 'rgba(255,255,255,0.2)',
                    overflow: 'hidden',
                    display: 'inline-block',
                  }}
                  title="Microphone input level"
                >
                  <span
                    style={{
                      display: 'block',
                      height: '100%',
                      width: `${Math.max(12, audioLevel)}%`,
                      background: '#D1B05A',
                      transition: 'width 80ms linear',
                    }}
                  />
                </span>
              ) : (
                <span style={{ color: '#FFB4AB', fontSize: 11 }}>Muted</span>
              )}
            </div>

            {/* Bottom Center Mic & Cam Toggle Buttons */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 14,
                transform: 'translateX(-50%)',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '7px 14px',
                borderRadius: 9999,
                background: 'rgba(255, 255, 255, 0.94)',
                boxShadow: '0 10px 26px rgba(0, 0, 0, 0.35)',
              }}
            >
              <button
                type="button"
                onClick={() => setMicEnabled((m) => !m)}
                aria-label={micEnabled ? 'Turn microphone off' : 'Turn microphone on'}
                title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 9999,
                  border: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  background: micEnabled ? '#F3F3F6' : '#BA1A1A',
                  color: micEnabled ? '#1A1C1E' : '#FFFFFF',
                }}
              >
                {micEnabled ? <Mic size={18} /> : <MicOff size={18} />}
              </button>

              <button
                type="button"
                onClick={() => setCamEnabled((c) => !c)}
                aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
                title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 9999,
                  border: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  background: camEnabled ? '#F3F3F6' : '#BA1A1A',
                  color: camEnabled ? '#1A1C1E' : '#FFFFFF',
                }}
              >
                {camEnabled ? <Video size={18} /> : <VideoOff size={18} />}
              </button>
            </div>
          </div>

          {mediaNotice && (
            <div
              style={{
                fontSize: 12,
                padding: '7px 11px',
                borderRadius: 10,
                background: 'rgba(209, 176, 90, 0.16)',
                border: '1px solid rgba(209, 176, 90, 0.45)',
                color: 'var(--km-on-surface)',
              }}
            >
              {mediaNotice}
            </div>
          )}
        </div>

        {/* Right: Meeting Summary, Device Pickers & Join CTA */}
        <form
          onSubmit={handleConfirmJoin}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <span className="km-badge-yellow">
                Ready to join • {meeting.join_code}
              </span>
              <button
                type="button"
                className="km-pill-secondary"
                onClick={() => void handleCopyInvite('code')}
                title="Copy meeting code"
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                {copiedType === 'code' ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedType === 'code' ? 'Copied' : 'Copy Code'}</span>
              </button>
              <button
                type="button"
                className="km-pill-secondary"
                onClick={() => void handleCopyInvite('link')}
                title="Copy join link"
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                {copiedType === 'link' ? <Check size={12} /> : <Link2 size={12} />}
                <span>{copiedType === 'link' ? 'Link Copied' : 'Share Link'}</span>
              </button>
            </div>
            <h1
              style={{
                margin: '0 0 6px',
                fontFamily: 'Outfit, sans-serif',
                fontSize: 22,
                fontWeight: 600,
                color: 'var(--km-on-surface)',
              }}
            >
              {meeting.title}
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: 13,
                color: 'var(--km-on-surface-variant)',
                lineHeight: 1.45,
              }}
            >
              Check your camera and microphone before entering the room.
              {meeting.waiting_room_enabled
                ? ' Waiting room is active — the host will admit you.'
                : ''}
            </p>
          </div>

          {/* Device Pickers */}
          {videoDevices.length > 0 && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Camera
              <select
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                className="km-input"
                style={{ borderRadius: 10, padding: '8px 10px', fontSize: 13 }}
              >
                <option value="">Default Camera</option>
                {videoDevices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}

          {audioDevices.length > 0 && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Microphone
              <select
                value={selectedAudioId}
                onChange={(e) => setSelectedAudioId(e.target.value)}
                className="km-input"
                style={{ borderRadius: 10, padding: '8px 10px', fontSize: 13 }}
              >
                <option value="">Default Microphone</option>
                {audioDevices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Microphone ${idx + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Optional Password Prompt (if meeting is password-protected) */}
          {showPasswordField && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Lock size={12} /> Meeting Password (if required)
              </span>
              <input
                type="password"
                value={passwordDraft}
                onChange={(e) => setPasswordDraft(e.target.value)}
                placeholder="Leave blank if none"
                className="km-input"
                style={{ borderRadius: 10, padding: '8px 10px', fontSize: 13 }}
              />
            </label>
          )}

          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 4, flexWrap: 'wrap' }}>
            <button
              type="submit"
              disabled={joining}
              className="km-pill-primary"
              style={{
                flex: 1,
                minWidth: 160,
                padding: '11px 18px',
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              {joining ? 'Joining Room…' : 'Join Meeting Now'}
            </button>
            <button
              type="button"
              disabled={joining}
              className="km-pill-secondary"
              style={{ padding: '11px 16px', fontSize: 13.5 }}
              onClick={() => {
                stopCamStream();
                stopMicStream();
                onCancel();
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

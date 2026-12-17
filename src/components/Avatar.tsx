import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mail } from 'lucide-react';
import { resolveAvatarUrl } from '../lib/api';
import { getPresenceMeta } from '../lib/presence';

const AVATAR_PALETTE: ReadonlyArray<{ bg: string; text: string }> = [
  { bg: '#2D6A4F', text: '#FFFFFF' }, // Forest Emerald
  { bg: '#1D4ED8', text: '#FFFFFF' }, // Cobalt Blue
  { bg: '#7C3AED', text: '#FFFFFF' }, // Royal Violet
  { bg: '#B45309', text: '#FFFFFF' }, // Warm Amber
  { bg: '#BE185D', text: '#FFFFFF' }, // Crimson Rose
  { bg: '#0F766E', text: '#FFFFFF' }, // Deep Teal
  { bg: '#4338CA', text: '#FFFFFF' }, // Studio Indigo
  { bg: '#9A3412', text: '#FFFFFF' }, // Terracotta
  { bg: '#0369A1', text: '#FFFFFF' }, // Ocean Blue
  { bg: '#6D28D9', text: '#FFFFFF' }, // Deep Plum
];

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getAvatarColor(seed: string): { bg: string; text: string } {
  const normalized = seed.trim().toLowerCase() || 'user';
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % AVATAR_PALETTE.length;
  return AVATAR_PALETTE[idx];
}

interface ProfileHoverPopupProps {
  anchorRect: DOMRect;
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  status?: string | null;
}

const ProfileHoverPopup: React.FC<ProfileHoverPopupProps> = ({
  anchorRect,
  name,
  email,
  avatarUrl,
  status,
}) => {
  if (typeof document === 'undefined') return null;

  const meta = getPresenceMeta(status);
  const resolvedSrc = resolveAvatarUrl(avatarUrl);
  const palette = getAvatarColor(name);

  const cardWidth = 248;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;

  let left = anchorRect.left + anchorRect.width / 2 - cardWidth / 2;
  left = Math.max(10, Math.min(vw - cardWidth - 10, left));

  const placeAbove = anchorRect.bottom + 132 > vh && anchorRect.top > 132;
  const top = placeAbove ? anchorRect.top - 10 : anchorRect.bottom + 10;

  return createPortal(
    <div
      role="tooltip"
      aria-label={`${name} profile card`}
      className="km-teams-hover-card"
      style={{
        position: 'fixed',
        left,
        top,
        transform: placeAbove ? 'translateY(-100%)' : 'none',
        width: cardWidth,
        zIndex: 120,
        pointerEvents: 'none',
      }}
    >
      <div className="km-teams-hover-top">
        <div
          className="km-teams-hover-avatar"
          style={
            resolvedSrc
              ? undefined
              : { backgroundColor: palette.bg, color: palette.text }
          }
        >
          {resolvedSrc ? (
            <img src={resolvedSrc} alt={name} />
          ) : (
            <span>{getInitials(name)}</span>
          )}
          <span className="km-teams-hover-emoji" aria-hidden="true">
            {meta.emoji}
          </span>
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="km-teams-hover-name">{name}</div>
          <div className="km-teams-hover-status">
            <span aria-hidden="true">{meta.emoji}</span>
            <span>{meta.label}</span>
          </div>
        </div>
      </div>

      {email && (
        <div className="km-teams-hover-mail">
          <Mail size={12} style={{ flexShrink: 0, color: 'var(--odin-yellow)' }} />
          <span>{email}</span>
        </div>
      )}
    </div>,
    document.body
  );
};

interface ProfileHoverTriggerProps {
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  status?: string | null;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const ProfileHoverTrigger: React.FC<ProfileHoverTriggerProps> = ({
  name,
  email,
  avatarUrl,
  status,
  disabled = false,
  children,
  className = '',
  style,
}) => {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (disabled) setRect(null);
  }, [disabled]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const openCard = () => {
    if (disabled) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (triggerRef.current) {
        setRect(triggerRef.current.getBoundingClientRect());
      }
    }, 90);
  };

  const closeCard = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setRect(null);
  };

  return (
    <span
      ref={triggerRef}
      className={className}
      style={{ display: 'inline-flex', position: 'relative', ...style }}
      onMouseEnter={openCard}
      onMouseLeave={closeCard}
      onFocus={openCard}
      onBlur={closeCard}
    >
      {children}
      {rect && !disabled && (
        <ProfileHoverPopup
          anchorRect={rect}
          name={name}
          email={email}
          avatarUrl={avatarUrl}
          status={status}
        />
      )}
    </span>
  );
};

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  online?: boolean;
  status?: string | null;
  email?: string | null;
  showStatusBadge?: boolean;
  disableHoverCard?: boolean;
  activeRing?: boolean;
  className?: string;
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  avatarUrl,
  size = 44,
  online = false,
  status,
  email,
  showStatusBadge,
  disableHoverCard = false,
  activeRing = false,
  className = '',
}) => {
  const resolvedSrc = resolveAvatarUrl(avatarUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  const showImage = Boolean(resolvedSrc && !imgFailed);
  const palette = getAvatarColor(name);
  const fontSize = Math.max(10, Math.round(size * 0.36));

  const effectiveStatus = status ?? (online ? 'free' : undefined);
  const hasBadge = showStatusBadge ?? Boolean(status !== undefined || online);
  const meta = getPresenceMeta(effectiveStatus);
  const badgeSize = Math.max(13, Math.round(size * 0.4));
  const shouldHover = !disableHoverCard && Boolean(email || status !== undefined || online);

  const circle = (
    <span
      className={`avatar-circle ${className}`}
      style={{
        width: size,
        height: size,
        fontSize,
        backgroundColor: showImage ? undefined : palette.bg,
        color: showImage ? undefined : palette.text,
        borderColor: activeRing ? '#D1B05A' : showImage ? undefined : 'rgba(255, 255, 255, 0.22)',
        boxShadow: activeRing
          ? '0 0 0 2.5px #D1B05A, 0 4px 12px rgba(209, 176, 90, 0.32)'
          : '0 2px 8px rgba(17, 24, 20, 0.12)',
      }}
    >
      {showImage && resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={name}
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
      {hasBadge && (
        <span
          className="km-avatar-emoji-badge"
          style={{
            width: badgeSize,
            height: badgeSize,
            fontSize: Math.max(9, Math.round(badgeSize * 0.72)),
          }}
          aria-label={meta.label}
        >
          {meta.emoji}
        </span>
      )}
    </span>
  );

  if (!shouldHover) return circle;

  return (
    <ProfileHoverTrigger
      name={name}
      email={email}
      avatarUrl={showImage ? resolvedSrc : null}
      status={effectiveStatus}
    >
      {circle}
    </ProfileHoverTrigger>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import type { PresenceStatus, UserProfile } from '../types/api';
import { resolveAvatarUrl } from '../lib/api';
import { PRESENCE_OPTIONS, getPresenceMeta, normalizePresenceKey } from '../lib/presence';
import { ProfileHoverTrigger, getAvatarColor, getInitials } from './Avatar';

export const RADIAL_NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'chat', label: 'Chat', icon: 'chat_bubble' },
  { id: 'meetings', label: 'Meetings', icon: 'videocam' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar_month' },
  { id: 'notes', label: 'Notes', icon: 'edit_note' },
] as const;

export type RadialNavId = (typeof RADIAL_NAV_ITEMS)[number]['id'];

interface StudioHeaderProps {
  currentUser: UserProfile;
  myPresence: PresenceStatus;
  soundEnabled: boolean;
  dialAngle?: number;
  alertsEnabled?: boolean;
  onToggleAlerts?: () => void;
  onPresenceChange: (status: PresenceStatus) => void;
  onToggleSound: () => void;
  onLogout: () => void;
  onNewMeeting: () => void;
  onNewGroup: () => void;
  onJoinByCode: (code: string) => void;
  onOpenSettings: () => void;
  onGoHome?: () => void;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  currentUser,
  myPresence,
  soundEnabled,
  dialAngle,
  alertsEnabled = true,
  onToggleAlerts,
  onPresenceChange,
  onToggleSound,
  onLogout,
  onNewMeeting,
  onNewGroup,
  onJoinByCode,
  onOpenSettings,
  onGoHome,
}) => {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('odinmeet_theme') === 'dark';
  });
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [joinPopoverOpen, setJoinPopoverOpen] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');
  const headerRightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem('odinmeet_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('odinmeet_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRightRef.current && !headerRightRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
        setJoinPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
        setJoinPopoverOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleJoinCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeDraft.trim().toUpperCase();
    if (!cleaned) return;
    setCodeDraft('');
    setJoinPopoverOpen(false);
    onJoinByCode(cleaned);
  };

  const myStatusMeta = getPresenceMeta(myPresence);
  const activePresenceKey = normalizePresenceKey(myPresence);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const resolvedMyAvatar = resolveAvatarUrl(currentUser.avatar_url);
  useEffect(() => {
    setAvatarFailed(false);
  }, [resolvedMyAvatar]);
  const myAvatarPalette = getAvatarColor(currentUser.display_name);

  return (
    <header className="km-header">
      <div className="km-header-group">
        {onGoHome ? (
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Go to OdinMeet Home"
            className="km-brand-pill"
            style={{ cursor: 'pointer' }}
          >
            <img src="/odinmeet-logo.png" alt="OdinMeet logo" />
          </button>
        ) : (
          <div className="km-brand-pill">
            <img src="/odinmeet-logo.png" alt="OdinMeet logo" />
          </div>
        )}
      </div>

      <div ref={headerRightRef} className="km-header-group">
        <button
          type="button"
          className="km-pill-primary"
          title="Start New Meeting"
          aria-label="New Meeting"
          onClick={onNewMeeting}
        >
          <span className="material-symbols-outlined" style={{ fontSize: '16px' }} aria-hidden="true">
            videocam
          </span>
          <span className="km-label-desktop">New Meeting</span>
          <span className="km-label-tablet">New</span>
        </button>

        <button
          type="button"
          className="km-pill-secondary"
          title="Join meeting using code"
          aria-label="Join meeting using code"
          onClick={(e) => {
            e.stopPropagation();
            setProfileMenuOpen(false);
            setJoinPopoverOpen((v) => !v);
          }}
        >
          <span className="material-symbols-outlined km-pill-icon" aria-hidden="true">
            pin
          </span>
          <span className="km-label-desktop">Join meeting using code</span>
          <span className="km-label-tablet">Join Code</span>
        </button>

        <button
          type="button"
          className="km-pill-secondary"
          title="Create New Group"
          aria-label="New Group"
          onClick={onNewGroup}
        >
          <span className="material-symbols-outlined km-pill-icon" aria-hidden="true">
            group_add
          </span>
          <span className="km-label-desktop">New Group</span>
          <span className="km-label-tablet">Group</span>
        </button>

        <button
          type="button"
          className="km-pill-secondary"
          title="Settings"
          aria-label="Open settings"
          onClick={onOpenSettings}
        >
          <span className="material-symbols-outlined km-pill-icon" aria-hidden="true">
            settings
          </span>
          <span className="km-label-desktop">Settings</span>
          <span className="km-label-tablet">Settings</span>
        </button>

        <button
          type="button"
          aria-label="Toggle dark or light theme"
          aria-pressed={darkMode}
          className="km-theme-btn"
          onClick={() => setDarkMode((d) => !d)}
        >
          <span className="material-symbols-outlined" style={{ fontSize: '16px' }} aria-hidden="true">
            {darkMode ? 'light_mode' : 'dark_mode'}
          </span>
        </button>

        <ProfileHoverTrigger
          name={currentUser.display_name}
          email={currentUser.email}
          avatarUrl={resolvedMyAvatar && !avatarFailed ? resolvedMyAvatar : null}
          status={myPresence}
          disabled={profileMenuOpen}
        >
          <button
            type="button"
            aria-label="Open profile status and settings menu"
            aria-expanded={profileMenuOpen}
            aria-haspopup="true"
            className="km-profile-btn"
            onClick={(e) => {
              e.stopPropagation();
              setJoinPopoverOpen(false);
              setProfileMenuOpen((v) => !v);
            }}
          >
            <div
              className="km-profile-avatar-wrap"
              style={
                resolvedMyAvatar && !avatarFailed
                  ? undefined
                  : { backgroundColor: myAvatarPalette.bg, color: myAvatarPalette.text }
              }
            >
              {resolvedMyAvatar && !avatarFailed ? (
                <img
                  src={resolvedMyAvatar}
                  alt={currentUser.display_name}
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <span>{getInitials(currentUser.display_name)}</span>
              )}
            </div>
            <span
              className="km-profile-emoji-badge"
              aria-hidden="true"
            >
              {myStatusMeta.emoji}
            </span>
          </button>
        </ProfileHoverTrigger>

        {profileMenuOpen && (
          <div role="menu" aria-label="Status and studio settings" className="km-profile-menu">
            <div
              style={{
                padding: '6px 8px',
                borderBottom: '1px solid var(--km-outline-variant)',
                marginBottom: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--km-on-surface)' }}>
                {currentUser.display_name}
              </span>
              <span style={{ fontSize: 11, color: 'var(--km-on-surface-variant)' }}>
                {myStatusMeta.emoji} {myStatusMeta.label}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 }}>
              {PRESENCE_OPTIONS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onPresenceChange(item.key);
                    setProfileMenuOpen(false);
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: 'none',
                    background:
                      activePresenceKey === item.key ? 'var(--km-surface-container)' : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    color: 'var(--km-on-surface)',
                    fontSize: 13,
                  }}
                >
                  <span style={{ fontSize: 15, lineHeight: 1 }} aria-hidden="true">
                    {item.emoji}
                  </span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div
              style={{
                borderTop: '1px solid var(--km-outline-variant)',
                paddingTop: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <button
                type="button"
                onClick={onToggleSound}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: 'none',
                  background: 'transparent',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  color: 'var(--km-on-surface)',
                  fontSize: 12,
                }}
              >
                <span>Wheel Click Audio</span>
                <span className="km-font-mono" style={{ color: 'var(--km-primary)' }}>
                  {soundEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
              {onToggleAlerts && (
                <button
                  type="button"
                  onClick={onToggleAlerts}
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: 'none',
                    background: 'transparent',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    color: 'var(--km-on-surface)',
                    fontSize: 12,
                  }}
                >
                  <span>Unread Alerts</span>
                  <span className="km-font-mono" style={{ color: 'var(--km-primary)' }}>
                    {alertsEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}
              {typeof dialAngle === 'number' && (
                <div
                  style={{
                    padding: '6px 8px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    color: 'var(--km-on-surface-variant)',
                    fontSize: 12,
                  }}
                >
                  <span>Wheel Angle</span>
                  <span className="km-font-mono">{dialAngle}°</span>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  marginTop: 4,
                  paddingTop: 6,
                  borderTop: '1px solid var(--km-outline-variant)',
                }}
              >
                <button
                  type="button"
                  className="km-pill-secondary"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onOpenSettings();
                  }}
                >
                  Account
                </button>
                <button
                  type="button"
                  className="km-pill-secondary"
                  style={{ flex: 1, justifyContent: 'center', color: '#BA1A1A' }}
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onLogout();
                  }}
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        )}

        {joinPopoverOpen && (
          <div className="km-quick-popover">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--km-on-surface)' }}>
                Join Meeting Using Code
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setJoinPopoverOpen(false)}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 9999,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--km-on-surface-variant)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <form onSubmit={handleJoinCodeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                type="text"
                autoFocus
                value={codeDraft}
                onChange={(e) => setCodeDraft(e.target.value)}
                placeholder="Enter code (e.g. ODIN-482)"
                style={{
                  width: '100%',
                  borderRadius: 6,
                  backgroundColor: 'var(--km-surface-container-low)',
                  border: '1px solid var(--km-outline-variant)',
                  padding: '7px 10px',
                  fontSize: 12,
                  color: 'var(--km-on-surface)',
                  textTransform: 'uppercase',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="submit"
                className="km-pill-primary"
                style={{ width: '100%', padding: '7px 12px', borderRadius: 8 }}
              >
                Continue
              </button>
            </form>
          </div>
        )}
      </div>
    </header>
  );
};

interface FlyoutRadialRailProps {
  activeSection: 'chat' | 'meetings' | 'calendar';
  onSelectSection: (section: RadialNavId) => void;
}

export const FlyoutRadialRail: React.FC<FlyoutRadialRailProps> = ({
  activeSection,
  onSelectSection,
}) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const activeItem = RADIAL_NAV_ITEMS.find((i) => i.id === activeSection) || RADIAL_NAV_ITEMS[1];

  return (
    <>
      <aside className="km-rail-strip" aria-label="Section switcher rail">
        <button
          type="button"
          className="km-rail-trigger-btn"
          aria-expanded={open}
          aria-label={`Open navigation radial menu (current: ${activeItem.label})`}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="km-rail-trigger-circle">
            <span className="material-symbols-outlined" style={{ fontSize: 20 }} aria-hidden="true">
              {activeItem.icon}
            </span>
          </span>
          <span className="km-rail-trigger-label">{activeItem.label}</span>
        </button>

        {open && (
          <>
            <div className="km-flyout-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
            <nav aria-label="Workspace radial menu" className="km-flyout-radial">
              <div aria-hidden="true" className="km-left-radial-dome" />
              <div className="km-left-radial-active-label">{activeItem.label}</div>
              <div
                style={{
                  pointerEvents: 'auto',
                  position: 'absolute',
                  left: 0,
                  top: '50%',
                  width: 0,
                  height: 0,
                }}
              >
                {RADIAL_NAV_ITEMS.map((item, idx) => {
                  const radius = 144;
                  const startDeg = -62;
                  const endDeg = 62;
                  const step = (endDeg - startDeg) / (RADIAL_NAV_ITEMS.length - 1);
                  const rad = ((startDeg + idx * step) * Math.PI) / 180;
                  const x = radius * Math.cos(rad);
                  const y = radius * Math.sin(rad);
                  const isActive = item.id === activeSection;
                  return (
                    <div
                      key={item.id}
                      style={{
                        position: 'absolute',
                        left: `${x}px`,
                        top: `${y}px`,
                        transform: 'translate(-50%, -50%)',
                      }}
                    >
                      <button
                        type="button"
                        aria-label={item.label}
                        aria-current={isActive ? 'page' : undefined}
                        className={`km-left-radial-item ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          setOpen(false);
                          onSelectSection(item.id);
                        }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }} aria-hidden="true">
                          {item.icon}
                        </span>
                        <span className="km-left-radial-tooltip">{item.label}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </nav>
          </>
        )}
      </aside>

      {/* Mobile / Small Tablet Bottom Dock */}
      <nav aria-label="Workspace mobile navigation" className="km-mobile-nav">
        {RADIAL_NAV_ITEMS.map((item) => {
          const isActive = item.id === activeSection;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`km-mobile-nav-btn ${isActive ? 'active' : ''}`}
              onClick={() => onSelectSection(item.id)}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                {item.icon}
              </span>
              <span className="km-mobile-nav-label">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ConversationSummary, Meeting, PresenceStatus, UserProfile } from '../types/api';
import { getInitials } from './Avatar';
import { SpatialDial, type DialPerson } from './SpatialDial';

interface HomeHubProps {
  currentUser: UserProfile;
  users: UserProfile[];
  conversations: ConversationSummary[];
  meetings: Meeting[];
  presenceMap: Record<string, PresenceStatus | string>;
  myPresence: PresenceStatus;
  soundEnabled: boolean;
  onPresenceChange: (status: PresenceStatus) => void;
  onToggleSound: () => void;
  onLogout: () => void;
  onOpenChat: (personId?: string, conversationId?: string) => void;
  onOpenSearch: () => void;
  onNewMeeting: () => void;
  onScheduleMeeting: () => void;
  onNewGroup: () => void;
  onJoinByCode: (code: string) => void;
  onJoinMeeting: (meetingId: string) => void;
  onCancelMeeting: (meeting: Meeting) => void;
  onDownloadIcs: (meeting: Meeting) => void;
  onSyncCalendar: (meeting: Meeting) => void;
  onOpenSettings: () => void;
}

const PRESENCE_LABEL: Record<string, string> = {
  online: 'Available',
  away: 'Away',
  busy: 'Busy',
  dnd: 'Busy',
  offline: 'Offline',
};

const PRESENCE_DOT: Record<string, string> = {
  online: '#15803D',
  away: '#B45309',
  busy: '#BA1A1A',
  dnd: '#BA1A1A',
  offline: '#7E7666',
};

const RADIAL_NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'chat', label: 'Chat', icon: 'chat_bubble' },
  { id: 'meetings', label: 'Meetings', icon: 'videocam' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar_month' },
  { id: 'notes', label: 'Notes', icon: 'edit_note' },
] as const;

type RadialNavId = (typeof RADIAL_NAV_ITEMS)[number]['id'];

function formatMeetingEta(m: Meeting, nowMs: number): { label: string; timeText: string; urgent: boolean } {
  if (m.status === 'live') {
    return { label: 'Live now', timeText: `Code ${m.join_code}`, urgent: true };
  }
  if (!m.scheduled_start_at) {
    return { label: 'Scheduled', timeText: `Code ${m.join_code}`, urgent: false };
  }
  const start = new Date(m.scheduled_start_at);
  const diffMin = Math.round((start.getTime() - nowMs) / 60000);
  const timeText = start.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  if (diffMin <= 0) {
    return { label: 'Starting', timeText, urgent: true };
  }
  if (diffMin < 60) {
    return { label: `In ${diffMin}m`, timeText, urgent: diffMin <= 30 };
  }
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) {
    return { label: `In ${diffHr}h`, timeText, urgent: false };
  }
  return { label: `In ${Math.round(diffHr / 24)}d`, timeText, urgent: false };
}

export const HomeHub: React.FC<HomeHubProps> = ({
  currentUser,
  users,
  conversations,
  meetings,
  presenceMap,
  myPresence,
  soundEnabled,
  onPresenceChange,
  onToggleSound,
  onLogout,
  onOpenChat,
  onOpenSearch,
  onNewMeeting,
  onScheduleMeeting,
  onNewGroup,
  onJoinByCode,
  onJoinMeeting,
  onCancelMeeting,
  onDownloadIcs,
  onSyncCalendar,
  onOpenSettings,
}) => {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('odinmeet_theme') === 'dark';
  });
  const [dialAngle, setDialAngle] = useState(0);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [joinPopoverOpen, setJoinPopoverOpen] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');
  const [arcSearchOpen, setArcSearchOpen] = useState(false);
  const [arcSearchQuery, setArcSearchQuery] = useState('');
  const [activeNavId, setActiveNavId] = useState<RadialNavId>('home');
  const [revealedUnreadCount, setRevealedUnreadCount] = useState(1);
  const [pinPickerOpen, setPinPickerOpen] = useState(false);
  const [showAllMeetings, setShowAllMeetings] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('odinmeet_unread_alerts') !== 'off';
  });
  const [notesOpen, setNotesOpen] = useState(false);
  const [studioNote, setStudioNote] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(`odinmeet_notes_${currentUser.id}`) || '';
  });

  const [pinnedIds, setPinnedIds] = useState<string[] | null>(() => {
    if (typeof window === 'undefined') return null;
    const saved = window.localStorage.getItem(`odinmeet_pinned_${currentUser.id}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
      } catch {
        // fallback below
      }
    }
    return null;
  });

  const headerRightRef = useRef<HTMLDivElement>(null);
  const arcInputRef = useRef<HTMLInputElement>(null);

  // Sync dark class on <html>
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

  // Close popovers on outside click & Escape
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRightRef.current && !headerRightRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
        setJoinPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setArcSearchOpen(false);
        setProfileMenuOpen(false);
        setJoinPopoverOpen(false);
        setNotesOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (arcSearchOpen) {
      const id = window.setTimeout(() => arcInputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
  }, [arcSearchOpen]);

  const otherUsers = useMemo(
    () => users.filter((u) => u.id !== currentUser.id),
    [users, currentUser.id]
  );

  // Build rotational wheel people list
  const dialPeople: DialPerson[] = useMemo(() => {
    const source = otherUsers.length > 0 ? otherUsers : [currentUser];
    return source.map((u) => {
      const presence = presenceMap[u.id] || (u.status === 'active' ? 'online' : 'offline');
      return {
        id: u.id,
        display_name: u.display_name,
        email: u.email,
        avatar_url: u.avatar_url,
        role_label: u.id === currentUser.id ? 'Studio Host' : 'Teammate',
        online: presence !== 'offline',
        presence,
      };
    });
  }, [otherUsers, currentUser, presenceMap]);

  const unreadConversations = useMemo(
    () => conversations.filter((c) => c.unread_count > 0),
    [conversations]
  );

  const totalUnreadCount = useMemo(
    () => unreadConversations.reduce((sum, c) => sum + c.unread_count, 0),
    [unreadConversations]
  );

  const upcomingMeetings = useMemo(() => {
    const active = meetings.filter((m) => m.status === 'live' || m.status === 'scheduled');
    return active.sort((a, b) => {
      if (a.status === 'live' && b.status !== 'live') return -1;
      if (b.status === 'live' && a.status !== 'live') return 1;
      const ta = a.scheduled_start_at ? new Date(a.scheduled_start_at).getTime() : Number.MAX_SAFE_INTEGER;
      const tb = b.scheduled_start_at ? new Date(b.scheduled_start_at).getTime() : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
  }, [meetings]);

  const displayedMeetings = showAllMeetings ? upcomingMeetings : upcomingMeetings.slice(0, 3);

  const effectivePinnedIds = useMemo(() => {
    if (pinnedIds !== null) return pinnedIds;
    return otherUsers.slice(0, 2).map((u) => u.id);
  }, [pinnedIds, otherUsers]);

  const pinnedUsers = useMemo(
    () =>
      effectivePinnedIds
        .map((id) => otherUsers.find((u) => u.id === id))
        .filter(Boolean) as UserProfile[],
    [effectivePinnedIds, otherUsers]
  );

  const searchMatches = useMemo(() => {
    const q = arcSearchQuery.trim().toLowerCase();
    const matchedPeople = otherUsers
      .filter((u) => !q || u.display_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .slice(0, 3);
    const matchedMeetings = upcomingMeetings
      .filter((m) => !q || m.title.toLowerCase().includes(q) || m.join_code.toLowerCase().includes(q))
      .slice(0, 2);
    const matchedChats = conversations
      .filter((c) => {
        const title = (c.conversation.title || 'Direct Conversation').toLowerCase();
        return !q || title.includes(q);
      })
      .slice(0, 2);
    return { matchedPeople, matchedMeetings, matchedChats };
  }, [arcSearchQuery, conversations, otherUsers, upcomingMeetings]);

  const handleJoinCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeDraft.trim().toUpperCase();
    if (!cleaned) return;
    setCodeDraft('');
    setJoinPopoverOpen(false);
    onJoinByCode(cleaned);
  };

  const togglePinPerson = (id: string) => {
    setPinnedIds((prev) => {
      const base = prev !== null ? prev : otherUsers.slice(0, 2).map((u) => u.id);
      const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
      window.localStorage.setItem(`odinmeet_pinned_${currentUser.id}`, JSON.stringify(next));
      return next;
    });
  };

  const handleUnreadWheel = (e: React.WheelEvent) => {
    if (unreadConversations.length <= 1) return;
    e.preventDefault();
    setRevealedUnreadCount((prev) => {
      if (e.deltaY < 0) return Math.min(unreadConversations.length, prev + 1);
      if (e.deltaY > 0) return Math.max(1, prev - 1);
      return prev;
    });
  };

  const handleRadialNavClick = (id: RadialNavId) => {
    setActiveNavId(id);
    if (id === 'home') {
      setNotesOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (id === 'chat') {
      onOpenChat();
    } else if (id === 'meetings') {
      setNotesOpen(false);
      const el = document.getElementById('upcoming-meetings-section');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      else onNewMeeting();
    } else if (id === 'calendar') {
      setNotesOpen(false);
      onScheduleMeeting();
    } else if (id === 'notes') {
      setNotesOpen((v) => !v);
    }
  };

  const myDotColor = PRESENCE_DOT[myPresence] || PRESENCE_DOT.online;
  const myStatusLabel = PRESENCE_LABEL[myPresence] || 'Available';
  const activeNavLabel = RADIAL_NAV_ITEMS.find((n) => n.id === activeNavId)?.label || 'Home';
  const nowMs = Date.now();

  return (
    <div id="app-root" className="km-root">
      {/* Subtle Top Utility Bar */}
      <header className="km-header">
        {/* Top-Left OdinMeet Brand Logo */}
        <div className="km-header-group">
          <div className="km-brand-pill">
            <img src="/odinmeet-logo.png" alt="OdinMeet logo" />
          </div>
        </div>

        {/* Top-Right Action Options + Theme Toggle + Profile Picture */}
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

          {/* Profile Picture on Top-Right Corner */}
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
            <div className="km-profile-avatar-wrap">
              {currentUser.avatar_url ? (
                <img src={currentUser.avatar_url} alt={currentUser.display_name} />
              ) : (
                <span>{getInitials(currentUser.display_name)}</span>
              )}
            </div>
            <span
              className="km-profile-dot"
              style={{ backgroundColor: myDotColor }}
              aria-hidden="true"
            />
          </button>

          {/* Profile Status & Quick Settings Dropdown */}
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
                  {myStatusLabel}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 }}>
                {(
                  [
                    { status: 'online', label: 'Available', color: '#15803D' },
                    { status: 'away', label: 'Away', color: '#B45309' },
                    { status: 'busy', label: 'Busy', color: '#BA1A1A' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.status}
                    type="button"
                    onClick={() => {
                      onPresenceChange(item.status);
                      setProfileMenuOpen(false);
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '6px 8px',
                      borderRadius: 6,
                      border: 'none',
                      background:
                        myPresence === item.status ? 'var(--km-surface-container)' : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                      color: 'var(--km-on-surface)',
                      fontSize: 13,
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 9999,
                        backgroundColor: item.color,
                      }}
                    />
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
                <button
                  type="button"
                  onClick={() => {
                    const next = !alertsEnabled;
                    setAlertsEnabled(next);
                    window.localStorage.setItem('odinmeet_unread_alerts', next ? 'on' : 'off');
                  }}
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

          {/* Join Meeting Using Code Popover */}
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

      {/* LANDING STAGE: Top Semi-Circle Liquid Glass Dock + Left Radial Menu + Unread & Pinned Chats */}
      <main className="km-stage">
        {/* Top Semi-Circle Kinetic Wheel (Mac Dock zoom + auto-rotate + manual rotate) */}
        <SpatialDial
          people={dialPeople}
          variant="hero"
          searchOpen={arcSearchOpen}
          onInspect={(_person, deg) => setDialAngle(deg)}
          onAngleChange={setDialAngle}
          onSelect={(person) => {
            if (person.id === currentUser.id) onOpenChat();
            else onOpenChat(person.id);
          }}
          onOpenSearch={() => setArcSearchOpen((v) => !v)}
        />

        {/* Arc-Shaped Global Search Panel */}
        {arcSearchOpen && (
          <div className="km-arc-search-panel">
            <div className="km-arc-search-card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    className="material-symbols-outlined"
                    style={{ fontSize: 18, color: 'var(--km-primary)' }}
                    aria-hidden="true"
                  >
                    travel_explore
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--km-on-surface)' }}>
                    Search People, Meetings &amp; Content
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="km-pill-secondary"
                    onClick={() => {
                      setArcSearchOpen(false);
                      onOpenSearch();
                    }}
                  >
                    Full Search (⌘K)
                  </button>
                  <button
                    type="button"
                    aria-label="Close global search"
                    onClick={() => setArcSearchOpen(false)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: 'var(--km-surface-container)',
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
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 14px',
                  borderRadius: 9999,
                  backgroundColor: 'var(--km-surface-container-low)',
                  border: '1px solid var(--km-outline-variant)',
                }}
              >
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: 20, color: 'var(--km-primary)' }}
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  ref={arcInputRef}
                  type="search"
                  value={arcSearchQuery}
                  onChange={(e) => setArcSearchQuery(e.target.value)}
                  aria-label="Search people, meetings, and conversations"
                  placeholder="Type a teammate, meeting title, or chat..."
                  style={{
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    fontSize: 14,
                    color: 'var(--km-on-surface)',
                    outline: 'none',
                  }}
                />
                <span
                  className="km-font-mono"
                  style={{
                    fontSize: 11,
                    padding: '2px 6px',
                    borderRadius: 4,
                    backgroundColor: 'var(--km-surface-container)',
                    color: 'var(--km-on-surface-variant)',
                  }}
                >
                  ESC
                </span>
              </div>

              <div style={{ marginTop: 8, maxHeight: 220, overflowY: 'auto' }}>
                {searchMatches.matchedPeople.length > 0 && (
                  <div style={{ padding: '4px 0' }}>
                    <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--km-on-surface-variant)' }}>
                      People
                    </div>
                    {searchMatches.matchedPeople.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setArcSearchOpen(false);
                          onOpenChat(p.id);
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '6px 8px',
                          borderRadius: 6,
                          border: 'none',
                          background: 'transparent',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          color: 'var(--km-on-surface)',
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 18, color: 'var(--km-primary)' }}>
                            person
                          </span>
                          <span>{p.display_name}</span>
                          <span style={{ fontSize: 12, color: 'var(--km-on-surface-variant)' }}>{p.email}</span>
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--km-primary)' }}>Chat</span>
                      </button>
                    ))}
                  </div>
                )}

                {searchMatches.matchedMeetings.length > 0 && (
                  <div style={{ padding: '4px 0', borderTop: '1px solid var(--km-outline-variant)' }}>
                    <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--km-on-surface-variant)' }}>
                      Meetings
                    </div>
                    {searchMatches.matchedMeetings.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setArcSearchOpen(false);
                          onJoinMeeting(m.id);
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '6px 8px',
                          borderRadius: 6,
                          border: 'none',
                          background: 'transparent',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          color: 'var(--km-on-surface)',
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 18, color: 'var(--km-secondary)' }}>
                            event
                          </span>
                          <span>{m.title}</span>
                        </span>
                        <span className="km-font-mono" style={{ fontSize: 11, color: 'var(--km-on-surface-variant)' }}>
                          {m.join_code}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {searchMatches.matchedChats.length > 0 && (
                  <div style={{ padding: '4px 0', borderTop: '1px solid var(--km-outline-variant)' }}>
                    <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--km-on-surface-variant)' }}>
                      Conversations
                    </div>
                    {searchMatches.matchedChats.map((c) => (
                      <button
                        key={c.conversation.id}
                        type="button"
                        onClick={() => {
                          setArcSearchOpen(false);
                          onOpenChat(undefined, c.conversation.id);
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '6px 8px',
                          borderRadius: 6,
                          border: 'none',
                          background: 'transparent',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          color: 'var(--km-on-surface)',
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 18, color: 'var(--km-on-surface-variant)' }}>
                            forum
                          </span>
                          <span>{c.conversation.title || 'Direct Conversation'}</span>
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--km-primary)', fontWeight: 600 }}>Open</span>
                      </button>
                    ))}
                  </div>
                )}

                {searchMatches.matchedPeople.length === 0 &&
                  searchMatches.matchedMeetings.length === 0 &&
                  searchMatches.matchedChats.length === 0 && (
                    <div style={{ padding: 14, textAlign: 'center', fontSize: 13, color: 'var(--km-on-surface-variant)' }}>
                      No matching people, meetings, or conversations.
                    </div>
                  )}
              </div>
            </div>
          </div>
        )}

        {/* Left-Side Radial Navigation Menu */}
        <nav aria-label="Workspace radial menu" className="km-left-radial">
          <div aria-hidden="true" className="km-left-radial-dome" />
          <div className="km-left-radial-active-label">{activeNavLabel}</div>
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
              const isActive = item.id === activeNavId;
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
                    onClick={() => handleRadialNavClick(item.id)}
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

        {/* Responsive Mobile & Tablet Floating Bottom Dock (below 960px) */}
        <nav aria-label="Compact workspace menu" className="km-mobile-nav">
          {RADIAL_NAV_ITEMS.map((item) => {
            const isActive = item.id === activeNavId;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`km-mobile-nav-btn ${isActive ? 'active' : ''}`}
                onClick={() => handleRadialNavClick(item.id)}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                  {item.icon}
                </span>
                <span className="km-mobile-nav-label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quick Studio Notes Drawer (toggled from Left Radial Notes button) */}
        {notesOpen && (
          <section
            aria-label="Quick Studio Notes"
            className="km-section-narrow"
            style={{
              marginBottom: 16,
              padding: 12,
              borderRadius: 12,
              backgroundColor: 'var(--km-card-bg)',
              border: '1px solid var(--odin-yellow)',
              boxShadow: 'var(--km-popover-shadow)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="material-symbols-outlined km-pill-icon" aria-hidden="true">
                  edit_note
                </span>
                <span className="km-font-headline" style={{ fontSize: 14, fontWeight: 600 }}>
                  Studio Scratchpad Notes
                </span>
              </div>
              <button
                type="button"
                aria-label="Close notes"
                onClick={() => setNotesOpen(false)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--km-on-surface-variant)',
                  cursor: 'pointer',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <textarea
              rows={3}
              value={studioNote}
              onChange={(e) => {
                setStudioNote(e.target.value);
                window.localStorage.setItem(`odinmeet_notes_${currentUser.id}`, e.target.value);
              }}
              placeholder="Jot down quick agenda points or follow-ups…"
              style={{
                width: '100%',
                borderRadius: 8,
                border: '1px solid var(--km-outline-variant)',
                backgroundColor: 'var(--km-surface-container-low)',
                color: 'var(--km-on-surface)',
                padding: 8,
                fontSize: 13,
                resize: 'vertical',
                outline: 'none',
              }}
            />
          </section>
        )}

        {/* Unread Chats Section */}
        <section
          id="unread-chats-section"
          aria-label="Unread Chats"
          className="km-section-narrow"
          style={{ marginTop: 8, paddingTop: 8 }}
          onWheel={handleUnreadWheel}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="material-symbols-outlined km-pill-icon" style={{ fontSize: 18 }} aria-hidden="true">
                mark_chat_unread
              </span>
              <h2 className="km-font-headline" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                Unread Chats
              </h2>
              <span
                className="km-font-mono"
                style={{
                  fontSize: 11,
                  padding: '1px 6px',
                  borderRadius: 9999,
                  backgroundColor:
                    alertsEnabled && totalUnreadCount > 0
                      ? 'var(--odin-yellow)'
                      : 'var(--km-surface-container-high)',
                  color:
                    alertsEnabled && totalUnreadCount > 0
                      ? 'var(--odin-ink)'
                      : 'var(--km-on-surface-variant)',
                }}
              >
                {totalUnreadCount}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--km-on-surface-variant)' }}>
                Scroll up to reveal
              </span>
              <button
                type="button"
                aria-label="Reveal next unread chat"
                onClick={() =>
                  setRevealedUnreadCount((prev) =>
                    unreadConversations.length <= 1
                      ? 1
                      : prev < unreadConversations.length
                        ? prev + 1
                        : 1
                  )
                }
                className="km-theme-btn"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                  keyboard_arrow_up
                </span>
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {unreadConversations.length === 0 ? (
              <button
                type="button"
                className="km-card-interactive"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
                onClick={() => onOpenChat()}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 9999,
                      backgroundColor: 'var(--odin-yellow)',
                      color: 'var(--odin-ink)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                      forum
                    </span>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--km-on-surface)' }}>
                      All caught up
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--km-on-surface-variant)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {conversations.length > 0
                        ? `Open recent chat (${conversations[0].conversation.title || 'Direct Conversation'})`
                        : 'Select a teammate on the wheel to start chatting'}
                    </div>
                  </div>
                </div>
                <span className="km-font-mono" style={{ fontSize: 11, color: 'var(--km-primary)' }}>
                  0
                </span>
              </button>
            ) : (
              unreadConversations.map((entry, idx) => {
                const c = entry.conversation;
                const title =
                  c.title ||
                  (c.kind === 'direct' || c.kind === 'dm' ? 'Direct Conversation' : 'Group Chat');
                const isRevealed = idx < revealedUnreadCount;
                const isPeek = idx === revealedUnreadCount;
                if (!isRevealed && !isPeek) return null;

                return (
                  <button
                    key={c.id}
                    type="button"
                    className={isRevealed ? 'km-card-interactive' : 'km-card-peek'}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                    onClick={() => onOpenChat(undefined, c.id)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 9999,
                          backgroundColor: 'var(--odin-yellow)',
                          color: 'var(--odin-ink)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          fontWeight: 600,
                          flexShrink: 0,
                        }}
                      >
                        {getInitials(title)}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: 'var(--km-on-surface)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {title}
                          </span>
                          <span
                            className="km-font-mono"
                            style={{ fontSize: 11, color: 'var(--km-on-surface-variant)' }}
                          >
                            {new Date(c.updated_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p
                          style={{
                            margin: 0,
                            fontSize: 12,
                            color: 'var(--km-on-surface-variant)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {c.kind === 'direct' || c.kind === 'dm' ? 'Direct message' : 'Group conversation'}
                        </p>
                      </div>
                    </div>
                    <span
                      className="km-font-mono"
                      style={{
                        fontSize: 11,
                        padding: '1px 6px',
                        borderRadius: 9999,
                        backgroundColor: 'var(--odin-yellow)',
                        color: 'var(--odin-ink)',
                        flexShrink: 0,
                      }}
                    >
                      {entry.unread_count}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Pinned Chats Section */}
        <section
          id="pinned-chats-section"
          aria-label="Pinned Chats"
          className="km-section-narrow"
          style={{
            marginTop: 18,
            paddingTop: 16,
            borderTop: '1px solid var(--km-outline-variant)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="material-symbols-outlined km-pill-icon" style={{ fontSize: 18 }} aria-hidden="true">
                push_pin
              </span>
              <h2 className="km-font-headline" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                Pinned Chats
              </h2>
              <span
                className="km-font-mono"
                style={{
                  fontSize: 11,
                  padding: '1px 6px',
                  borderRadius: 9999,
                  backgroundColor: 'var(--km-surface-container-high)',
                  color: 'var(--km-on-surface-variant)',
                }}
              >
                {pinnedUsers.length}
              </span>
            </div>

            <button
              type="button"
              aria-expanded={pinPickerOpen}
              className="km-pill-secondary"
              onClick={() => setPinPickerOpen((v) => !v)}
            >
              <span className="material-symbols-outlined km-pill-icon" style={{ fontSize: 15 }} aria-hidden="true">
                add
              </span>
              <span>Pin Chat</span>
            </button>
          </div>

          {pinPickerOpen && (
            <div
              style={{
                borderRadius: 12,
                backgroundColor: 'var(--km-surface-container-lowest)',
                border: '1px solid var(--km-outline-variant)',
                padding: 10,
                boxShadow: 'var(--km-card-shadow)',
              }}
            >
              <span
                style={{
                  display: 'block',
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--km-on-surface-variant)',
                  marginBottom: 6,
                }}
              >
                Toggle teammates to pin or unpin
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {otherUsers.length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--km-on-surface-variant)' }}>
                    No other workspace users yet.
                  </span>
                ) : (
                  otherUsers.map((person) => {
                    const isPinned = effectivePinnedIds.includes(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => togglePinPerson(person.id)}
                        className={isPinned ? 'km-pill-primary' : 'km-pill-secondary'}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">
                          {isPinned ? 'check' : 'push_pin'}
                        </span>
                        <span>{person.display_name}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {pinnedUsers.length === 0 ? (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  backgroundColor: 'var(--km-surface-container-low)',
                  border: '1px dashed var(--km-outline-variant)',
                  textAlign: 'center',
                  fontSize: 12,
                  color: 'var(--km-on-surface-variant)',
                }}
              >
                No pinned chats yet. Use Pin Chat above to keep key teammates handy.
              </div>
            ) : (
              pinnedUsers.map((person) => {
                const presence = presenceMap[person.id] || (person.status === 'active' ? 'online' : 'offline');
                const dotColor = PRESENCE_DOT[presence] || PRESENCE_DOT.offline;
                return (
                  <div
                    key={person.id}
                    className="km-card-interactive"
                    style={{
                      padding: '8px 10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenChat(person.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        minWidth: 0,
                        flex: 1,
                        textAlign: 'left',
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                      }}
                    >
                      {person.avatar_url ? (
                        <img
                          src={person.avatar_url}
                          alt={person.display_name}
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 9999,
                            objectFit: 'cover',
                            border: '1px solid var(--km-outline-variant)',
                            flexShrink: 0,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 9999,
                            backgroundColor: 'var(--odin-yellow)',
                            color: 'var(--odin-ink)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11,
                            fontWeight: 600,
                            flexShrink: 0,
                          }}
                        >
                          {getInitials(person.display_name)}
                        </div>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: 'var(--km-on-surface)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {person.display_name}
                          </span>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 9999,
                              backgroundColor: dotColor,
                              flexShrink: 0,
                            }}
                            aria-hidden="true"
                          />
                        </div>
                        <p
                          style={{
                            margin: 0,
                            fontSize: 12,
                            color: 'var(--km-on-surface-variant)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {person.email}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-label={`Unpin ${person.display_name}`}
                      onClick={() => togglePinPerson(person.id)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 9999,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--km-primary)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                        keep_off
                      </span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Upcoming Meetings Section (Horizontal Timeline: Soonest -> Later) */}
        <section
          id="upcoming-meetings-section"
          aria-label="Upcoming Meetings"
          className="km-section-wide"
          style={{
            marginTop: 24,
            paddingTop: 16,
            borderTop: '1px solid var(--km-outline-variant)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="material-symbols-outlined km-pill-icon" style={{ fontSize: 18 }} aria-hidden="true">
                calendar_clock
              </span>
              <h2 className="km-font-headline" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                Upcoming Meetings
              </h2>
              <span
                className="km-font-mono"
                style={{
                  fontSize: 11,
                  padding: '1px 6px',
                  borderRadius: 9999,
                  backgroundColor: 'var(--odin-yellow)',
                  color: 'var(--odin-ink)',
                }}
              >
                {upcomingMeetings.length}
              </span>
              <button
                type="button"
                className="km-pill-secondary"
                onClick={onScheduleMeeting}
                style={{ marginLeft: 4 }}
              >
                <span className="material-symbols-outlined km-pill-icon" style={{ fontSize: 14 }} aria-hidden="true">
                  event_upcoming
                </span>
                <span>Schedule</span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {upcomingMeetings.length > 3 && (
                <button
                  type="button"
                  className="km-pill-secondary"
                  onClick={() => setShowAllMeetings((v) => !v)}
                >
                  {showAllMeetings ? 'Show 3' : `Show all (${upcomingMeetings.length})`}
                </button>
              )}
              <span style={{ fontSize: 12, color: 'var(--km-on-surface-variant)' }}>Soonest</span>
              <span className="material-symbols-outlined km-pill-icon" style={{ fontSize: 14 }} aria-hidden="true">
                arrow_forward
              </span>
              <span style={{ fontSize: 12, color: 'var(--km-on-surface-variant)' }}>Later</span>
            </div>
          </div>

          {displayedMeetings.length === 0 ? (
            <div
              style={{
                padding: '16px 20px',
                borderRadius: 12,
                backgroundColor: 'var(--km-surface-container-low)',
                border: '1px dashed var(--km-outline-variant)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 13, color: 'var(--km-on-surface-variant)' }}>
                No upcoming or live meetings scheduled. Start an instant meeting or schedule one ahead.
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="km-pill-primary" onClick={onNewMeeting}>
                  New Meeting
                </button>
                <button type="button" className="km-pill-secondary" onClick={onScheduleMeeting}>
                  Schedule Meeting
                </button>
              </div>
            </div>
          ) : (
            <div className="km-meetings-grid">
              {displayedMeetings.map((m, idx) => {
                const eta = formatMeetingEta(m, nowMs);
                const isUrgent = eta.urgent || idx === 0;
                const host = users.find((u) => u.id === m.host_id);
                const hostName = host?.display_name || 'Studio Host';

                return (
                  <div
                    key={m.id}
                    className={`km-meeting-card ${isUrgent ? 'urgent' : ''}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span
                        className="km-font-mono"
                        style={{ fontSize: 11, color: 'var(--km-on-surface-variant)' }}
                      >
                        {eta.timeText}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '1px 8px',
                          borderRadius: 9999,
                          backgroundColor: isUrgent
                            ? 'var(--odin-yellow)'
                            : 'var(--km-surface-container-high)',
                          color: isUrgent ? 'var(--odin-ink)' : 'var(--km-on-surface-variant)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {eta.label}
                      </span>
                    </div>

                    <div>
                      <h3
                        className="km-font-headline"
                        style={{
                          margin: 0,
                          fontSize: 15,
                          fontWeight: 600,
                          lineHeight: '20px',
                          color: 'var(--km-on-surface)',
                        }}
                      >
                        {m.title}
                      </h3>
                      <div
                        className="km-font-mono"
                        style={{ fontSize: 11, color: 'var(--km-on-surface-variant)', marginTop: 3 }}
                      >
                        Code: {m.join_code}
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        paddingTop: 8,
                        borderTop: '1px solid var(--km-outline-variant)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        {host?.avatar_url ? (
                          <img
                            src={host.avatar_url}
                            alt={hostName}
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 9999,
                              objectFit: 'cover',
                              border: '1px solid var(--km-outline-variant)',
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 9999,
                              backgroundColor: 'var(--odin-yellow)',
                              color: 'var(--odin-ink)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 10,
                              fontWeight: 600,
                              flexShrink: 0,
                            }}
                          >
                            {getInitials(hostName)}
                          </div>
                        )}
                        <span
                          style={{
                            fontSize: 12,
                            color: 'var(--km-on-surface-variant)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {hostName}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <button
                          type="button"
                          title="Download .ics invite"
                          aria-label={`Download ICS for ${m.title}`}
                          onClick={() => onDownloadIcs(m)}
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
                          <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">
                            download
                          </span>
                        </button>
                        <button
                          type="button"
                          title="Sync to connected calendar"
                          aria-label={`Sync ${m.title} to calendar`}
                          onClick={() => onSyncCalendar(m)}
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
                          <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">
                            event_repeat
                          </span>
                        </button>
                        {m.host_id === currentUser.id && m.status === 'scheduled' && (
                          <button
                            type="button"
                            title="Cancel meeting"
                            aria-label={`Cancel ${m.title}`}
                            onClick={() => onCancelMeeting(m)}
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 9999,
                              border: 'none',
                              background: 'transparent',
                              color: '#BA1A1A',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">
                              cancel
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onJoinMeeting(m.id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--km-primary)',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            padding: '2px 4px',
                          }}
                        >
                          {isUrgent ? 'Join now' : 'Join'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

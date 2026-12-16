import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  MessageSquarePlus,
  Phone,
  Search,
  Settings,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { ConversationSummary, Meeting, PresenceStatus, UserProfile } from '../types/api';
import { Avatar } from './Avatar';
import { SpatialDial, type DialPerson } from './SpatialDial';

interface HomeHubProps {
  currentUser: UserProfile;
  users: UserProfile[];
  conversations: ConversationSummary[];
  meetings: Meeting[];
  presenceMap: Record<string, PresenceStatus | string>;
  onOpenChat: (personId?: string, conversationId?: string) => void;
  onStartDirectCall: (person: UserProfile, callType: 'audio' | 'video') => void;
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
  online: 'Online',
  away: 'Away',
  busy: 'Busy',
  dnd: 'Do Not Disturb',
  offline: 'Offline',
};

export const HomeHub: React.FC<HomeHubProps> = ({
  currentUser,
  users,
  conversations,
  meetings,
  presenceMap,
  onOpenChat,
  onStartDirectCall,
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
  const [unreadExpanded, setUnreadExpanded] = useState(false);
  const [meetingsExpanded, setMeetingsExpanded] = useState(false);
  const [focusedPerson, setFocusedPerson] = useState<DialPerson | null>(null);
  const [dialAngle, setDialAngle] = useState(0);
  const [showJoinInput, setShowJoinInput] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');

  const dialPeople: DialPerson[] = useMemo(() => {
    const others = users.filter((u) => u.id !== currentUser.id);
    if (others.length > 0) {
      return others.map((u) => {
        const presence = presenceMap[u.id];
        const isOnline = presence ? presence !== 'offline' : u.status === 'active';
        return {
          id: u.id,
          display_name: u.display_name,
          email: u.email,
          avatar_url: u.avatar_url,
          role_label: 'Teammate',
          online: isOnline,
        };
      });
    }
    return [
      {
        id: currentUser.id,
        display_name: currentUser.display_name,
        email: currentUser.email,
        avatar_url: currentUser.avatar_url,
        role_label: 'Studio Host',
        online: true,
      },
    ];
  }, [users, currentUser, presenceMap]);

  const activePerson = focusedPerson || dialPeople[0] || null;
  const activeUserObj = useMemo(
    () => (activePerson ? users.find((u) => u.id === activePerson.id) || null : null),
    [activePerson, users]
  );
  const activePresence = activePerson
    ? PRESENCE_LABEL[presenceMap[activePerson.id] || ''] ||
      (activePerson.online ? 'Online' : 'Offline')
    : 'Offline';

  const unreadConversations = useMemo(
    () => conversations.filter((c) => c.unread_count > 0),
    [conversations]
  );
  const totalUnreadCount = useMemo(
    () => unreadConversations.reduce((sum, c) => sum + c.unread_count, 0),
    [unreadConversations]
  );

  const visibleMeetings = useMemo(
    () => meetings.filter((m) => m.status === 'live' || m.status === 'scheduled').slice(0, 6),
    [meetings]
  );

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeDraft.trim().toUpperCase();
    if (!cleaned) return;
    onJoinByCode(cleaned);
    setCodeDraft('');
    setShowJoinInput(false);
  };

  return (
    <div
      className="studio-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Minimal Header Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 24px',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 10,
              background: '#065F2A',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Video size={15} />
          </div>
          <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em' }}>OdinMeet</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="pill-btn"
            onClick={onOpenSearch}
            aria-label="Search Command Palette"
          >
            <Search size={14} />
            <span>Search</span>
            <kbd
              style={{
                fontSize: 11,
                padding: '1px 5px',
                borderRadius: 5,
                background: 'var(--bg-sage-soft)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              ⌘K
            </kbd>
          </button>

          <button type="button" className="pill-btn" onClick={onNewMeeting}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 9999,
                background: 'var(--online-dot)',
              }}
            />
            New Meeting
          </button>

          <button type="button" className="pill-btn" onClick={onScheduleMeeting}>
            <Calendar size={14} />
            Schedule
          </button>

          <button type="button" className="pill-btn" onClick={onNewGroup}>
            <Users size={14} />
            New Group
          </button>

          {showJoinInput ? (
            <form onSubmit={handleCodeSubmit} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input
                type="text"
                autoFocus
                value={codeDraft}
                onChange={(e) => setCodeDraft(e.target.value)}
                placeholder="ABCD-1234"
                aria-label="Enter meeting join code"
                style={{
                  width: 112,
                  padding: '6px 10px',
                  borderRadius: 9999,
                  border: '1px solid var(--border-strong)',
                  fontSize: 12.5,
                  outline: 'none',
                  textTransform: 'uppercase',
                }}
              />
              <button type="submit" className="pill-btn pill-btn-primary">
                Join
              </button>
              <button
                type="button"
                className="icon-circle-btn"
                style={{ width: 30, height: 30 }}
                onClick={() => setShowJoinInput(false)}
                aria-label="Cancel join code"
              >
                <X size={13} />
              </button>
            </form>
          ) : (
            <button type="button" className="pill-btn" onClick={() => setShowJoinInput(true)}>
              Join by Code
            </button>
          )}

          <button
            type="button"
            className="icon-circle-btn"
            onClick={onOpenSettings}
            aria-label="Settings"
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      {/* Main Centered Canvas */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '12px 20px 44px',
          gap: 18,
          maxWidth: 780,
          width: '100%',
          margin: '0 auto',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <h1
            style={{
              margin: 0,
              fontSize: 28,
              fontWeight: 700,
              letterSpacing: '-0.025em',
              color: 'var(--text-primary)',
            }}
          >
            Start a Studio Chat or Meeting
          </h1>
          <p
            style={{
              margin: '6px 0 0',
              fontSize: 13.5,
              color: 'var(--text-secondary)',
            }}
          >
            Spin the dial to focus a teammate, press ⌘K to search, or launch a live studio call.
          </p>
        </div>

        {/* Hero Spatial Dial */}
        <SpatialDial
          people={dialPeople}
          activeId={activePerson?.id}
          variant="hero"
          onInspect={(person, angle) => {
            setFocusedPerson(person);
            setDialAngle(angle);
          }}
          onSelect={(person) => {
            if (person.id === currentUser.id) {
              onOpenChat();
            } else {
              onOpenChat(person.id);
            }
          }}
          onOpenSearch={onOpenSearch}
          onAngleChange={setDialAngle}
        />

        {/* Focused Teammate Quick Action Card */}
        {activePerson && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              padding: '10px 14px 10px 12px',
              background: 'rgba(255, 255, 255, 0.92)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 16,
              boxShadow: 'var(--shadow-card)',
              minWidth: 320,
              maxWidth: 480,
              width: '100%',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <Avatar
                name={activePerson.display_name}
                avatarUrl={activePerson.avatar_url}
                size={38}
                online={activePerson.online}
              />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {activePerson.display_name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {activePresence} • Dial {dialAngle}°
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {activeUserObj && activeUserObj.id !== currentUser.id && (
                <>
                  <button
                    type="button"
                    className="icon-circle-btn"
                    style={{ width: 32, height: 32 }}
                    aria-label={`Audio call ${activeUserObj.display_name}`}
                    onClick={() => onStartDirectCall(activeUserObj, 'audio')}
                  >
                    <Phone size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-circle-btn"
                    style={{ width: 32, height: 32 }}
                    aria-label={`Video call ${activeUserObj.display_name}`}
                    onClick={() => onStartDirectCall(activeUserObj, 'video')}
                  >
                    <Video size={14} />
                  </button>
                </>
              )}
              <button
                type="button"
                className="pill-btn pill-btn-primary"
                onClick={() =>
                  activePerson.id === currentUser.id ? onOpenChat() : onOpenChat(activePerson.id)
                }
              >
                <MessageSquarePlus size={14} />
                Chat
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Unread Chats + Upcoming/Live Meetings Row */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 10,
            marginTop: 4,
          }}
        >
          <button
            type="button"
            className="pill-btn"
            onClick={() => setUnreadExpanded((v) => !v)}
            style={{
              background: 'rgba(255, 255, 255, 0.94)',
              padding: '8px 16px',
            }}
          >
            <span style={{ fontWeight: 600 }}>Unread Chats</span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 20,
                height: 20,
                padding: '0 6px',
                borderRadius: 9999,
                background: totalUnreadCount > 0 ? '#065F2A' : 'var(--bg-sage-soft)',
                color: totalUnreadCount > 0 ? '#ffffff' : 'var(--text-secondary)',
                fontSize: 11.5,
                fontWeight: 700,
              }}
            >
              {totalUnreadCount}
            </span>
            {unreadExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {visibleMeetings.length > 0 && (
            <button
              type="button"
              className="pill-btn"
              onClick={() => setMeetingsExpanded((v) => !v)}
              style={{
                background: 'rgba(255, 255, 255, 0.94)',
                padding: '8px 16px',
              }}
            >
              <Calendar size={14} />
              <span style={{ fontWeight: 600 }}>Studio Meetings</span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: 20,
                  height: 20,
                  padding: '0 6px',
                  borderRadius: 9999,
                  background: 'var(--bg-sage-soft)',
                  color: 'var(--text-secondary)',
                  fontSize: 11.5,
                  fontWeight: 700,
                }}
              >
                {visibleMeetings.length}
              </span>
              {meetingsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          )}
        </div>

        {unreadExpanded && (
          <div
            style={{
              width: '100%',
              maxWidth: 460,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {unreadConversations.length === 0 ? (
              <div
                style={{
                  padding: '14px 18px',
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.85)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  textAlign: 'center',
                }}
              >
                You are all caught up — no unread chats.
              </div>
            ) : (
              unreadConversations.map((entry) => {
                const c = entry.conversation;
                const title =
                  c.title ||
                  (c.kind === 'direct' || c.kind === 'dm' ? 'Direct Conversation' : 'Group Chat');
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenChat(undefined, c.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 14px',
                      borderRadius: 14,
                      border: '1px solid var(--border-subtle)',
                      background: '#ffffff',
                      boxShadow: 'var(--shadow-card)',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <Avatar name={title} size={36} online />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                          {title}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {c.kind === 'direct' || c.kind === 'dm' ? 'Direct Message' : 'Group Chat'}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        minWidth: 22,
                        height: 22,
                        padding: '0 7px',
                        borderRadius: 9999,
                        background: '#065F2A',
                        color: '#ffffff',
                        fontSize: 11.5,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {entry.unread_count}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {meetingsExpanded && visibleMeetings.length > 0 && (
          <div
            style={{
              width: '100%',
              maxWidth: 520,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {visibleMeetings.map((m) => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: 14,
                  border: '1px solid var(--border-subtle)',
                  background: '#ffffff',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                    {m.title}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Code: <strong>{m.join_code}</strong> • {m.status}
                    {m.scheduled_start_at
                      ? ` • ${new Date(m.scheduled_start_at).toLocaleString()}`
                      : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="icon-circle-btn"
                    style={{ width: 30, height: 30 }}
                    title="Download .ics invite"
                    onClick={() => onDownloadIcs(m)}
                    aria-label={`Download ICS for ${m.title}`}
                  >
                    <Download size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-circle-btn"
                    style={{ width: 30, height: 30 }}
                    title="Sync to connected calendar"
                    onClick={() => onSyncCalendar(m)}
                    aria-label={`Sync ${m.title} to calendar`}
                  >
                    <Calendar size={13} />
                  </button>
                  {m.host_id === currentUser.id && m.status === 'scheduled' && (
                    <button
                      type="button"
                      className="pill-btn"
                      style={{ padding: '5px 10px', fontSize: 11.5, color: 'var(--danger)' }}
                      onClick={() => onCancelMeeting(m)}
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    className="pill-btn pill-btn-primary"
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={() => onJoinMeeting(m.id)}
                  >
                    Join
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

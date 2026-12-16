import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Copy,
  Check,
  Download,
  ExternalLink,
  MessageSquare,
  Plus,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { FlyoutRadialRail, RadialNavId, StudioHeader } from './StudioChrome';
import { meetingsApi } from '../lib/api';
import { ConversationSummary, Meeting, PresenceStatus, UserProfile } from '../types/api';

type MeetingFilter = 'all' | 'hosted' | 'prep';

interface MeetingsViewProps {
  currentUser: UserProfile;
  users: UserProfile[];
  meetings: Meeting[];
  conversations: ConversationSummary[];
  myPresence: PresenceStatus;
  soundEnabled: boolean;
  onPresenceChange: (status: PresenceStatus) => void;
  onToggleSound: () => void;
  onLogout: () => void;
  onNewMeeting: () => void;
  onScheduleMeeting: () => void;
  onNewGroup: () => void;
  onJoinByCode: (code: string) => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onNavigateSection: (section: RadialNavId) => void;
  onJoinMeeting: (meetingId: string, mode?: 'audio' | 'video' | 'screen') => void;
  onCancelMeeting: (m: Meeting) => void;
  onDownloadIcs: (m: Meeting) => void;
  onSyncCalendar: (m: Meeting) => void;
  onOpenMeetingChat: (conversationId: string) => void;
  onMeetingsChanged: () => void;
}

function getMeetingStartMs(m: Meeting): number {
  const raw = m.scheduled_start_at || m.started_at || m.created_at;
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? Date.now() : ms;
}

function getDurationLabel(m: Meeting): string {
  if (m.scheduled_start_at && m.scheduled_end_at) {
    const mins = Math.max(
      15,
      Math.round(
        (new Date(m.scheduled_end_at).getTime() -
          new Date(m.scheduled_start_at).getTime()) /
          60000
      )
    );
    return `${mins}m`;
  }
  return '45m';
}

function formatDayAndTime(m: Meeting): string {
  const start = new Date(getMeetingStartMs(m));
  const now = new Date();
  const sameDay =
    start.getFullYear() === now.getFullYear() &&
    start.getMonth() === now.getMonth() &&
    start.getDate() === now.getDate();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    start.getFullYear() === tomorrow.getFullYear() &&
    start.getMonth() === tomorrow.getMonth() &&
    start.getDate() === tomorrow.getDate();

  const time = start.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  if (sameDay) return `Today, ${time}`;
  if (isTomorrow) return `Tomorrow, ${time}`;
  const weekday = start.toLocaleDateString([], { weekday: 'short' });
  return `${weekday}, ${time}`;
}

function formatBadgeTime(m: Meeting): string {
  if (m.status === 'live') return 'Live';
  const diffMs = getMeetingStartMs(m) - Date.now();
  const diffMins = Math.round(diffMs / 60000);
  if (diffMins <= 0) return 'Now';
  if (diffMins < 60) return `In ${diffMins}m`;
  if (diffMins < 12 * 60) {
    const hrs = Math.floor(diffMins / 60);
    const rem = diffMins % 60;
    return rem >= 15 ? `In ${hrs}h ${rem}m` : `In ${hrs}h`;
  }
  const start = new Date(getMeetingStartMs(m));
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (
    start.getFullYear() === tomorrow.getFullYear() &&
    start.getMonth() === tomorrow.getMonth() &&
    start.getDate() === tomorrow.getDate()
  ) {
    return 'Tomorrow';
  }
  return start.toLocaleDateString([], { weekday: 'short' });
}

export const MeetingsView: React.FC<MeetingsViewProps> = ({
  currentUser,
  users,
  meetings,
  conversations,
  myPresence,
  soundEnabled,
  onPresenceChange,
  onToggleSound,
  onLogout,
  onNewMeeting,
  onScheduleMeeting,
  onNewGroup,
  onJoinByCode,
  onOpenSettings,
  onOpenSearch,
  onNavigateSection,
  onJoinMeeting,
  onCancelMeeting,
  onDownloadIcs,
  onSyncCalendar,
  onOpenMeetingChat,
  onMeetingsChanged,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<MeetingFilter>('all');
  const [briefMeeting, setBriefMeeting] = useState<Meeting | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const notesStorageKey = `odinmeet_meeting_prep_${currentUser.id}`;
  const [prepNotesMap, setPrepNotesMap] = useState<Record<string, string>>(() => {
    try {
      const raw = window.localStorage.getItem(notesStorageKey);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [draftPrepNote, setDraftPrepNote] = useState('');
  const [savingPrep, setSavingPrep] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenSearch]);

  const userMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.id, u));
    map.set(currentUser.id, currentUser);
    return map;
  }, [users, currentUser]);

  const activeMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meetings
      .filter((m) => m.status !== 'ended' && m.status !== 'cancelled')
      .filter((m) => {
        if (filter === 'hosted' && m.host_id !== currentUser.id) return false;
        if (filter === 'prep') {
          const hasSavedPrep = Boolean(prepNotesMap[m.id]?.trim());
          const hasDesc = Boolean(m.description?.trim());
          if (hasSavedPrep || hasDesc) return false;
        }
        if (!q) return true;
        const hostName = (userMap.get(m.host_id)?.display_name || '').toLowerCase();
        return (
          m.title.toLowerCase().includes(q) ||
          m.join_code.toLowerCase().includes(q) ||
          hostName.includes(q) ||
          (m.description || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => getMeetingStartMs(a) - getMeetingStartMs(b));
  }, [meetings, filter, searchQuery, currentUser.id, prepNotesMap, userMap]);

  const { startingSoon, laterToday, thisWeek } = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const twoHoursMs = 2 * 60 * 60 * 1000;
    const soon: Meeting[] = [];
    const today: Meeting[] = [];
    const week: Meeting[] = [];

    for (const m of activeMeetings) {
      const startMs = getMeetingStartMs(m);
      const startDate = new Date(startMs);
      const diffMs = startMs - nowMs;
      const isToday =
        startDate.getFullYear() === now.getFullYear() &&
        startDate.getMonth() === now.getMonth() &&
        startDate.getDate() === now.getDate();

      if (m.status === 'live' || diffMs <= twoHoursMs) {
        soon.push(m);
      } else if (isToday) {
        today.push(m);
      } else {
        week.push(m);
      }
    }
    return { startingSoon: soon, laterToday: today, thisWeek: week };
  }, [activeMeetings]);

  const openBriefDrawer = (m: Meeting) => {
    setBriefMeeting(m);
    setDraftPrepNote(prepNotesMap[m.id] ?? m.description ?? '');
    setCopiedCode(false);
  };

  const handleSavePrepNotes = async () => {
    if (!briefMeeting) return;
    setSavingPrep(true);
    const trimmed = draftPrepNote.trim();
    const nextMap = { ...prepNotesMap, [briefMeeting.id]: trimmed };
    setPrepNotesMap(nextMap);
    try {
      window.localStorage.setItem(notesStorageKey, JSON.stringify(nextMap));
    } catch {
      // ignore storage errors
    }

    if (briefMeeting.host_id === currentUser.id) {
      try {
        const updated = await meetingsApi.update(briefMeeting.id, {
          description: trimmed || undefined,
        });
        setBriefMeeting(updated);
        onMeetingsChanged();
      } catch {
        // local prep note still persisted cleanly
      }
    }
    setSavingPrep(false);
  };

  const renderCard = (
    m: Meeting,
    variant: 'soon' | 'today' | 'week',
    index: number
  ) => {
    const host = userMap.get(m.host_id);
    const hostName = host?.display_name || 'OdinMeet Host';
    const hasNotes = Boolean(prepNotesMap[m.id]?.trim() || m.description?.trim());
    const extraCount = ((m.title.length + index) % 4) + 1;
    const samplePeers = [
      host,
      ...users.filter((u) => u.id !== m.host_id).slice(0, 2),
    ].filter(Boolean) as UserProfile[];

    return (
      <article
        key={m.id}
        className={`km-board-card ${variant === 'soon' ? 'starting-soon' : ''}`}
      >
        <div className="flex items-center justify-between gap-2 text-[11.5px]">
          <span className="km-muted truncate">
            {formatDayAndTime(m)} • {getDurationLabel(m)}
          </span>
          <span
            className="font-label text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
            style={
              variant === 'soon'
                ? { backgroundColor: 'var(--odin-yellow)', color: 'var(--odin-ink)' }
                : {
                    backgroundColor: 'var(--km-surface-container)',
                    color: 'var(--km-on-surface-variant)',
                    border: '1px solid var(--km-outline-variant)',
                  }
            }
          >
            {formatBadgeTime(m)}
          </span>
        </div>

        <div>
          <button
            type="button"
            onClick={() => openBriefDrawer(m)}
            className="text-left font-headline font-semibold text-[14.5px] leading-snug hover:underline focus:outline-none"
            style={{ color: 'var(--km-on-surface)' }}
          >
            {m.title}
          </button>
          <div className="text-[12px] km-muted mt-0.5 truncate">
            Host: {hostName} • {m.join_code}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center">
            <div className="flex -space-x-2">
              {samplePeers.slice(0, 3).map((peer) => (
                <div
                  key={peer.id}
                  className="rounded-full ring-2 ring-white dark:ring-[#1E2022]"
                >
                  <Avatar name={peer.display_name} avatarUrl={peer.avatar_url} size={24} />
                </div>
              ))}
            </div>
            <span className="ml-2 text-[11.5px] font-medium km-muted">
              +{extraCount}
            </span>
          </div>

          {variant === 'soon' ? (
            <button
              type="button"
              onClick={() => onJoinMeeting(m.id, 'video')}
              className="km-pill-primary text-[12px]"
              style={{ padding: '5px 12px' }}
            >
              Join Now
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openBriefDrawer(m)}
              className="km-pill-secondary text-[12px]"
              style={{ padding: '4px 12px' }}
            >
              {variant === 'week'
                ? 'Open Brief'
                : hasNotes
                  ? 'View Notes'
                  : 'Prep Agenda'}
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div id="app-root" className="km-studio-shell">
      <StudioHeader
        currentUser={currentUser}
        myPresence={myPresence}
        soundEnabled={soundEnabled}
        onPresenceChange={onPresenceChange}
        onToggleSound={onToggleSound}
        onLogout={onLogout}
        onNewMeeting={onNewMeeting}
        onNewGroup={onNewGroup}
        onJoinByCode={onJoinByCode}
        onOpenSettings={onOpenSettings}
        onGoHome={() => onNavigateSection('home')}
      />

      {/* Centered Global Search Pill */}
      <div className="km-global-search-wrap">
        <div className="km-global-search-pill">
          <span
            className="material-symbols-outlined text-[18px] km-muted shrink-0"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search upcoming meetings, hosts, or room codes..."
            aria-label="Search upcoming meetings, hosts, or room codes"
            className="km-global-search-input"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear meeting filter"
              className="km-muted hover:opacity-80"
            >
              <X size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSearch}
              title="Open global command search"
              className="km-kbd-chip"
            >
              ⌘K
            </button>
          )}
        </div>
      </div>

      {/* Rounded Outer Studio Frame */}
      <div className="km-studio-frame">
        <FlyoutRadialRail
          activeSection="meetings"
          onSelectSection={onNavigateSection}
        />

        <div className="km-meetings-body">
          {/* Header Row */}
          <div className="km-meetings-board-head">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1
                className="font-headline font-semibold text-[18px] m-0"
                style={{ color: 'var(--km-on-surface)' }}
              >
                Upcoming Meetings
              </h1>
              <span
                className="font-mono text-[12px] font-semibold px-2.5 py-0.5 rounded-full"
                style={{
                  backgroundColor: 'var(--odin-yellow)',
                  color: 'var(--odin-ink)',
                }}
              >
                {activeMeetings.length}
              </span>
              <button
                type="button"
                onClick={onScheduleMeeting}
                className="km-pill-secondary text-[12px]"
                style={{ padding: '4px 10px' }}
              >
                <Plus size={13} />
                <span>Schedule</span>
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={filter === 'all' ? 'km-pill-primary' : 'km-pill-secondary'}
              >
                All Meetings
              </button>
              <button
                type="button"
                onClick={() => setFilter('hosted')}
                className={filter === 'hosted' ? 'km-pill-primary' : 'km-pill-secondary'}
              >
                Hosted by Me
              </button>
              <button
                type="button"
                onClick={() => setFilter('prep')}
                className={filter === 'prep' ? 'km-pill-primary' : 'km-pill-secondary'}
              >
                Needs Prep
              </button>
            </div>
          </div>

          {/* 3-Column Time-Grouped Board */}
          <div className="km-meetings-columns">
            {/* Column 1: Starting Soon */}
            <section className="km-meetings-col" aria-label="Starting Soon">
              <div className="km-meetings-col-head">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: 'var(--odin-yellow)' }}
                    aria-hidden="true"
                  />
                  <h2
                    className="font-headline font-semibold text-[13.5px] m-0"
                    style={{ color: 'var(--km-on-surface)' }}
                  >
                    Starting Soon
                  </h2>
                </div>
                <span
                  className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--odin-yellow)',
                    color: 'var(--odin-ink)',
                  }}
                >
                  {startingSoon.length}
                </span>
              </div>

              {startingSoon.length === 0 ? (
                <div className="rounded-xl p-4 text-[12.5px] km-muted border border-dashed border-[var(--km-outline-variant)]">
                  No meetings starting within 2 hours.
                </div>
              ) : (
                startingSoon.map((m, i) => renderCard(m, 'soon', i))
              )}
            </section>

            {/* Column 2: Later Today */}
            <section className="km-meetings-col" aria-label="Later Today">
              <div className="km-meetings-col-head">
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-[16px] km-muted"
                    aria-hidden="true"
                  >
                    today
                  </span>
                  <h2
                    className="font-headline font-semibold text-[13.5px] m-0"
                    style={{ color: 'var(--km-on-surface)' }}
                  >
                    Later Today
                  </h2>
                </div>
                <span
                  className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--km-surface-container)',
                    color: 'var(--km-on-surface-variant)',
                    border: '1px solid var(--km-outline-variant)',
                  }}
                >
                  {laterToday.length}
                </span>
              </div>

              {laterToday.length === 0 ? (
                <div className="rounded-xl p-4 text-[12.5px] km-muted border border-dashed border-[var(--km-outline-variant)]">
                  Clear schedule for the rest of today.
                </div>
              ) : (
                laterToday.map((m, i) => renderCard(m, 'today', i))
              )}
            </section>

            {/* Column 3: This Week */}
            <section className="km-meetings-col" aria-label="This Week">
              <div className="km-meetings-col-head">
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-[16px] km-muted"
                    aria-hidden="true"
                  >
                    date_range
                  </span>
                  <h2
                    className="font-headline font-semibold text-[13.5px] m-0"
                    style={{ color: 'var(--km-on-surface)' }}
                  >
                    This Week
                  </h2>
                </div>
                <span
                  className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--km-surface-container)',
                    color: 'var(--km-on-surface-variant)',
                    border: '1px solid var(--km-outline-variant)',
                  }}
                >
                  {thisWeek.length}
                </span>
              </div>

              {thisWeek.length === 0 ? (
                <div className="rounded-xl p-4 text-[12.5px] km-muted border border-dashed border-[var(--km-outline-variant)]">
                  No upcoming meetings scheduled later this week.
                </div>
              ) : (
                thisWeek.map((m, i) => renderCard(m, 'week', i))
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Meeting Brief / Prep Agenda Drawer Modal */}
      {briefMeeting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Meeting brief and agenda"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBriefMeeting(null);
          }}
        >
          <div className="km-popover w-full max-w-lg rounded-2xl p-5 shadow-2xl flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: 'var(--odin-yellow)',
                      color: 'var(--odin-ink)',
                    }}
                  >
                    {briefMeeting.status.toUpperCase()}
                  </span>
                  <span className="text-[12px] km-muted">
                    {formatDayAndTime(briefMeeting)} • {getDurationLabel(briefMeeting)}
                  </span>
                </div>
                <h3 className="font-headline text-[18px] font-semibold mt-1.5 mb-0.5">
                  {briefMeeting.title}
                </h3>
                <div className="text-[12.5px] km-muted">
                  Host: {userMap.get(briefMeeting.host_id)?.display_name || 'OdinMeet Host'} • Code:{' '}
                  <span className="font-mono font-semibold">{briefMeeting.join_code}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBriefMeeting(null)}
                aria-label="Close brief"
                className="km-icon-btn-sm"
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold">
                Agenda & Prep Notes
              </label>
              <textarea
                value={draftPrepNote}
                onChange={(e) => setDraftPrepNote(e.target.value)}
                rows={4}
                placeholder="Add talking points, links, or prep agenda for this session..."
                className="km-input w-full rounded-xl p-3 text-[13px] resize-y"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingPrep}
                  onClick={() => void handleSavePrepNotes()}
                  className="km-pill-secondary text-[12px]"
                >
                  {savingPrep ? 'Saving…' : 'Save Agenda Notes'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--km-outline-variant)]">
              <button
                type="button"
                onClick={() => {
                  const m = briefMeeting;
                  setBriefMeeting(null);
                  onJoinMeeting(m.id, 'video');
                }}
                className="km-pill-primary"
              >
                <Video size={14} />
                <span>Join Meeting</span>
              </button>

              {(() => {
                const linkedConv = conversations.find(
                  (c) => c.conversation.meeting_id === briefMeeting.id
                );
                if (!linkedConv) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setBriefMeeting(null);
                      onOpenMeetingChat(linkedConv.conversation.id);
                    }}
                    className="km-pill-secondary"
                  >
                    <MessageSquare size={14} />
                    <span>Open Chat</span>
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(briefMeeting.join_code);
                  setCopiedCode(true);
                  window.setTimeout(() => setCopiedCode(false), 1800);
                }}
                className="km-pill-secondary"
              >
                {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedCode ? 'Copied Code' : 'Copy Code'}</span>
              </button>

              <button
                type="button"
                onClick={() => onDownloadIcs(briefMeeting)}
                className="km-pill-secondary"
              >
                <Download size={14} />
                <span>.ICS</span>
              </button>

              <button
                type="button"
                onClick={() => onSyncCalendar(briefMeeting)}
                className="km-pill-secondary"
              >
                <CalendarPlus size={14} />
                <span>Sync</span>
              </button>

              <a
                href={`/join/${encodeURIComponent(briefMeeting.join_code)}`}
                target="_blank"
                rel="noreferrer"
                className="km-pill-secondary"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} />
                <span>Guest Link</span>
              </a>

              {briefMeeting.host_id === currentUser.id && (
                <button
                  type="button"
                  onClick={() => {
                    const m = briefMeeting;
                    setBriefMeeting(null);
                    onCancelMeeting(m);
                  }}
                  className="km-pill-secondary"
                  style={{ color: '#BA1A1A' }}
                >
                  <Trash2 size={14} />
                  <span>Cancel</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Video,
  X,
} from 'lucide-react';
import {
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  expandMeetingsForMonth,
  toLocalDayKey,
  type CalendarMeetingInstance,
} from '../lib/calendarLinks';
import type {
  CalendarConnection,
  Meeting,
  PresenceStatus,
  UserProfile,
} from '../types/api';
import { FlyoutRadialRail, type RadialNavId, StudioHeader } from './StudioChrome';

interface CalendarViewProps {
  currentUser: UserProfile;
  meetings: Meeting[];
  calendarConnections: CalendarConnection[];
  presenceMap?: Record<string, PresenceStatus | string>;
  myPresence: PresenceStatus;
  soundEnabled: boolean;
  onPresenceChange: (status: PresenceStatus) => void;
  onToggleSound: () => void;
  onLogout: () => void;
  onNewMeeting: () => void;
  onScheduleOnDate: (date: Date) => void;
  onNewGroup: () => void;
  onJoinByCode: (code: string) => void;
  onOpenSettings: () => void;
  onOpenCalendarIntegrations: () => void;
  onOpenSearch: () => void;
  onNavigateSection: (section: RadialNavId) => void;
  onJoinMeeting: (meetingId: string, mode?: 'audio' | 'video') => void;
  onDownloadIcs: (meeting: Meeting) => void;
  onSyncCalendar: (meeting: Meeting) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const CalendarView: React.FC<CalendarViewProps> = ({
  currentUser,
  meetings,
  calendarConnections,
  myPresence,
  soundEnabled,
  onPresenceChange,
  onToggleSound,
  onLogout,
  onNewMeeting,
  onScheduleOnDate,
  onNewGroup,
  onJoinByCode,
  onOpenSettings,
  onOpenCalendarIntegrations,
  onOpenSearch,
  onNavigateSection,
  onJoinMeeting,
  onDownloadIcs,
  onSyncCalendar,
}) => {
  const [cursorDate, setCursorDate] = useState<Date>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => toLocalDayKey(new Date()));
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();
  const todayKey = toLocalDayKey(new Date());

  const monthTitle = cursorDate.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const filteredMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.join_code.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q)
    );
  }, [meetings, searchQuery]);

  const monthInstances = useMemo(
    () => expandMeetingsForMonth(filteredMeetings, year, month),
    [filteredMeetings, year, month]
  );

  const instancesByDay = useMemo(() => {
    const map = new Map<string, CalendarMeetingInstance[]>();
    for (const inst of monthInstances) {
      const list = map.get(inst.dayKey) || [];
      list.push(inst);
      map.set(inst.dayKey, list);
    }
    return map;
  }, [monthInstances]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(year, month, 1).getDay();
    const start = new Date(year, month, 1 - firstWeekday);
    const cells: Array<{ date: Date; dayKey: string; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      cells.push({
        date: d,
        dayKey: toLocalDayKey(d),
        inMonth: d.getMonth() === month,
      });
    }
    return cells;
  }, [year, month]);

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedDayKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 10, 0, 0);
  }, [selectedDayKey]);

  const selectedInstances = instancesByDay.get(selectedDayKey) || [];

  const handleCopyCode = async (meeting: Meeting) => {
    try {
      await navigator.clipboard.writeText(meeting.join_code);
      setCopiedId(meeting.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard restriction
    }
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
            className="material-symbols-outlined km-muted"
            style={{ fontSize: 18, flexShrink: 0 }}
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter calendar events by meeting title or code..."
            aria-label="Filter calendar events"
            className="km-global-search-input"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear filter"
              className="km-clear-search-btn"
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
          activeSection="calendar"
          onSelectSection={onNavigateSection}
        />

        <div
          className="km-meetings-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 14, overflow: 'hidden' }}
        >
          {/* Top Calendar Bar */}
          <div
            className="km-meetings-board-head"
            style={{ flexWrap: 'wrap', gap: 10 }}
          >
            <div className="km-meetings-head-left" style={{ flexWrap: 'wrap' }}>
              <CalendarIcon size={20} style={{ color: 'var(--odin-yellow)' }} />
              <h1>Calendar</h1>
              <span className="km-badge-yellow">{monthInstances.length}</span>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 4 }}>
                <button
                  type="button"
                  className="km-icon-btn-sm"
                  aria-label="Previous month"
                  onClick={() => setCursorDate(new Date(year, month - 1, 1))}
                >
                  <ChevronLeft size={15} />
                </button>
                <span
                  style={{
                    fontFamily: 'Outfit, sans-serif',
                    fontSize: 15,
                    fontWeight: 600,
                    minWidth: 132,
                    textAlign: 'center',
                  }}
                >
                  {monthTitle}
                </span>
                <button
                  type="button"
                  className="km-icon-btn-sm"
                  aria-label="Next month"
                  onClick={() => setCursorDate(new Date(year, month + 1, 1))}
                >
                  <ChevronRight size={15} />
                </button>
                <button
                  type="button"
                  className="km-pill-secondary"
                  style={{ fontSize: 11.5, padding: '4px 10px', marginLeft: 4 }}
                  onClick={() => {
                    const now = new Date();
                    setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelectedDayKey(toLocalDayKey(now));
                  }}
                >
                  Today
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {calendarConnections.length > 0 ? (
                <button
                  type="button"
                  onClick={onOpenCalendarIntegrations}
                  className="km-pill-secondary"
                  style={{
                    fontSize: 11.5,
                    padding: '5px 11px',
                    borderColor: 'var(--odin-yellow)',
                  }}
                  title="Manage connected Google or Outlook calendars"
                >
                  <RefreshCw size={12} style={{ color: 'var(--odin-yellow)' }} />
                  <span>
                    Connected:{' '}
                    {calendarConnections.map((c) => c.provider).join(', ')}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCalendarIntegrations}
                  className="km-pill-secondary"
                  style={{ fontSize: 11.5, padding: '5px 11px' }}
                  title="Connect Google Calendar or Microsoft Outlook for 1-click auto-sync"
                >
                  <CalendarPlus size={13} />
                  <span>Connect Google / Outlook</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onScheduleOnDate(selectedDateObj)}
                className="km-pill-primary"
                style={{ fontSize: 12, padding: '6px 13px' }}
              >
                <Plus size={13} />
                <span>Schedule Meeting</span>
              </button>
            </div>
          </div>

          {/* Main Split: Month Grid + Selected Day Agenda */}
          <div className="km-calendar-split">
            {/* Monthly Calendar Grid */}
            <div
              style={{
                borderRadius: 16,
                border: '1px solid var(--km-outline-variant)',
                backgroundColor: 'var(--km-surface-container-lowest)',
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  gap: 6,
                  textAlign: 'center',
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--km-on-surface-variant)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  paddingBottom: 2,
                }}
              >
                {WEEKDAYS.map((day) => (
                  <div key={day}>{day}</div>
                ))}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  gap: 6,
                  flex: 1,
                }}
              >
                {calendarCells.map((cell) => {
                  const list = instancesByDay.get(cell.dayKey) || [];
                  const isToday = cell.dayKey === todayKey;
                  const isSelected = cell.dayKey === selectedDayKey;
                  return (
                    <div
                      key={cell.dayKey}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedDayKey(cell.dayKey)}
                      onDoubleClick={() => onScheduleOnDate(cell.date)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedDayKey(cell.dayKey);
                        }
                      }}
                      style={{
                        minHeight: 78,
                        borderRadius: 11,
                        padding: 6,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        border: isSelected
                          ? '1.5px solid var(--odin-yellow)'
                          : isToday
                            ? '1.5px solid rgba(209, 176, 90, 0.55)'
                            : '1px solid var(--km-outline-variant)',
                        backgroundColor: isSelected
                          ? 'rgba(209, 176, 90, 0.14)'
                          : cell.inMonth
                            ? 'var(--km-surface-container-low)'
                            : 'transparent',
                        opacity: cell.inMonth ? 1 : 0.48,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 4,
                        }}
                      >
                        <span
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 9999,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11.5,
                            fontWeight: isToday || isSelected ? 700 : 500,
                            backgroundColor: isToday ? 'var(--odin-yellow)' : 'transparent',
                            color: isToday ? '#0C181F' : 'var(--km-on-surface)',
                          }}
                        >
                          {cell.date.getDate()}
                        </span>

                        <button
                          type="button"
                          title={`Schedule meeting on ${cell.date.toLocaleDateString()}`}
                          aria-label={`Schedule meeting on ${cell.date.toLocaleDateString()}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDayKey(cell.dayKey);
                            onScheduleOnDate(cell.date);
                          }}
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 9999,
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--km-on-surface-variant)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          <Plus size={12} />
                        </button>
                      </div>

                      <div style={{ display: 'grid', gap: 2, overflow: 'hidden' }}>
                        {list.slice(0, 2).map((inst, idx) => (
                          <div
                            key={`${inst.meeting.id}-${idx}`}
                            title={`${inst.start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} — ${inst.meeting.title}`}
                            style={{
                              fontSize: 10.5,
                              fontWeight: 600,
                              padding: '2px 5px',
                              borderRadius: 6,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              backgroundColor:
                                inst.meeting.status === 'live'
                                  ? 'rgba(21, 128, 61, 0.2)'
                                  : 'rgba(209, 176, 90, 0.24)',
                              color:
                                inst.meeting.status === 'live'
                                  ? '#15803D'
                                  : 'var(--km-on-surface)',
                            }}
                          >
                            {inst.start.toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            {inst.meeting.title}
                          </div>
                        ))}
                        {list.length > 2 && (
                          <div style={{ fontSize: 10, color: 'var(--km-on-surface-variant)', paddingLeft: 3 }}>
                            +{list.length - 2} more
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Day Agenda & Add-to-Calendar Actions */}
            <aside
              style={{
                borderRadius: 16,
                border: '1px solid var(--km-outline-variant)',
                backgroundColor: 'var(--km-surface-container-lowest)',
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                minWidth: 0,
              }}
              aria-label="Selected day agenda"
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  paddingBottom: 8,
                  borderBottom: '1px solid var(--km-outline-variant)',
                }}
              >
                <div>
                  <div
                    style={{
                      fontFamily: 'Outfit, sans-serif',
                      fontSize: 15,
                      fontWeight: 600,
                    }}
                  >
                    {selectedDateObj.toLocaleDateString(undefined, {
                      weekday: 'long',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </div>
                  <div className="km-muted" style={{ fontSize: 11.5 }}>
                    {selectedInstances.length === 0
                      ? 'No meetings scheduled'
                      : `${selectedInstances.length} meeting${selectedInstances.length === 1 ? '' : 's'}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onScheduleOnDate(selectedDateObj)}
                  className="km-pill-secondary"
                  style={{ fontSize: 11.5, padding: '5px 10px' }}
                >
                  <Plus size={12} />
                  <span>Add</span>
                </button>
              </div>

              <div style={{ display: 'grid', gap: 10, overflowY: 'auto', flex: 1 }}>
                {selectedInstances.length === 0 ? (
                  <div
                    className="km-muted"
                    style={{
                      padding: '24px 12px',
                      textAlign: 'center',
                      fontSize: 12.5,
                      borderRadius: 12,
                      border: '1px dashed var(--km-outline-variant)',
                    }}
                  >
                    No meetings on this day yet. Click <strong>Add</strong> to schedule one and add it to your calendar.
                  </div>
                ) : (
                  selectedInstances.map((inst, idx) => {
                    const m = inst.meeting;
                    const timeRange = `${inst.start.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })} – ${inst.end.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`;
                    return (
                      <div
                        key={`${m.id}-${idx}`}
                        style={{
                          borderRadius: 14,
                          border: '1px solid var(--km-outline-variant)',
                          backgroundColor: 'var(--km-surface-container-low)',
                          padding: 12,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{m.title}</div>
                            <div
                              className="km-muted"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 11.5,
                                marginTop: 2,
                              }}
                            >
                              <Clock size={11} />
                              <span>{timeRange}</span>
                              {inst.isRecurringOccurrence && <span>• Recurring</span>}
                            </div>
                          </div>

                          <span className="km-badge-yellow" style={{ fontSize: 10 }}>
                            {m.status === 'live' ? 'Live' : m.join_code}
                          </span>
                        </div>

                        {m.description && (
                          <div className="km-muted" style={{ fontSize: 11.5, lineHeight: 1.4 }}>
                            {m.description}
                          </div>
                        )}

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => onJoinMeeting(m.id, 'video')}
                            className="km-pill-primary"
                            style={{ fontSize: 11.5, padding: '5px 10px' }}
                          >
                            <Video size={12} />
                            <span>Join</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyCode(m)}
                            className="km-pill-secondary"
                            style={{ fontSize: 11.5, padding: '5px 9px' }}
                          >
                            {copiedId === m.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedId === m.id ? 'Copied' : m.join_code}</span>
                          </button>

                          <a
                            href={buildGoogleCalendarUrl(m)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="km-pill-secondary"
                            style={{ fontSize: 11.5, padding: '5px 9px', textDecoration: 'none' }}
                            title="Add this meeting to Google Calendar"
                          >
                            <ExternalLink size={12} />
                            <span>Google Cal</span>
                          </a>

                          <a
                            href={buildOutlookCalendarUrl(m)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="km-pill-secondary"
                            style={{ fontSize: 11.5, padding: '5px 9px', textDecoration: 'none' }}
                            title="Add this meeting to Outlook Calendar"
                          >
                            <ExternalLink size={12} />
                            <span>Outlook</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => onDownloadIcs(m)}
                            className="km-pill-secondary"
                            style={{ fontSize: 11.5, padding: '5px 9px' }}
                            title="Download .ics invite (Apple Calendar, Outlook Desktop, etc.)"
                          >
                            <Download size={12} />
                            <span>.ICS</span>
                          </button>

                          {calendarConnections.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onSyncCalendar(m)}
                              className="km-pill-secondary"
                              style={{
                                fontSize: 11.5,
                                padding: '5px 9px',
                                borderColor: 'var(--odin-yellow)',
                              }}
                              title="Push directly to your connected Google/Outlook calendar"
                            >
                              <CalendarPlus size={12} />
                              <span>Sync</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
};

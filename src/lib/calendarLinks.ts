import type { Meeting } from '../types/api';

function toGoogleUtcStamp(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

export function getMeetingWindow(meeting: Meeting): { start: Date; end: Date } {
  const startRaw = meeting.scheduled_start_at || meeting.created_at;
  const parsedStart = new Date(startRaw);
  const start = Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart;

  const parsedEnd = meeting.scheduled_end_at ? new Date(meeting.scheduled_end_at) : null;
  const end =
    parsedEnd && !Number.isNaN(parsedEnd.getTime()) && parsedEnd.getTime() > start.getTime()
      ? parsedEnd
      : new Date(start.getTime() + 60 * 60 * 1000);

  return { start, end };
}

export function buildMeetingJoinUrl(meeting: Meeting): string {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/join/${encodeURIComponent(meeting.join_code)}`;
  }
  return `/join/${encodeURIComponent(meeting.join_code)}`;
}

export function buildGoogleCalendarUrl(meeting: Meeting): string {
  const { start, end } = getMeetingWindow(meeting);
  const joinUrl = buildMeetingJoinUrl(meeting);
  const detailsParts = [
    meeting.description?.trim(),
    `Join OdinMeet: ${joinUrl}`,
    `Meeting Code: ${meeting.join_code}`,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: meeting.title || 'OdinMeet Meeting',
    dates: `${toGoogleUtcStamp(start)}/${toGoogleUtcStamp(end)}`,
    details: detailsParts.join('\n\n'),
    location: joinUrl,
  });
  if (meeting.timezone) {
    params.set('ctz', meeting.timezone);
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildOutlookCalendarUrl(meeting: Meeting): string {
  const { start, end } = getMeetingWindow(meeting);
  const joinUrl = buildMeetingJoinUrl(meeting);
  const bodyParts = [
    meeting.description?.trim(),
    `Join OdinMeet: ${joinUrl}`,
    `Meeting Code: ${meeting.join_code}`,
  ].filter(Boolean);

  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: meeting.title || 'OdinMeet Meeting',
    startdt: start.toISOString(),
    enddt: end.toISOString(),
    body: bodyParts.join('\n\n'),
    location: joinUrl,
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

export function toLocalDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface CalendarMeetingInstance {
  meeting: Meeting;
  start: Date;
  end: Date;
  dayKey: string;
  isRecurringOccurrence: boolean;
}

/** Projects active/scheduled meetings (and basic RRULE recurrences) into a visible month window. */
export function expandMeetingsForMonth(
  meetings: Meeting[],
  year: number,
  monthIndex: number
): CalendarMeetingInstance[] {
  const gridStart = new Date(year, monthIndex, 1 - new Date(year, monthIndex, 1).getDay());
  gridStart.setHours(0, 0, 0, 0);
  const gridEnd = new Date(gridStart);
  gridEnd.setDate(gridEnd.getDate() + 42);

  const results: CalendarMeetingInstance[] = [];

  for (const m of meetings) {
    if (m.status === 'cancelled' || m.status === 'ended') continue;
    const { start, end } = getMeetingWindow(m);
    const durationMs = Math.max(15 * 60 * 1000, end.getTime() - start.getTime());

    if (m.meeting_type === 'recurring' && m.rrule) {
      const upper = m.rrule.toUpperCase();
      const countMatch = upper.match(/COUNT=(\d+)/);
      const maxCount = countMatch ? Math.min(30, Math.max(1, Number(countMatch[1]))) : 12;
      const stepKind = upper.includes('FREQ=DAILY')
        ? 'daily'
        : upper.includes('FREQ=MONTHLY')
          ? 'monthly'
          : 'weekly';

      for (let i = 0; i < maxCount; i += 1) {
        const occStart = new Date(start);
        if (stepKind === 'daily') occStart.setDate(start.getDate() + i);
        else if (stepKind === 'monthly') occStart.setMonth(start.getMonth() + i);
        else occStart.setDate(start.getDate() + i * 7);

        if (occStart >= gridStart && occStart < gridEnd) {
          results.push({
            meeting: m,
            start: occStart,
            end: new Date(occStart.getTime() + durationMs),
            dayKey: toLocalDayKey(occStart),
            isRecurringOccurrence: i > 0,
          });
        }
      }
    } else if (start >= gridStart && start < gridEnd) {
      results.push({
        meeting: m,
        start,
        end,
        dayKey: toLocalDayKey(start),
        isRecurringOccurrence: false,
      });
    }
  }

  results.sort((a, b) => a.start.getTime() - b.start.getTime());
  return results;
}

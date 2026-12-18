import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Phone, PhoneOff, Video, X } from 'lucide-react';
import {
  ApiError,
  authApi,
  bootstrapSession,
  calendarApi,
  callsApi,
  conversationsApi,
  meetingsApi,
  onSessionExpired,
  usersApi,
  workspacesApi,
} from './lib/api';
import { detentAudio } from './lib/audio';
import { buildGoogleCalendarUrl, buildOutlookCalendarUrl } from './lib/calendarLinks';
import {
  isAuthRouteKind,
  navigatePath,
  parsePathname,
  type ParsedAppRoute,
} from './lib/router';
import { connectWebSocket, unwrapRealtimeEvent, type WsSubscription } from './lib/ws';
import type {
  CalendarConnection,
  CallInvite,
  ConversationSummary,
  ExternalCalendarProvider,
  JoinMeetingResponse,
  Meeting,
  MeetingType,
  PresenceStatus,
  UserProfile,
  WorkspaceWithRole,
} from './types/api';
import { AuthView } from './components/AuthView';
import { CalendarView } from './components/CalendarView';
import { ChatView } from './components/ChatView';
import { CommandPalette } from './components/CommandPalette';
import {
  FluidDateTimePicker,
  addMinutesLocal,
  formatToLocalInput,
} from './components/FluidDateTimePicker';
import { HomeHub } from './components/HomeHub';
import { MeetingPreJoin } from './components/MeetingPreJoin';
import { MeetingRoom } from './components/MeetingRoom';
import { MeetingsView } from './components/MeetingsView';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { StudioNotesModal } from './components/StudioNotesModal';
import type { RadialNavId } from './components/StudioChrome';

const isEphemeralGuestEmail = (email?: string | null) =>
  /^guest\+.*@guest\.odinmeet\.local$/i.test(email || '') ||
  /@deleted\.odinmeet\.local$/i.test(email || '');

type AppView = 'hub' | 'chat' | 'meetings' | 'calendar' | 'meeting';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [view, setView] = useState<AppView>('hub');

  // Studio data
  const [workspaces, setWorkspaces] = useState<WorkspaceWithRole[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [calendarConnections, setCalendarConnections] = useState<CalendarConnection[]>([]);
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceStatus | string>>({});
  const [myPresence, setMyPresence] = useState<PresenceStatus>('free');

  // Active contexts
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeJoinData, setActiveJoinData] = useState<JoinMeetingResponse | null>(null);
  const [meetingInitialMode, setMeetingInitialMode] = useState<'audio' | 'video' | 'screen'>('video');
  const [meetingInitialMic, setMeetingInitialMic] = useState(true);
  const [meetingInitialCam, setMeetingInitialCam] = useState(true);
  const [pendingPreJoin, setPendingPreJoin] = useState<{
    meeting: Meeting;
    mode: 'audio' | 'video' | 'screen';
    guestName?: string;
    guestPassword?: string;
  } | null>(null);
  const [preJoining, setPreJoining] = useState(false);
  const [preJoinError, setPreJoinError] = useState<string | null>(null);

  // Incoming / Outgoing 1:1 Call Invite
  const [activeCall, setActiveCall] = useState<CallInvite | null>(null);

  // Modals & Popovers
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('profile');
  const [notesOpen, setNotesOpen] = useState(false);
  const [newMeetingOpen, setNewMeetingOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [globalInfo, setGlobalInfo] = useState<string | null>(null);
  const [lastScheduledMeeting, setLastScheduledMeeting] = useState<Meeting | null>(null);
  const [autoSyncToCalendar, setAutoSyncToCalendar] = useState(true);

  // Dialog form state
  const [newMeetingTitle, setNewMeetingTitle] = useState('');
  const [newMeetingDescription, setNewMeetingDescription] = useState('');
  const [newMeetingType, setNewMeetingType] = useState<MeetingType>('instant');
  const [newMeetingStart, setNewMeetingStart] = useState('');
  const [newMeetingDurationMins, setNewMeetingDurationMins] = useState<number>(10);
  const [newMeetingEnd, setNewMeetingEnd] = useState('');
  const [newMeetingRrule, setNewMeetingRrule] = useState('');
  const [newMeetingInvitees, setNewMeetingInvitees] = useState('');
  const [newMeetingPassword, setNewMeetingPassword] = useState('');
  const [newMeetingWaitingRoom, setNewMeetingWaitingRoom] = useState(true);
  const [newMeetingMuteOnEntry, setNewMeetingMuteOnEntry] = useState(false);
  const [newMeetingAllowGuest, setNewMeetingAllowGuest] = useState(true);
  const [showMeetingOptions, setShowMeetingOptions] = useState(false);
  const [creatingMeeting, setCreatingMeeting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);

  const globalWsRef = useRef<WsSubscription | null>(null);
  const usersRef = useRef<UserProfile[]>([]);
  const myPresenceRef = useRef<PresenceStatus>('free');
  const initialRouteRef = useRef<ParsedAppRoute>(
    typeof window !== 'undefined'
      ? parsePathname(window.location.pathname, window.location.search)
      : { kind: 'home' }
  );
  const postLoginRouteRef = useRef<ParsedAppRoute | null>(null);
  const popstateSyncRef = useRef(false);
  const userRef = useRef<UserProfile | null>(null);
  const pendingPreJoinRef = useRef<typeof pendingPreJoin>(null);
  const activeJoinDataRef = useRef<JoinMeetingResponse | null>(null);
  const handleJoinMeetingRef = useRef<
    ((
      meetingId: string,
      mode?: 'audio' | 'video' | 'screen',
      skipPreJoin?: boolean,
      preloadedMeeting?: Meeting
    ) => Promise<void>) | null
  >(null);
  const handleJoinByCodeRef = useRef<((code: string) => Promise<void>) | null>(null);

  usersRef.current = users;
  myPresenceRef.current = myPresence;
  userRef.current = user;
  pendingPreJoinRef.current = pendingPreJoin;
  activeJoinDataRef.current = activeJoinData;

  const initialJoinCode =
    initialRouteRef.current.kind === 'join' ? initialRouteRef.current.code : undefined;

  const loadStudioData = useCallback(async (me: UserProfile) => {
    const [wsList, userList, convList, recentConvs, meetingList, recentMeetings, calConns] =
      await Promise.all([
        workspacesApi.list().catch(() => [] as WorkspaceWithRole[]),
        usersApi.search('').catch(() => [] as UserProfile[]),
        conversationsApi.list().catch(() => [] as ConversationSummary[]),
        conversationsApi.recent(20).catch(() => [] as ConversationSummary[]),
        meetingsApi.list().catch(() => [] as Meeting[]),
        meetingsApi.recent(15).catch(() => [] as Meeting[]),
        calendarApi.connections().catch(() => [] as CalendarConnection[]),
      ]);

    setCalendarConnections(calConns);

    setWorkspaces(wsList);
    const defaultWs = wsList.find((w) => w.role !== 'guest') || wsList[0];
    setActiveWorkspaceId((prev) => prev || defaultWs?.workspace.id || null);

    const userMap = new Map<string, UserProfile>();
    userMap.set(me.id, me);
    userList.forEach((u) => {
      if (!isEphemeralGuestEmail(u.email)) {
        userMap.set(u.id, u);
      }
    });
    const mergedUsers = Array.from(userMap.values());
    setUsers(mergedUsers);

    const savedManual =
      typeof window !== 'undefined'
        ? (window.localStorage.getItem(`odinmeet_manual_presence_${me.id}`) as PresenceStatus | null)
        : null;
    const initialMyStatus: PresenceStatus = savedManual || 'free';
    setMyPresence(initialMyStatus);
    myPresenceRef.current = initialMyStatus;

    const batchPresences = await usersApi
      .getPresenceBatch(mergedUsers.map((u) => u.id))
      .catch(() => []);
    setPresenceMap((prev) => {
      const next = { ...prev };
      for (const p of batchPresences) {
        next[p.user_id] = p.status;
      }
      next[me.id] = initialMyStatus;
      return next;
    });

    if (savedManual) {
      void usersApi.setMyPresence(savedManual).catch(() => {});
    }

    const convMap = new Map<string, ConversationSummary>();
    convList.forEach((c) => convMap.set(c.conversation.id, c));
    recentConvs.forEach((c) => {
      if (!convMap.has(c.conversation.id)) convMap.set(c.conversation.id, c);
    });
    setConversations(Array.from(convMap.values()));

    const mMap = new Map<string, Meeting>();
    meetingList.forEach((m) => mMap.set(m.id, m));
    recentMeetings.forEach((m) => {
      if (!mMap.has(m.id)) mMap.set(m.id, m);
    });
    setMeetings(Array.from(mMap.values()));

    // Handle calendar OAuth callback if returning from Google/Microsoft
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    if (path.includes('/calendar/callback') && params.get('code') && params.get('state')) {
      const provider = (window.sessionStorage.getItem('odinmeet_calendar_provider') ||
        'google') as ExternalCalendarProvider;
      const redirectUri = `${window.location.origin}/calendar/callback`;
      calendarApi
        .callback(provider, {
          code: params.get('code')!,
          state: params.get('state')!,
          redirect_uri: redirectUri,
        })
        .then((conn) => {
          setCalendarConnections((prev) => [
            conn,
            ...prev.filter((c) => c.provider !== conn.provider),
          ]);
          setGlobalInfo(`${provider} calendar connected.`);
          window.sessionStorage.removeItem('odinmeet_calendar_provider');
          window.history.replaceState({}, '', '/calendar');
          setView('calendar');
        })
        .catch((err) => {
          setGlobalError(err instanceof ApiError ? err.message : 'Calendar OAuth callback failed.');
        });
    }
  }, []);

  // Boot: restore persistent 3-day session (access token + refresh token fallback)
  useEffect(() => {
    let active = true;
    const unsubscribe = onSessionExpired(() => {
      if (!active) return;
      // Do not boot an unauthenticated guest out of an active meeting or pre-join screen.
      if (!userRef.current && (activeJoinDataRef.current || pendingPreJoinRef.current)) {
        return;
      }
      setUser(null);
      setActiveJoinData(null);
      setPendingPreJoin(null);
      setActiveConversationId(null);
      setActiveCall(null);
      setView('hub');
      navigatePath('/login', true);
    });

    const applyInitialRoute = async (route: ParsedAppRoute) => {
      if (route.kind === 'chats') {
        setActiveConversationId(route.conversationId || null);
        setView('chat');
      } else if (route.kind === 'calendar') {
        setView('calendar');
      } else if (route.kind === 'meetings') {
        if (route.meetingId) {
          await handleJoinMeetingRef.current?.(route.meetingId, 'video');
        } else {
          setView('meetings');
        }
      } else if (route.kind === 'join' && route.code) {
        await handleJoinByCodeRef.current?.(route.code);
      } else if (route.kind === 'home' || isAuthRouteKind(route.kind)) {
        setView('hub');
        if (isAuthRouteKind(route.kind)) {
          navigatePath('/', true);
        }
      }
    };

    const boot = async () => {
      try {
        const me = await bootstrapSession();
        if (me && active) {
          setUser(me);
          await loadStudioData(me);
          if (active) {
            await applyInitialRoute(initialRouteRef.current);
          }
        } else if (active) {
          const initial = initialRouteRef.current;
          if (!isAuthRouteKind(initial.kind) && initial.kind !== 'calendar-callback') {
            if (
              initial.kind === 'chats' ||
              initial.kind === 'meetings' ||
              initial.kind === 'calendar'
            ) {
              postLoginRouteRef.current = initial;
            }
            navigatePath('/login', true);
          }
        }
      } catch {
        if (active) {
          const initial = initialRouteRef.current;
          if (!isAuthRouteKind(initial.kind) && initial.kind !== 'calendar-callback') {
            if (
              initial.kind === 'chats' ||
              initial.kind === 'meetings' ||
              initial.kind === 'calendar'
            ) {
              postLoginRouteRef.current = initial;
            }
            navigatePath('/login', true);
          }
        }
      } finally {
        if (active) setBooting(false);
      }
    };
    void boot();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadStudioData]);

  // Global /ws for real-time presence, calls, and workspace updates
  useEffect(() => {
    if (!user) return;
    const sub = connectWebSocket('/ws', {
      onOpen: () => {
        const chosen = myPresenceRef.current || 'free';
        sub.send({ type: 'set_presence', status: chosen });
        void usersApi.setMyPresence(chosen).catch(() => {});
        const ids = usersRef.current.map((u) => u.id);
        if (ids.length > 0) {
          sub.send({ type: 'subscribe_presence', user_ids: ids });
        }
      },
      onMessage: (raw) => {
        const parsed = unwrapRealtimeEvent(raw);
        if (!parsed) return;
        const { type, data } = parsed;

        if (type === 'presence_changed' && typeof data.user_id === 'string') {
          const uid = data.user_id;
          const status = String(data.status || 'free');
          setPresenceMap((prev) => ({ ...prev, [uid]: status }));
          if (uid === user.id) {
            const savedManual =
              typeof window !== 'undefined'
                ? window.localStorage.getItem(`odinmeet_manual_presence_${user.id}`)
                : null;
            if (!savedManual || status === savedManual) {
              setMyPresence(status as PresenceStatus);
            }
          }
        } else if (type === 'call_ringing') {
          const invite: CallInvite = {
            id: String(data.invite_id || ''),
            caller_id: String(data.caller_id || ''),
            callee_id: String(data.callee_id || ''),
            conversation_id: typeof data.conversation_id === 'string' ? data.conversation_id : null,
            meeting_id: String(data.meeting_id || ''),
            call_type: String(data.call_type || 'video'),
            status: 'ringing',
            expires_at: new Date(Date.now() + 60000).toISOString(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          if (invite.callee_id === user.id) {
            setActiveCall(invite);
          }
        } else if (type === 'call_updated' && typeof data.invite_id === 'string') {
          const nextStatus = String(data.status || '');
          setActiveCall((prev) => {
            if (!prev || prev.id !== data.invite_id) return prev;
            if (['declined', 'ended', 'missed'].includes(nextStatus)) {
              return null;
            }
            return { ...prev, status: nextStatus };
          });
          if (['declined', 'ended', 'missed'].includes(nextStatus)) {
            void Promise.all([
              meetingsApi.list().catch(() => [] as Meeting[]),
              meetingsApi.recent(15).catch(() => [] as Meeting[]),
            ]).then(([mList, rList]) => {
              const map = new Map<string, Meeting>();
              mList.forEach((m) => map.set(m.id, m));
              rList.forEach((m) => {
                if (!map.has(m.id)) map.set(m.id, m);
              });
              setMeetings(Array.from(map.values()));
            });
          }
        } else if (type === 'conversation_updated') {
          void conversationsApi.list().then(setConversations).catch(() => {});
        }
      },
    });
    globalWsRef.current = sub;
    return () => {
      sub.close();
      globalWsRef.current = null;
    };
  }, [user?.id]);

  // Keep presence subscriptions synced when teammate directory changes
  useEffect(() => {
    if (users.length > 0 && globalWsRef.current) {
      globalWsRef.current.send({
        type: 'subscribe_presence',
        user_ids: users.map((u) => u.id),
      });
    }
  }, [users, user?.id]);

  // Cmd/Ctrl + K global shortcut for Command Palette
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  const handleAuthenticated = async (me: UserProfile, verificationTokenDev?: string | null) => {
    setUser(me);
    if (verificationTokenDev) {
      setGlobalInfo(`Account created. Dev verification token: ${verificationTokenDev}`);
    }
    await loadStudioData(me);
    const pendingTarget = postLoginRouteRef.current;
    postLoginRouteRef.current = null;
    if (pendingTarget?.kind === 'chats') {
      setActiveConversationId(pendingTarget.conversationId || null);
      setView('chat');
    } else if (pendingTarget?.kind === 'calendar') {
      setView('calendar');
    } else if (pendingTarget?.kind === 'meetings') {
      if (pendingTarget.meetingId) {
        await handleJoinMeeting(pendingTarget.meetingId, 'video');
      } else {
        setView('meetings');
      }
    } else {
      setView('hub');
    }
  };

  const handleGuestPreJoin = (opts: {
    meeting: Meeting;
    guestName: string;
    password?: string;
  }) => {
    setPreJoinError(null);
    setPendingPreJoin({
      meeting: opts.meeting,
      mode: 'video',
      guestName: opts.guestName,
      guestPassword: opts.password,
    });
  };

  const handleOpenChat = async (personId?: string, conversationId?: string) => {
    setGlobalError(null);
    if (conversationId) {
      setActiveConversationId(conversationId);
      setView('chat');
      return;
    }

    if (personId) {
      try {
        const wsId = activeWorkspaceId || workspaces[0]?.workspace.id;
        const conv = await conversationsApi.createDm(personId, wsId);
        setConversations((prev) => {
          const exists = prev.some((c) => c.conversation.id === conv.id);
          return exists ? prev : [{ conversation: conv, unread_count: 0 }, ...prev];
        });
        setActiveConversationId(conv.id);
        setView('chat');
      } catch (err) {
        setGlobalError(err instanceof ApiError ? err.message : 'Unable to start direct chat.');
      }
      return;
    }

    setActiveConversationId(null);
    setView('chat');
  };

  const handleJoinMeeting = async (
    meetingId: string,
    mode: 'audio' | 'video' | 'screen' = 'video',
    skipPreJoin = false,
    preloadedMeeting?: Meeting
  ) => {
    setGlobalError(null);
    if (activeJoinData?.meeting.id === meetingId) {
      setView('meeting');
      return;
    }
    if (activeJoinData) {
      await meetingsApi
        .leave(activeJoinData.meeting.id, activeJoinData.guest_token)
        .catch(() => {});
      setActiveJoinData(null);
    }

    if (!skipPreJoin) {
      try {
        const target =
          preloadedMeeting ||
          meetings.find((m) => m.id === meetingId) ||
          (await meetingsApi.get(meetingId));
        setPreJoinError(null);
        setPendingPreJoin({ meeting: target, mode });
      } catch (err) {
        setGlobalError(err instanceof ApiError ? err.message : 'Unable to load meeting.');
      }
      return;
    }

    try {
      const joined = await meetingsApi.join(meetingId, {});
      setMeetingInitialMode(mode);
      setMeetingInitialMic(true);
      setMeetingInitialCam(mode === 'video');
      setActiveJoinData(joined);
      setView('meeting');
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Unable to join meeting.');
    }
  };

  const handleConfirmPreJoin = async (opts: {
    micEnabled: boolean;
    camEnabled: boolean;
    password?: string;
  }) => {
    if (!pendingPreJoin) return;
    setPreJoinError(null);
    setPreJoining(true);
    try {
      const joined = await meetingsApi.join(
        pendingPreJoin.meeting.id,
        pendingPreJoin.guestName
          ? {
              guest_name: pendingPreJoin.guestName,
              password: opts.password ?? pendingPreJoin.guestPassword,
            }
          : {
              password: opts.password,
            }
      );
      setMeetingInitialMode(pendingPreJoin.mode);
      setMeetingInitialMic(opts.micEnabled);
      setMeetingInitialCam(opts.camEnabled);
      setPendingPreJoin(null);
      setActiveJoinData(joined);
      setView('meeting');
    } catch (err) {
      setPreJoinError(
        err instanceof ApiError ? err.message : 'Unable to join meeting.'
      );
    } finally {
      setPreJoining(false);
    }
  };

  const handleCancelPreJoin = () => {
    setPreJoinError(null);
    setPendingPreJoin(null);
  };

  const handleJoinByCode = async (code: string) => {
    setGlobalError(null);
    try {
      const meeting = await meetingsApi.getByCode(code);
      await handleJoinMeeting(meeting.id, 'video', false, meeting);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : `No meeting found for code ${code}`);
    }
  };

  handleJoinMeetingRef.current = handleJoinMeeting;
  handleJoinByCodeRef.current = handleJoinByCode;

  const handleStartDirectCall = async (
    person: UserProfile,
    callType: 'audio' | 'video' | 'screen',
    conversationId?: string
  ) => {
    setGlobalError(null);
    const apiCallType: 'audio' | 'video' = callType === 'audio' ? 'audio' : 'video';
    try {
      const invite = await callsApi.ring({
        callee_id: person.id,
        conversation_id: conversationId,
        call_type: apiCallType,
        title: `${apiCallType === 'audio' ? 'Audio' : 'Video'} call with ${person.display_name}`,
      });
      setActiveCall(invite);
      await handleJoinMeeting(invite.meeting_id, callType, true);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Unable to start direct call.');
    }
  };

  const handleStartGroupCall = async (
    conversationId: string,
    callType: 'audio' | 'video' | 'screen'
  ) => {
    setGlobalError(null);
    const apiCallType: 'audio' | 'video' = callType === 'audio' ? 'audio' : 'video';
    try {
      const res = await conversationsApi.startCall(conversationId, apiCallType);
      setMeetings((prev) => [res.meeting, ...prev.filter((m) => m.id !== res.meeting.id)]);
      await handleJoinMeeting(res.meeting.id, callType, true);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Unable to start group call.');
    }
  };

  const handleNavigateSection = (section: RadialNavId) => {
    if (section === 'home') {
      setView('hub');
      if (user) void loadStudioData(user);
    } else if (section === 'chat') {
      setActiveConversationId(null);
      setView('chat');
    } else if (section === 'meetings') {
      setView('meetings');
      if (user) void loadStudioData(user);
    } else if (section === 'calendar') {
      setView('calendar');
      if (user) void loadStudioData(user);
    } else if (section === 'notes') {
      setNotesOpen(true);
    }
  };

  const handleAcceptCall = async () => {
    if (!activeCall) return;
    try {
      await callsApi.accept(activeCall.id);
      const targetMeeting = activeCall.meeting_id;
      const mode = activeCall.call_type === 'audio' ? 'audio' : 'video';
      setActiveCall(null);
      await handleJoinMeeting(targetMeeting, mode, true);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Unable to accept call.');
    }
  };

  const handleDeclineCall = async () => {
    if (!activeCall) return;
    try {
      await callsApi.decline(activeCall.id);
    } catch {
      // Ignore
    }
    setActiveCall(null);
  };

  const openSettingsTab = (tab: SettingsTab = 'profile') => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  };

  const openMeetingModal = (defaultType: MeetingType, prefillDate?: Date) => {
    setModalError(null);
    setNewMeetingType(defaultType);
    if (prefillDate) {
      const target = new Date(prefillDate);
      if (target.getHours() === 0 && target.getMinutes() === 0) {
        target.setHours(10, 0, 0, 0);
      }
      const localStart = formatToLocalInput(target);
      setNewMeetingStart(localStart);
      setNewMeetingDurationMins(10);
      setNewMeetingEnd(addMinutesLocal(localStart, 10));
    } else if (defaultType !== 'instant') {
      const baseStart =
        newMeetingStart || formatToLocalInput(new Date(Date.now() + 10 * 60 * 1000));
      setNewMeetingStart(baseStart);
      const dur = newMeetingStart ? newMeetingDurationMins || 10 : 10;
      if (!newMeetingStart) setNewMeetingDurationMins(10);
      setNewMeetingEnd(addMinutesLocal(baseStart, dur));
    }
    setNewMeetingOpen(true);
  };

  const handleMeetingTypeSelect = (nextType: MeetingType) => {
    setNewMeetingType(nextType);
    if (nextType !== 'instant' && !newMeetingStart) {
      const start = formatToLocalInput(new Date(Date.now() + 10 * 60 * 1000));
      setNewMeetingStart(start);
      setNewMeetingDurationMins(10);
      setNewMeetingEnd(addMinutesLocal(start, 10));
    }
  };

  const handleMeetingStartChange = (nextStart: string) => {
    setNewMeetingStart(nextStart);
    const dur = newMeetingDurationMins > 0 ? newMeetingDurationMins : 10;
    setNewMeetingEnd(addMinutesLocal(nextStart, dur));
  };

  const handleMeetingDurationChange = (nextMins: number) => {
    const clamped = Math.max(5, Math.min(720, Math.round(nextMins) || 10));
    setNewMeetingDurationMins(clamped);
    if (newMeetingStart) {
      setNewMeetingEnd(addMinutesLocal(newMeetingStart, clamped));
    }
  };

  const handleMeetingEndChange = (nextEnd: string) => {
    const startMs = newMeetingStart ? new Date(newMeetingStart).getTime() : NaN;
    const endMs = nextEnd ? new Date(nextEnd).getTime() : NaN;
    if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
      if (endMs <= startMs) {
        setNewMeetingDurationMins(10);
        setNewMeetingEnd(addMinutesLocal(newMeetingStart, 10));
        return;
      }
      const diffMins = Math.max(5, Math.round((endMs - startMs) / 60000));
      setNewMeetingDurationMins(diffMins);
      setNewMeetingEnd(nextEnd);
      return;
    }
    setNewMeetingEnd(nextEnd);
  };

  const handleCancelMeeting = async (m: Meeting) => {
    try {
      const updated = await meetingsApi.cancel(m.id);
      setMeetings((prev) => prev.map((item) => (item.id === m.id ? updated : item)));
      setGlobalInfo(`Cancelled meeting "${m.title}".`);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Unable to cancel meeting.');
    }
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError(null);
    setModalError(null);
    setCreatingMeeting(true);
    try {
      const eligibleWs =
        workspaces.find((w) => w.workspace.id === activeWorkspaceId && w.role !== 'guest') ||
        workspaces.find((w) => w.role !== 'guest');
      const wsId = eligibleWs?.workspace.id;
      const startIso = newMeetingStart ? new Date(newMeetingStart).toISOString() : undefined;
      const endIso = newMeetingEnd ? new Date(newMeetingEnd).toISOString() : undefined;
      const inviteeList = newMeetingInvitees
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const created = await meetingsApi.create({
        workspace_id: wsId,
        title: newMeetingTitle.trim() || 'Studio Sync',
        description: newMeetingDescription.trim() || undefined,
        meeting_type: newMeetingType,
        scheduled_start_at: startIso,
        scheduled_end_at: endIso,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        rrule: newMeetingType === 'recurring' ? newMeetingRrule || 'FREQ=WEEKLY;COUNT=5' : undefined,
        invitee_emails: inviteeList.length > 0 ? inviteeList : undefined,
        password: newMeetingPassword.trim() || undefined,
        waiting_room_enabled: newMeetingWaitingRoom,
        mute_on_entry: newMeetingMuteOnEntry,
        allow_guest_join: newMeetingAllowGuest,
      });
      const chosenType = newMeetingType;
      setMeetings((prev) => [created, ...prev]);
      setNewMeetingTitle('');
      setNewMeetingDescription('');
      setNewMeetingType('instant');
      setNewMeetingPassword('');
      setNewMeetingStart('');
      setNewMeetingDurationMins(10);
      setNewMeetingEnd('');
      setNewMeetingRrule('');
      setNewMeetingInvitees('');
      setShowMeetingOptions(false);
      setNewMeetingOpen(false);
      if (chosenType === 'instant') {
        await handleJoinMeeting(created.id, 'video');
      } else {
        setLastScheduledMeeting(created);
        if (calendarConnections.length > 0 && autoSyncToCalendar) {
          try {
            const synced = await calendarApi.syncMeeting(created.id);
            setGlobalInfo(
              synced.length > 0
                ? `Scheduled "${created.title}" (${created.join_code}) & synced to ${synced.map((s) => s.provider).join(', ')}.`
                : `Scheduled "${created.title}" (Code: ${created.join_code}).`
            );
          } catch {
            setGlobalInfo(`Scheduled "${created.title}" (Code: ${created.join_code}). Add it to your calendar below.`);
          }
        } else {
          setGlobalInfo(`Scheduled "${created.title}" (Code: ${created.join_code}). Add it to your calendar below.`);
        }
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to create meeting.';
      setModalError(msg);
      setGlobalError(msg);
    } finally {
      setCreatingMeeting(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupTitle.trim()) return;
    setGlobalError(null);
    try {
      const wsId = activeWorkspaceId || workspaces[0]?.workspace.id;
      const created = await conversationsApi.createGroup(
        newGroupTitle.trim(),
        selectedGroupMemberIds,
        wsId
      );
      setConversations((prev) => [{ conversation: created, unread_count: 0 }, ...prev]);
      setNewGroupTitle('');
      setSelectedGroupMemberIds([]);
      setNewGroupOpen(false);
      setActiveConversationId(created.id);
      setView('chat');
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Failed to create group chat.');
    }
  };

  const handleDownloadIcs = async (m: Meeting) => {
    try {
      const ics = await calendarApi.downloadIcs(m.id);
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `meeting-${m.join_code}.ics`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Failed downloading .ics invite.');
    }
  };

  const handleSyncCalendar = async (m: Meeting) => {
    try {
      const synced = await calendarApi.syncMeeting(m.id);
      setGlobalInfo(
        synced.length > 0
          ? `Synced "${m.title}" to ${synced.map((s) => s.provider).join(', ')}.`
          : 'No connected calendars found. Connect Google or Microsoft in Settings.'
      );
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Calendar sync failed.');
    }
  };

  const handlePresenceChange = async (status: PresenceStatus) => {
    setMyPresence(status);
    myPresenceRef.current = status;
    if (user && typeof window !== 'undefined') {
      window.localStorage.setItem(`odinmeet_manual_presence_${user.id}`, status);
      setPresenceMap((prev) => ({ ...prev, [user.id]: status }));
    }
    globalWsRef.current?.send({ type: 'set_presence', status });
    try {
      await usersApi.setMyPresence(status);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Failed updating presence.');
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    detentAudio.setEnabled(next);
  };

  const handleLogout = async () => {
    await authApi.logout();
    setUser(null);
    setActiveConversationId(null);
    setActiveJoinData(null);
    setPendingPreJoin(null);
    setView('hub');
    setSettingsOpen(false);
    setActiveCall(null);
    navigatePath('/login', true);
  };

  // Sync browser URL cleanly with current page/chat/meeting state
  useEffect(() => {
    if (booting) return;
    if (popstateSyncRef.current) {
      popstateSyncRef.current = false;
      return;
    }
    if (typeof window === 'undefined') return;
    if (window.location.pathname.includes('/calendar/callback')) return;

    const currentParsed = parsePathname(window.location.pathname, window.location.search);

    if (!user && view !== 'meeting' && !pendingPreJoin) {
      if (!isAuthRouteKind(currentParsed.kind)) {
        navigatePath('/login', true);
      }
      return;
    }

    let targetPath = '/';
    if (pendingPreJoin) {
      targetPath = `/meetings/${encodeURIComponent(pendingPreJoin.meeting.id)}/prejoin`;
    } else if (view === 'meeting' && activeJoinData) {
      targetPath = `/meetings/${encodeURIComponent(activeJoinData.meeting.id)}`;
    } else if (view === 'chat') {
      targetPath = activeConversationId
        ? `/chats/${encodeURIComponent(activeConversationId)}`
        : '/chats';
    } else if (view === 'meetings') {
      targetPath = '/meetings';
    } else if (view === 'calendar') {
      targetPath = '/calendar';
    }

    const replace = isAuthRouteKind(currentParsed.kind);
    navigatePath(targetPath, replace);
  }, [booting, user, view, activeConversationId, activeJoinData, pendingPreJoin]);

  // Handle browser Back / Forward navigation inside authenticated & meeting views
  useEffect(() => {
    if (booting || (!user && !pendingPreJoin && view !== 'meeting')) return;
    const onPopState = () => {
      const route = parsePathname(window.location.pathname, window.location.search);
      popstateSyncRef.current = true;

      if (route.kind === 'home') {
        setPendingPreJoin(null);
        setView('hub');
      } else if (route.kind === 'chats') {
        setPendingPreJoin(null);
        setActiveConversationId(route.conversationId || null);
        setView('chat');
      } else if (route.kind === 'calendar') {
        setPendingPreJoin(null);
        setView('calendar');
      } else if (route.kind === 'meetings') {
        if (route.meetingId) {
          if (activeJoinDataRef.current?.meeting.id === route.meetingId && !route.prejoin) {
            setPendingPreJoin(null);
            setView('meeting');
          } else {
            void handleJoinMeetingRef.current?.(route.meetingId, 'video');
          }
        } else {
          setPendingPreJoin(null);
          setView('meetings');
        }
      } else if (route.kind === 'join' && route.code) {
        void handleJoinByCodeRef.current?.(route.code);
      } else if (isAuthRouteKind(route.kind) && user) {
        setPendingPreJoin(null);
        setView('hub');
        navigatePath('/', true);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [booting, user, pendingPreJoin, view]);

  if (booting) {
    return (
      <div className="studio-bg" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div style={{ fontSize: 14, color: 'var(--text-secondary)', fontWeight: 500 }}>
          Loading OdinMeet Studio…
        </div>
      </div>
    );
  }

  if (!user && view !== 'meeting' && !pendingPreJoin) {
    return (
      <AuthView
        initialJoinCode={initialJoinCode}
        onAuthenticated={(u, tok) => void handleAuthenticated(u, tok)}
        onGuestPreJoin={handleGuestPreJoin}
      />
    );
  }

  const callerName =
    activeCall && users.find((u) => u.id === activeCall.caller_id)?.display_name;

  return (
    <>
      {globalError && (
        <div
          style={{
            position: 'fixed',
            top: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 70,
            maxWidth: 460,
            width: '92%',
          }}
        >
          <div className="error-banner" role="alert">
            <span>{globalError}</span>
            <button
              type="button"
              onClick={() => setGlobalError(null)}
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {(globalInfo || lastScheduledMeeting) && (
        <div
          style={{
            position: 'fixed',
            top: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 70,
            maxWidth: 540,
            width: '92%',
            padding: '10px 14px',
            borderRadius: 12,
            background: '#ffffff',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-card)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: 13,
            color: '#1A1C1E',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <span>{globalInfo}</span>
            <button
              type="button"
              onClick={() => {
                setGlobalInfo(null);
                setLastScheduledMeeting(null);
              }}
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#1A1C1E' }}
            >
              <X size={14} />
            </button>
          </div>
          {lastScheduledMeeting && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <a
                href={buildGoogleCalendarUrl(lastScheduledMeeting)}
                target="_blank"
                rel="noopener noreferrer"
                className="km-pill-primary"
                style={{ fontSize: 11.5, padding: '4px 10px', textDecoration: 'none' }}
              >
                Add to Google Calendar
              </a>
              <a
                href={buildOutlookCalendarUrl(lastScheduledMeeting)}
                target="_blank"
                rel="noopener noreferrer"
                className="km-pill-secondary"
                style={{ fontSize: 11.5, padding: '4px 10px', textDecoration: 'none' }}
              >
                Add to Outlook
              </a>
              <button
                type="button"
                onClick={() => void handleDownloadIcs(lastScheduledMeeting)}
                className="km-pill-secondary"
                style={{ fontSize: 11.5, padding: '4px 10px' }}
              >
                Download .ICS
              </button>
            </div>
          )}
        </div>
      )}

      {/* Incoming 1:1 Call Notification Banner */}
      {activeCall && activeCall.callee_id === user?.id && activeCall.status === 'ringing' && (
        <div
          role="alertdialog"
          aria-label="Incoming call"
          style={{
            position: 'fixed',
            bottom: 20,
            right: 20,
            zIndex: 75,
            background: '#ffffff',
            border: '1px solid var(--border-strong)',
            borderRadius: 18,
            boxShadow: 'var(--shadow-card)',
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            maxWidth: 360,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              background: 'var(--accent-green-light)',
              color: 'var(--accent-green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {activeCall.call_type === 'audio' ? <Phone size={18} /> : <Video size={18} />}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>
              Incoming {activeCall.call_type} call
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {callerName || 'Teammate'} is calling…
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="icon-circle-btn"
              style={{ background: '#FEE2E2', color: '#B91C1C', borderColor: 'transparent' }}
              onClick={() => void handleDeclineCall()}
              aria-label="Decline call"
            >
              <PhoneOff size={15} />
            </button>
            <button
              type="button"
              className="pill-btn pill-btn-primary"
              onClick={() => void handleAcceptCall()}
            >
              Accept
            </button>
          </div>
        </div>
      )}

      {pendingPreJoin && (
        <MeetingPreJoin
          meeting={pendingPreJoin.meeting}
          displayName={
            user?.display_name ||
            pendingPreJoin.guestName ||
            'Guest'
          }
          avatarUrl={user?.avatar_url}
          currentUser={user}
          initialMode={pendingPreJoin.mode}
          showPasswordField={!pendingPreJoin.guestPassword}
          joining={preJoining}
          error={preJoinError}
          onCancel={handleCancelPreJoin}
          onJoin={(opts) => void handleConfirmPreJoin(opts)}
        />
      )}

      {activeJoinData && !pendingPreJoin && (
        <MeetingRoom
          key={activeJoinData.meeting.id}
          joinData={activeJoinData}
          initialMode={meetingInitialMode}
          initialMicEnabled={meetingInitialMic}
          initialCamEnabled={meetingInitialCam}
          currentUser={user}
          minimized={Boolean(user) && view !== 'meeting'}
          onMinimize={user ? () => setView('hub') : undefined}
          onMaximize={() => setView('meeting')}
          onLeave={() => {
            if (activeCall) {
              void callsApi.end(activeCall.id).catch(() => {});
              setActiveCall(null);
            }
            setActiveJoinData(null);
            setView((prev) => (prev === 'meeting' ? 'hub' : prev));
            if (user && isEphemeralGuestEmail(user.email)) {
              void authApi.logout().catch(() => {});
              setUser(null);
              setView('hub');
            } else if (user) {
              void loadStudioData(user);
            }
          }}
        />
      )}

      {pendingPreJoin || (view === 'meeting' && activeJoinData) ? null : view === 'chat' && user ? (
        <ChatView
          currentUser={user}
          users={users}
          conversations={conversations}
          activeConversationId={activeConversationId}
          presenceMap={presenceMap}
          myPresence={myPresence}
          soundEnabled={soundEnabled}
          onPresenceChange={(s) => void handlePresenceChange(s)}
          onToggleSound={handleToggleSound}
          onLogout={() => void handleLogout()}
          onSelectConversation={(id) => setActiveConversationId(id)}
          onSelectPerson={(personId) => void handleOpenChat(personId)}
          onStartDirectCall={(person, callType, convId) =>
            void handleStartDirectCall(person, callType, convId)
          }
          onStartGroupCall={(convId, callType) =>
            void handleStartGroupCall(convId, callType)
          }
          onJoinCallMeeting={(meetingId, callType) =>
            void handleJoinMeeting(meetingId, callType)
          }
          onConversationsChanged={() => void loadStudioData(user)}
          onBack={() => {
            setView('hub');
            void loadStudioData(user);
          }}
          onOpenSearch={() => setSearchOpen(true)}
          onNewMeeting={() => openMeetingModal('instant')}
          onScheduleMeeting={() => openMeetingModal('scheduled')}
          onNewGroup={() => setNewGroupOpen(true)}
          onJoinByCode={(code) => void handleJoinByCode(code)}
          onOpenSettings={() => openSettingsTab('profile')}
          onNavigateSection={handleNavigateSection}
        />
      ) : view === 'calendar' && user ? (
        <CalendarView
          currentUser={user}
          meetings={meetings}
          calendarConnections={calendarConnections}
          presenceMap={presenceMap}
          myPresence={myPresence}
          soundEnabled={soundEnabled}
          onPresenceChange={(s) => void handlePresenceChange(s)}
          onToggleSound={handleToggleSound}
          onLogout={() => void handleLogout()}
          onNewMeeting={() => openMeetingModal('instant')}
          onScheduleOnDate={(d) => openMeetingModal('scheduled', d)}
          onNewGroup={() => setNewGroupOpen(true)}
          onJoinByCode={(code) => void handleJoinByCode(code)}
          onOpenSettings={() => openSettingsTab('profile')}
          onOpenCalendarIntegrations={() => openSettingsTab('integrations')}
          onOpenSearch={() => setSearchOpen(true)}
          onNavigateSection={handleNavigateSection}
          onJoinMeeting={(id, mode) => void handleJoinMeeting(id, mode)}
          onDownloadIcs={(m) => void handleDownloadIcs(m)}
          onSyncCalendar={(m) => void handleSyncCalendar(m)}
        />
      ) : view === 'meetings' && user ? (
        <MeetingsView
          currentUser={user}
          users={users}
          meetings={meetings}
          conversations={conversations}
          presenceMap={presenceMap}
          myPresence={myPresence}
          soundEnabled={soundEnabled}
          onPresenceChange={(s) => void handlePresenceChange(s)}
          onToggleSound={handleToggleSound}
          onLogout={() => void handleLogout()}
          onNewMeeting={() => openMeetingModal('instant')}
          onScheduleMeeting={() => openMeetingModal('scheduled')}
          onNewGroup={() => setNewGroupOpen(true)}
          onJoinByCode={(code) => void handleJoinByCode(code)}
          onOpenSettings={() => openSettingsTab('profile')}
          onOpenSearch={() => setSearchOpen(true)}
          onNavigateSection={handleNavigateSection}
          onJoinMeeting={(id, mode) => void handleJoinMeeting(id, mode)}
          onCancelMeeting={(m) => void handleCancelMeeting(m)}
          onDownloadIcs={(m) => void handleDownloadIcs(m)}
          onSyncCalendar={(m) => void handleSyncCalendar(m)}
          onOpenMeetingChat={(convId) => void handleOpenChat(undefined, convId)}
          onMeetingsChanged={() => void loadStudioData(user)}
        />
      ) : user ? (
        <HomeHub
          currentUser={user}
          users={users}
          conversations={conversations}
          meetings={meetings}
          presenceMap={presenceMap}
          myPresence={myPresence}
          soundEnabled={soundEnabled}
          onPresenceChange={(s) => void handlePresenceChange(s)}
          onToggleSound={handleToggleSound}
          onLogout={() => void handleLogout()}
          onOpenChat={(pId, cId) => void handleOpenChat(pId, cId)}
          onOpenMeetings={() => {
            setView('meetings');
            void loadStudioData(user);
          }}
          onOpenCalendar={() => {
            setView('calendar');
            void loadStudioData(user);
          }}
          onOpenSearch={() => setSearchOpen(true)}
          onNewMeeting={() => openMeetingModal('instant')}
          onScheduleMeeting={() => openMeetingModal('scheduled')}
          onNewGroup={() => setNewGroupOpen(true)}
          onJoinByCode={(code) => void handleJoinByCode(code)}
          onJoinMeeting={(id) => void handleJoinMeeting(id)}
          onCancelMeeting={(m) => void handleCancelMeeting(m)}
          onDownloadIcs={(m) => void handleDownloadIcs(m)}
          onSyncCalendar={(m) => void handleSyncCalendar(m)}
          onOpenSettings={() => openSettingsTab('profile')}
        />
      ) : null}

      {user && (
        <StudioNotesModal
          userId={user.id}
          open={notesOpen}
          onClose={() => setNotesOpen(false)}
        />
      )}

      {user && (
        <CommandPalette
          isOpen={searchOpen}
          onClose={() => setSearchOpen(false)}
          users={users}
          meetings={meetings}
          presenceMap={presenceMap}
          onSelectUser={(u) => void handleOpenChat(u.id)}
          onJoinMeeting={(id) => void handleJoinMeeting(id)}
          onOpenConversation={(cid) => void handleOpenChat(undefined, cid)}
          onNewMeeting={() => setNewMeetingOpen(true)}
          onNewGroup={() => setNewGroupOpen(true)}
        />
      )}

      {user && (
        <SettingsModal
          open={settingsOpen}
          initialTab={settingsInitialTab}
          user={user}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          myPresence={myPresence}
          soundEnabled={soundEnabled}
          onClose={() => {
            setSettingsOpen(false);
            void calendarApi.connections().then(setCalendarConnections).catch(() => {});
          }}
          onUserUpdated={(u) => setUser(u)}
          onPresenceChange={(s) => void handlePresenceChange(s)}
          onToggleSound={handleToggleSound}
          onWorkspacesChanged={(nextList, selectId) => {
            setWorkspaces(nextList);
            if (selectId) setActiveWorkspaceId(selectId);
          }}
          onLogout={() => void handleLogout()}
        />
      )}

      {/* New Meeting / Schedule Meeting Modal */}
      {newMeetingOpen && (
        <dialog
          open
          className="studio-dialog"
          style={{ border: 'none', padding: 0, margin: 0, background: 'transparent' }}
          onClose={() => {
            setNewMeetingOpen(false);
            setModalError(null);
          }}
        >
          <div style={modalOverlayStyle}>
            <form onSubmit={handleCreateMeeting} style={modalCardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h2 className="km-font-headline" style={{ margin: 0, fontSize: 17 }}>
                  {newMeetingType === 'instant' ? 'New Studio Meeting' : 'Schedule Studio Meeting'}
                </h2>
                <button
                  type="button"
                  className="icon-circle-btn"
                  aria-label="Close modal"
                  onClick={() => {
                    setNewMeetingOpen(false);
                    setModalError(null);
                  }}
                >
                  <X size={15} />
                </button>
              </div>
              {modalError && (
                <div className="error-banner" role="alert">
                  <span>{modalError}</span>
                </div>
              )}
              {/* 1. Meeting Title */}
              <label style={modalLabelStyle}>
                Meeting Title
                <input
                  type="text"
                  autoFocus
                  value={newMeetingTitle}
                  onChange={(e) => setNewMeetingTitle(e.target.value)}
                  placeholder="Design Sync"
                  style={modalInputStyle}
                />
              </label>

              {/* 2. Type */}
              <label style={modalLabelStyle}>
                Type
                <select
                  value={newMeetingType}
                  onChange={(e) => handleMeetingTypeSelect(e.target.value as MeetingType)}
                  style={modalInputStyle}
                >
                  <option value="instant">Instant (Join now)</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="recurring">Recurring</option>
                </select>
              </label>

              {newMeetingType !== 'instant' && (
                <>
                  {/* 3. Fluid Start Time */}
                  <FluidDateTimePicker
                    label="Start Time"
                    value={newMeetingStart}
                    onChange={handleMeetingStartChange}
                  />

                  {/* 4. Duration (syncs directly to End Time) */}
                  <div style={{ display: 'grid', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>Duration</span>
                      <span
                        style={{
                          fontFamily: 'Fira Code, monospace',
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: '#755B09',
                          background: 'rgba(209, 176, 90, 0.2)',
                          padding: '2px 8px',
                          borderRadius: 9999,
                        }}
                      >
                        {newMeetingDurationMins >= 60
                          ? `${Math.floor(newMeetingDurationMins / 60)}h ${newMeetingDurationMins % 60 ? `${newMeetingDurationMins % 60}m` : ''}`.trim()
                          : `${newMeetingDurationMins} min`}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      {[10, 15, 30, 45, 60, 90].map((mins) => {
                        const active = newMeetingDurationMins === mins;
                        return (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => handleMeetingDurationChange(mins)}
                            style={{
                              borderRadius: 9999,
                              padding: '5px 10px',
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                              border: active
                                ? '1px solid var(--odin-yellow, #D1B05A)'
                                : '1px solid var(--km-outline-variant, #D0C5B2)',
                              background: active
                                ? 'var(--odin-yellow, #D1B05A)'
                                : 'var(--km-surface-container-low, #F3F3F6)',
                              color: active ? '#0C181F' : 'var(--km-on-surface, #1A1C1E)',
                            }}
                          >
                            {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                          </button>
                        );
                      })}
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 11.5,
                          marginLeft: 'auto',
                        }}
                      >
                        <input
                          type="number"
                          min={5}
                          max={720}
                          step={5}
                          value={newMeetingDurationMins}
                          onChange={(e) => handleMeetingDurationChange(Number(e.target.value))}
                          aria-label="Custom duration in minutes"
                          style={{
                            ...modalInputStyle,
                            width: 68,
                            padding: '5px 8px',
                            fontSize: 12,
                            textAlign: 'center',
                          }}
                        />
                        <span>min</span>
                      </label>
                    </div>
                  </div>

                  {/* 5. Fluid End Time (auto Start + 10m / synced with Duration) */}
                  <FluidDateTimePicker
                    label="End Time"
                    value={newMeetingEnd}
                    onChange={handleMeetingEndChange}
                    minLocalIso={newMeetingStart || undefined}
                    helperText="Auto-synced (+10m default)"
                  />

                  {/* 6. Description & Invitees */}
                  <label style={modalLabelStyle}>
                    Description (optional)
                    <textarea
                      rows={2}
                      value={newMeetingDescription}
                      onChange={(e) => setNewMeetingDescription(e.target.value)}
                      placeholder="Agenda or notes"
                      style={{ ...modalInputStyle, resize: 'vertical', minHeight: 54 }}
                    />
                  </label>

                  <label style={modalLabelStyle}>
                    Invitee Emails (optional)
                    <input
                      type="text"
                      value={newMeetingInvitees}
                      onChange={(e) => setNewMeetingInvitees(e.target.value)}
                      placeholder="a@co.com, b@co.com"
                      style={modalInputStyle}
                    />
                  </label>
                </>
              )}

              {newMeetingType === 'recurring' && (
                <label style={modalLabelStyle}>
                  Recurrence Rule (RRULE)
                  <select
                    value={newMeetingRrule}
                    onChange={(e) => setNewMeetingRrule(e.target.value)}
                    style={modalInputStyle}
                  >
                    <option value="FREQ=WEEKLY;COUNT=5">Weekly (5 occurrences)</option>
                    <option value="FREQ=DAILY;COUNT=5">Daily (5 occurrences)</option>
                    <option value="FREQ=MONTHLY;COUNT=3">Monthly (3 occurrences)</option>
                  </select>
                </label>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={newMeetingWaitingRoom}
                  onChange={(e) => setNewMeetingWaitingRoom(e.target.checked)}
                />
                Require Host Admit (Waiting Room)
              </label>

              {newMeetingType !== 'instant' && calendarConnections.length > 0 && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={autoSyncToCalendar}
                    onChange={(e) => setAutoSyncToCalendar(e.target.checked)}
                  />
                  Auto-sync to connected calendar ({calendarConnections.map((c) => c.provider).join(', ')})
                </label>
              )}

              <button
                type="button"
                className="pill-btn"
                style={{ justifyContent: 'center', fontSize: 12, width: '100%' }}
                onClick={() => setShowMeetingOptions((p) => !p)}
              >
                {showMeetingOptions ? 'Hide Security & Policy Options' : 'Security & Policy Options'}
              </button>

              {showMeetingOptions && (
                <div
                  style={{
                    display: 'grid',
                    gap: 8,
                    padding: 12,
                    borderRadius: 12,
                    background: 'var(--km-surface-container-low, #F3F3F6)',
                    border: '1px solid var(--km-outline-variant, #D0C5B2)',
                  }}
                >
                  <input
                    type="password"
                    value={newMeetingPassword}
                    onChange={(e) => setNewMeetingPassword(e.target.value)}
                    placeholder="Optional passcode (min 4 chars)"
                    style={modalInputStyle}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={newMeetingMuteOnEntry}
                      onChange={(e) => setNewMeetingMuteOnEntry(e.target.checked)}
                    />
                    Mute participants on entry
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={newMeetingAllowGuest}
                      onChange={(e) => setNewMeetingAllowGuest(e.target.checked)}
                    />
                    Allow guests to join by code
                  </label>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => {
                    setNewMeetingOpen(false);
                    setModalError(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" disabled={creatingMeeting} className="pill-btn pill-btn-primary">
                  {creatingMeeting
                    ? 'Starting…'
                    : newMeetingType === 'instant'
                      ? 'Start & Join'
                      : 'Schedule Meeting'}
                </button>
              </div>
            </form>
          </div>
        </dialog>
      )}

      {/* New Group Modal */}
      {newGroupOpen && (
        <dialog
          open
          className="studio-dialog"
          style={{ border: 'none', padding: 0, margin: 0, background: 'transparent' }}
          onClose={() => setNewGroupOpen(false)}
        >
          <div style={modalOverlayStyle}>
            <form onSubmit={handleCreateGroup} style={modalCardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h2 className="km-font-headline" style={{ margin: 0, fontSize: 17 }}>New Group Chat</h2>
                <button
                  type="button"
                  className="icon-circle-btn"
                  aria-label="Close modal"
                  onClick={() => setNewGroupOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
              <label style={modalLabelStyle}>
                Group Name
                <input
                  type="text"
                  required
                  autoFocus
                  value={newGroupTitle}
                  onChange={(e) => setNewGroupTitle(e.target.value)}
                  placeholder="Product Squad"
                  style={modalInputStyle}
                />
              </label>
              <div style={{ display: 'grid', gap: 6, maxHeight: 170, overflowY: 'auto' }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>Invite Members</span>
                {users
                  .filter((u) => u.id !== user?.id)
                  .map((u) => {
                    const checked = selectedGroupMemberIds.includes(u.id);
                    return (
                      <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedGroupMemberIds((prev) => [...prev, u.id]);
                            } else {
                              setSelectedGroupMemberIds((prev) => prev.filter((id) => id !== u.id));
                            }
                          }}
                        />
                        {u.display_name}
                      </label>
                    );
                  })}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="pill-btn" onClick={() => setNewGroupOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="pill-btn pill-btn-primary">
                  Create Group
                </button>
              </div>
            </form>
          </div>
        </dialog>
      )}
    </>
  );
}

const modalOverlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(12, 24, 31, 0.42)',
  backdropFilter: 'blur(6px)',
  display: 'grid',
  placeItems: 'center',
  zIndex: 60,
  padding: 12,
};

const modalCardStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: 'min(520px, calc(100vw - 24px))',
  maxHeight: 'calc(100dvh - 32px)',
  overflowY: 'auto',
  overflowX: 'hidden',
  boxSizing: 'border-box',
  background: 'var(--km-surface-container-lowest, #FFFFFF)',
  color: 'var(--km-on-surface, #1A1C1E)',
  borderRadius: 20,
  border: '1px solid var(--odin-yellow, #D1B05A)',
  boxShadow: 'var(--km-popover-shadow, var(--shadow-card))',
  padding: 20,
  display: 'grid',
  gap: 12,
};

const modalLabelStyle: React.CSSProperties = {
  display: 'grid',
  gap: 5,
  fontSize: 12.5,
  fontWeight: 600,
  minWidth: 0,
};

const modalInputStyle: React.CSSProperties = {
  width: '100%',
  minWidth: 0,
  maxWidth: '100%',
  boxSizing: 'border-box',
  padding: '9px 12px',
  borderRadius: 12,
  border: '1px solid var(--km-outline-variant, #D0C5B2)',
  fontSize: 13.5,
  background: 'var(--km-surface-container-low, #F3F3F6)',
  color: 'var(--km-on-surface, #1A1C1E)',
};

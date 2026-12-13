import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  ApiError,
  authApi,
  conversationsApi,
  meetingsApi,
  setOnUnauthorized,
  usersApi,
  workspacesApi,
} from './lib/api';
import { detentAudio } from './lib/audio';
import type {
  AttachmentInfo,
  AuthTokenResponse,
  ConversationSummary,
  JoinMeetingResponse,
  Meeting,
  UserProfile,
  WorkspaceMemberDetail,
  WorkspaceWithRole,
} from './types/api';
import { AuthView } from './components/AuthView';
import { HomeHub } from './components/HomeHub';
import { ChatView } from './components/ChatView';
import { MeetingRoom } from './components/MeetingRoom';
import { CommandPalette } from './components/CommandPalette';
import type { DialPerson } from './components/SpatialDial';

type ActiveScreen =
  | { kind: 'home' }
  | { kind: 'chat'; conversation: ConversationSummary; person: DialPerson | null }
  | { kind: 'meeting'; joinData: JoinMeetingResponse; mode: 'audio' | 'video' | 'screen' };

const isPlaceholderUser = (u: { display_name: string; email?: string }) => {
  const name = u.display_name.trim();
  return (
    /^v1(\b|[\s#_-]*\d*)$/i.test(name) ||
    /^verify\s+(one|two|three|\d+)/i.test(name)
  );
};

export function App() {
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceWithRole[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [members, setMembers] = useState<WorkspaceMemberDetail[]>([]);
  const [globalUsers, setGlobalUsers] = useState<UserProfile[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [screen, setScreen] = useState<ActiveScreen>({ kind: 'home' });
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newMeetingOpen, setNewMeetingOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);

  const settingsDialogRef = useRef<HTMLDialogElement>(null);
  const newMeetingDialogRef = useRef<HTMLDialogElement>(null);
  const newGroupDialogRef = useRef<HTMLDialogElement>(null);

  const [meetingTitleInput, setMeetingTitleInput] = useState('Studio Sync');
  const [groupTitleInput, setGroupTitleInput] = useState('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [profileNameInput, setProfileNameInput] = useState('');

  // Clean up Web Audio context on app unmount
  useEffect(() => {
    return () => detentAudio.dispose();
  }, []);

  // Global 401 handler
  useEffect(() => {
    setOnUnauthorized(() => {
      setMe(null);
      setScreen({ kind: 'home' });
    });
    return () => setOnUnauthorized(null);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (me) setPaletteOpen((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [me]);

  const loadWorkspaceData = useCallback(async (user: UserProfile) => {
    setProfileNameInput(user.display_name);
    const [wsRes, convRes, mtgRes, usersRes] = await Promise.allSettled([
      workspacesApi.list(),
      conversationsApi.list(),
      meetingsApi.list(),
      usersApi.search(''),
    ]);

    if (wsRes.status === 'fulfilled') {
      setWorkspaces(wsRes.value);
      const firstWs = wsRes.value[0]?.workspace.id ?? null;
      setActiveWorkspaceId(firstWs);
      if (firstWs) {
        workspacesApi
          .members(firstWs)
          .then(setMembers)
          .catch(() => {});
      }
    }
    if (convRes.status === 'fulfilled') {
      setConversations(Array.isArray(convRes.value) ? convRes.value : []);
    }
    if (mtgRes.status === 'fulfilled') {
      setMeetings(Array.isArray(mtgRes.value) ? mtgRes.value : []);
    }
    if (usersRes.status === 'fulfilled') {
      setGlobalUsers(Array.isArray(usersRes.value) ? usersRes.value : []);
    }
  }, []);

  // Attempt silent refresh on initial load
  useEffect(() => {
    let cancelled = false;
    authApi
      .refresh()
      .then(async (auth) => {
        if (cancelled) return;
        if (auth?.user) {
          setMe(auth.user);
          await loadWorkspaceData(auth.user);
        }
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspaceData]);

  // Sync native <dialog> modals
  useEffect(() => {
    const d = settingsDialogRef.current;
    if (!d) return;
    if (settingsOpen && !d.open) d.showModal();
    else if (!settingsOpen && d.open) d.close();
  }, [settingsOpen]);

  useEffect(() => {
    const d = newMeetingDialogRef.current;
    if (!d) return;
    if (newMeetingOpen && !d.open) d.showModal();
    else if (!newMeetingOpen && d.open) d.close();
  }, [newMeetingOpen]);

  useEffect(() => {
    const d = newGroupDialogRef.current;
    if (!d) return;
    if (newGroupOpen && !d.open) d.showModal();
    else if (!newGroupOpen && d.open) d.close();
  }, [newGroupOpen]);

  const handleAuthenticated = async (auth: AuthTokenResponse) => {
    setMe(auth.user);
    setGlobalError(null);
    await loadWorkspaceData(auth.user);
  };

  const handleJoinByCode = async (joinCode: string, guestName: string) => {
    const mtg = await meetingsApi.getByCode(joinCode);
    let joinData = await meetingsApi.join(mtg.id, { guest_name: guestName });

    // External guests always wait for the host, even when the meeting's
    // waiting-room toggle is off. Re-join with the stable guest token until
    // the host admits them, so the room can connect with a LiveKit token.
    let attempts = 0;
    while (!joinData.admitted) {
      const guestToken = joinData.guest_token;
      if (!guestToken) {
        throw new Error('Missing guest token. Please try again.');
      }
      if (attempts >= 36) {
        throw new Error('Still waiting for the host to admit you. Please try again.');
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
      joinData = await meetingsApi.join(mtg.id, { guest_token: guestToken });
      if (joinData.waiting_status === 'rejected') {
        throw new Error('You were rejected from this meeting.');
      }
      attempts += 1;
    }

    setScreen({ kind: 'meeting', joinData, mode: 'video' });
  };

  const teammates: DialPerson[] = useMemo(() => {
    const byId = new Map<string, DialPerson>();
    if (me) {
      byId.set(me.id, {
        id: me.id,
        display_name: me.display_name,
        email: me.email,
        avatar_url: me.avatar_url,
        role_label: 'You • Personal Notes',
        online: true,
      });
    }
    for (const u of globalUsers) {
      if (u.id === me?.id || u.status !== 'active' || isPlaceholderUser(u)) continue;
      byId.set(u.id, {
        id: u.id,
        display_name: u.display_name,
        email: u.email,
        avatar_url: u.avatar_url,
        role_label: 'Studio Member',
        online: true,
      });
    }
    for (const m of members) {
      if (m.user_id === me?.id || isPlaceholderUser(m)) continue;
      byId.set(m.user_id, {
        id: m.user_id,
        display_name: m.display_name,
        email: m.email,
        avatar_url: m.avatar_url,
        role_label: m.role.charAt(0).toUpperCase() + m.role.slice(1),
        online: true,
      });
    }
    return Array.from(byId.values());
  }, [globalUsers, members, me]);

  const knownUsers: UserProfile[] = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of globalUsers) {
      if (!isPlaceholderUser(u)) map.set(u.id, u);
    }
    for (const m of members) {
      if (!map.has(m.user_id) && !isPlaceholderUser(m)) {
        map.set(m.user_id, {
          id: m.user_id,
          email: m.email,
          email_verified: true,
          display_name: m.display_name,
          avatar_url: m.avatar_url,
          status: 'active',
          created_at: m.created_at,
        });
      }
    }
    return Array.from(map.values());
  }, [globalUsers, members]);

  const sharedFiles = useMemo(() => {
    const items: Array<{
      attachment: AttachmentInfo;
      conversationId: string;
      conversationTitle: string;
    }> = [];
    for (const c of conversations) {
      for (const att of c.last_message?.attachments ?? []) {
        items.push({
          attachment: att,
          conversationId: c.id,
          conversationTitle: c.title || 'Studio Chat',
        });
      }
    }
    return items;
  }, [conversations]);

  const openChatWithPerson = async (person: DialPerson) => {
    setGlobalError(null);
    const existing = conversations.find(
      (c) =>
        c.kind === 'dm' &&
        c.participants?.some((p) => p.user_id === person.id)
    );
    if (existing) {
      setScreen({ kind: 'chat', conversation: existing, person });
      return;
    }
    try {
      const created = await conversationsApi.createDm(person.id);
      setConversations((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setScreen({ kind: 'chat', conversation: created, person });
    } catch (err) {
      setGlobalError(
        err instanceof ApiError ? err.message : `Could not open chat with ${person.display_name}.`
      );
    }
  };

  const ensureWorkspaceId = useCallback(async (): Promise<string> => {
    if (activeWorkspaceId) return activeWorkspaceId;
    const existing = await workspacesApi.list();
    if (existing.length > 0) {
      const id = existing[0].workspace.id;
      setWorkspaces(existing);
      setActiveWorkspaceId(id);
      return id;
    }
    const slug = `studio-${Math.random().toString(36).slice(2, 8)}`;
    const created = await workspacesApi.create({ name: 'OdinMeet Studio', slug });
    setWorkspaces([{ workspace: created, role: 'owner' }]);
    setActiveWorkspaceId(created.id);
    return created.id;
  }, [activeWorkspaceId]);

  const handleStartCall = async (
    mode: 'audio' | 'video' | 'screen',
    title: string,
    options?: { conversationId?: string; inviteeEmails?: string[] }
  ) => {
    try {
      const workspaceId = await ensureWorkspaceId();
      const mtg = await meetingsApi.create({
        workspace_id: workspaceId,
        title,
        meeting_type: 'instant',
        allow_screen_share: true,
        allow_chat: true,
        ...(options?.inviteeEmails?.length ? { invitee_emails: options.inviteeEmails } : {}),
      });
      if (options?.conversationId) {
        const label = mode === 'audio' ? 'Audio Call' : mode === 'screen' ? 'Screen Share' : 'Video Call';
        conversationsApi
          .sendMessage(options.conversationId, {
            body: `Started a ${label}: ${mtg.title}\nJoin Code: ${mtg.join_code}`,
          })
          .catch(() => {});
      }
      const joinData = await meetingsApi.join(mtg.id, {});
      setMeetings((prev) => [mtg, ...prev]);
      setScreen({ kind: 'meeting', joinData, mode });
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Failed to start LiveKit meeting.');
    }
  };

  const handleCreateMeetingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewMeetingOpen(false);
    await handleStartCall('video', meetingTitleInput.trim() || 'Studio Call');
  };

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupTitleInput.trim() || selectedGroupIds.length === 0) return;
    try {
      const conv = await conversationsApi.createGroup(groupTitleInput.trim(), selectedGroupIds);
      setConversations((prev) => [conv, ...prev]);
      setNewGroupOpen(false);
      setGroupTitleInput('');
      setSelectedGroupIds([]);
      setScreen({ kind: 'chat', conversation: conv, person: null });
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Failed to create group chat.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await usersApi.updateMe({ display_name: profileNameInput.trim() });
      setMe(updated);
      setSettingsOpen(false);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Failed to update profile.');
    }
  };

  const handleLogout = async () => {
    await authApi.logout();
    setSettingsOpen(false);
    setMe(null);
    setScreen({ kind: 'home' });
  };

  if (booting) {
    return (
      <div className="studio-bg" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div style={{ fontSize: 14, color: 'var(--text-secondary)', fontWeight: 500 }}>
          Connecting to OdinMeet Studio…
        </div>
      </div>
    );
  }

  if (!me && screen.kind !== 'meeting') {
    return <AuthView onAuthenticated={handleAuthenticated} onJoinByCode={handleJoinByCode} />;
  }

  return (
    <>
      {globalError && (
        <div
          className="error-banner"
          role="alert"
          style={{ position: 'fixed', top: 14, left: '50%', transform: 'translateX(-50%)', zIndex: 50 }}
        >
          <span>{globalError}</span>
          <button
            type="button"
            onClick={() => setGlobalError(null)}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit' }}
            aria-label="Dismiss error"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {screen.kind === 'meeting' && (
        <MeetingRoom
          joinData={screen.joinData}
          initialMode={screen.mode}
          onLeave={() => setScreen({ kind: 'home' })}
        />
      )}

      {screen.kind === 'chat' && me && (
        <ChatView
          me={me}
          conversation={screen.conversation}
          teammates={teammates}
          activePerson={screen.person}
          onBackHome={() => setScreen({ kind: 'home' })}
          onOpenSearch={() => setPaletteOpen(true)}
          onSelectTeammate={(p) => void openChatWithPerson(p)}
          onStartCall={(mode, title) => {
            const inviteeEmails = screen.person?.email ? [screen.person.email] : undefined;
            void handleStartCall(mode, title, {
              conversationId: screen.conversation.id,
              inviteeEmails,
            });
          }}
          onJoinMeetingCode={async (code) => {
            try {
              const mtg = await meetingsApi.getByCode(code);
              const joinData = await meetingsApi.join(mtg.id, {});
              setScreen({ kind: 'meeting', joinData, mode: 'video' });
            } catch (err) {
              setGlobalError(err instanceof ApiError ? err.message : 'Unable to join meeting.');
            }
          }}
        />
      )}

      {screen.kind === 'home' && me && (
        <HomeHub
          me={me}
          teammates={teammates}
          conversations={conversations}
          onOpenChatWithPerson={(p) => void openChatWithPerson(p)}
          onOpenConversation={(conv) => setScreen({ kind: 'chat', conversation: conv, person: null })}
          onOpenSearch={() => setPaletteOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {me && (
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          knownUsers={knownUsers}
          meetings={meetings}
          sharedFiles={sharedFiles}
          onSelectUser={(u) =>
            void openChatWithPerson({
              id: u.id,
              display_name: u.display_name,
              email: u.email,
              avatar_url: u.avatar_url,
              online: u.status === 'active',
            })
          }
          onJoinMeeting={async (m) => {
            try {
              const joinData = await meetingsApi.join(m.id, {});
              setScreen({ kind: 'meeting', joinData, mode: 'video' });
            } catch (err) {
              setGlobalError(err instanceof ApiError ? err.message : 'Unable to join meeting.');
            }
          }}
          onOpenFile={(item) => {
            const conv = conversations.find((c) => c.id === item.conversationId);
            if (conv) setScreen({ kind: 'chat', conversation: conv, person: null });
          }}
          onOpenNewMeeting={() => setNewMeetingOpen(true)}
          onOpenNewGroup={() => setNewGroupOpen(true)}
        />
      )}

      {/* Settings Modal */}
      <dialog ref={settingsDialogRef} aria-labelledby="settings-title">
        <div style={{ padding: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h1 id="settings-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              Studio Settings
            </h1>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close settings"
            >
              <X size={15} />
            </button>
          </div>

          <form onSubmit={handleSaveProfile} style={{ display: 'grid', gap: 14 }}>
            <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
              Display Name
              <input
                type="text"
                required
                value={profileNameInput}
                onChange={(e) => setProfileNameInput(e.target.value)}
                style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border-subtle)' }}
              />
            </label>

            {workspaces.length > 0 && (
              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
                Active Workspace
                <select
                  value={activeWorkspaceId ?? ''}
                  onChange={(e) => {
                    const wsId = e.target.value;
                    setActiveWorkspaceId(wsId);
                    workspacesApi.members(wsId).then(setMembers).catch(() => {});
                  }}
                  style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border-subtle)' }}
                >
                  {workspaces.map((w) => (
                    <option key={w.workspace.id} value={w.workspace.id}>
                      {w.workspace.name} ({w.role})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
              <button
                type="button"
                className="pill-btn"
                onClick={() => void handleLogout()}
                style={{ color: 'var(--danger)' }}
              >
                Sign Out
              </button>
              <button type="submit" className="pill-btn pill-btn-primary">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* New Meeting Modal */}
      <dialog ref={newMeetingDialogRef} aria-labelledby="new-meeting-title">
        <form onSubmit={handleCreateMeetingSubmit} style={{ padding: 22, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 id="new-meeting-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              Start Studio Meeting
            </h1>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={() => setNewMeetingOpen(false)}
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>

          <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
            Meeting Title
            <input
              type="text"
              required
              value={meetingTitleInput}
              onChange={(e) => setMeetingTitleInput(e.target.value)}
              style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border-subtle)' }}
            />
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="pill-btn" onClick={() => setNewMeetingOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="pill-btn pill-btn-primary">
              Launch Room
            </button>
          </div>
        </form>
      </dialog>

      {/* New Group Chat Modal */}
      <dialog ref={newGroupDialogRef} aria-labelledby="new-group-title">
        <form onSubmit={handleCreateGroupSubmit} style={{ padding: 22, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 id="new-group-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              New Group Chat
            </h1>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={() => setNewGroupOpen(false)}
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>

          <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
            Group Name
            <input
              type="text"
              required
              value={groupTitleInput}
              onChange={(e) => setGroupTitleInput(e.target.value)}
              placeholder="Design & Audio Sync"
              style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border-subtle)' }}
            />
          </label>

          <fieldset style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 10 }}>
            <legend style={{ fontSize: 12, fontWeight: 600, padding: '0 6px' }}>Select Members</legend>
            <div style={{ display: 'grid', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
              {teammates.map((t) => (
                <label key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={selectedGroupIds.includes(t.id)}
                    onChange={(e) =>
                      setSelectedGroupIds((prev) =>
                        e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                      )
                    }
                  />
                  {t.display_name}
                </label>
              ))}
            </div>
          </fieldset>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="pill-btn" onClick={() => setNewGroupOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="pill-btn pill-btn-primary">
              Create Group
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export default App;

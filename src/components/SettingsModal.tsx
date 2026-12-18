import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  Calendar,
  Camera,
  KeyRound,
  LogOut,
  Shield,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { PRESENCE_OPTIONS, normalizePresenceKey } from '../lib/presence';
import {
  ApiError,
  adminApi,
  authApi,
  calendarApi,
  notificationsApi,
  usersApi,
  workspacesApi,
} from '../lib/api';
import type {
  AdminConversationView,
  AdminOverviewStats,
  AdminUserView,
  AdminWorkspaceView,
  AuditLog,
  CalendarConnection,
  ExternalCalendarProvider,
  Meeting,
  NotificationJob,
  PresenceStatus,
  PushSubscriptionRecord,
  UserProfile,
  UserSession,
  WorkspaceInvitation,
  WorkspaceMemberDetail,
  WorkspaceRole,
  WorkspaceWithRole,
} from '../types/api';

export type SettingsTab = 'profile' | 'security' | 'workspaces' | 'integrations' | 'admin';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  user: UserProfile;
  workspaces: WorkspaceWithRole[];
  activeWorkspaceId: string | null;
  myPresence: PresenceStatus;
  soundEnabled: boolean;
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onPresenceChange: (status: PresenceStatus) => void;
  onToggleSound: () => void;
  onWorkspacesChanged: (nextList: WorkspaceWithRole[], selectId?: string) => void;
  onLogout: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'profile',
  user,
  workspaces,
  activeWorkspaceId,
  myPresence,
  soundEnabled,
  onClose,
  onUserUpdated,
  onPresenceChange,
  onToggleSound,
  onWorkspacesChanged,
  onLogout,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Profile
  const [displayName, setDisplayName] = useState(user.display_name);
  const [verifyToken, setVerifyToken] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  // Security & Notifications
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [notifications, setNotifications] = useState<NotificationJob[]>([]);

  // Workspaces
  const [newWsName, setNewWsName] = useState('');
  const [renameWsName, setRenameWsName] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('member');
  const [wsMembers, setWsMembers] = useState<WorkspaceMemberDetail[]>([]);
  const [wsInvites, setWsInvites] = useState<WorkspaceInvitation[]>([]);
  const [wsAuditLogs, setWsAuditLogs] = useState<AuditLog[]>([]);

  // Integrations (Calendar + Push)
  const [calendarConns, setCalendarConns] = useState<CalendarConnection[]>([]);
  const [pushSubs, setPushSubs] = useState<PushSubscriptionRecord[]>([]);
  const [pushEndpoint, setPushEndpoint] = useState('');
  const [pushKind, setPushKind] = useState<'web_push' | 'fcm' | 'apns'>('web_push');
  const [pushToken, setPushToken] = useState('');

  // Admin
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminOverview, setAdminOverview] = useState<AdminOverviewStats | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminUserView[]>([]);
  const [adminWorkspaces, setAdminWorkspaces] = useState<AdminWorkspaceView[]>([]);
  const [adminMeetings, setAdminMeetings] = useState<Meeting[]>([]);
  const [adminConversations, setAdminConversations] = useState<AdminConversationView[]>([]);
  const [adminLogs, setAdminLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    setDisplayName(user.display_name);
  }, [user]);

  const activeWs = workspaces.find((w) => w.workspace.id === activeWorkspaceId) || workspaces[0];

  useEffect(() => {
    if (activeWs) {
      setRenameWsName(activeWs.workspace.name);
    }
  }, [activeWs]);

  const clearAlerts = () => {
    setErrorMsg(null);
    setStatusMsg(null);
  };

  // Probe admin capability once when opened
  useEffect(() => {
    if (!open) return;
    adminApi
      .overview()
      .then((ov) => {
        setIsAdmin(true);
        setAdminOverview(ov);
      })
      .catch(() => setIsAdmin(false));
  }, [open]);

  const loadTabDetails = useCallback(async () => {
    if (!open) return;
    try {
      if (tab === 'security') {
        const [sessList, notifList] = await Promise.all([
          authApi.listSessions(),
          notificationsApi.list().catch(() => []),
        ]);
        setSessions(sessList);
        setNotifications(notifList);
      } else if (tab === 'workspaces' && activeWs) {
        const wsId = activeWs.workspace.id;
        const [mList, iList, aList] = await Promise.all([
          workspacesApi.members(wsId).catch(() => []),
          workspacesApi.listInvitations(wsId).catch(() => []),
          workspacesApi.auditLogs(wsId, 30).catch(() => []),
        ]);
        setWsMembers(mList);
        setWsInvites(iList);
        setWsAuditLogs(aList);
      } else if (tab === 'integrations') {
        const [conns, subs] = await Promise.all([
          calendarApi.connections().catch(() => []),
          notificationsApi.listPushSubscriptions().catch(() => []),
        ]);
        setCalendarConns(conns);
        setPushSubs(subs);
      } else if (tab === 'admin' && isAdmin) {
        const [ov, uList, wList, mList, cList, lList] = await Promise.all([
          adminApi.overview(),
          adminApi.listUsers(30),
          adminApi.listWorkspaces(30),
          adminApi.listMeetings(30),
          adminApi.listConversations(30),
          adminApi.auditLogs(30),
        ]);
        setAdminOverview(ov);
        setAdminUsers(uList);
        setAdminWorkspaces(wList);
        setAdminMeetings(mList);
        setAdminConversations(cList);
        setAdminLogs(lList);
      }
    } catch {
      // Non-fatal
    }
  }, [open, tab, activeWs, isAdmin]);

  useEffect(() => {
    void loadTabDetails();
  }, [loadTabDetails]);

  if (!open) return null;

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please choose an image file (PNG, JPG, WebP, or GIF).');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Profile picture must be 5 MB or smaller.');
      e.target.value = '';
      return;
    }
    clearAlerts();
    setUploadingAvatar(true);
    try {
      const updated = await usersApi.uploadAvatar(file);
      onUserUpdated(updated);
      setStatusMsg('Profile picture updated.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to upload profile picture.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    clearAlerts();
    setUploadingAvatar(true);
    try {
      const updated = await usersApi.removeAvatar();
      onUserUpdated(updated);
      setStatusMsg('Profile picture removed.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to remove profile picture.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setBusy(true);
    try {
      const updated = await usersApi.updateMe({
        display_name: displayName.trim(),
      });
      onUserUpdated(updated);
      setStatusMsg('Profile saved.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!verifyToken.trim()) return;
    clearAlerts();
    setBusy(true);
    try {
      const ack = await authApi.verifyEmail(verifyToken.trim());
      const fresh = await usersApi.me();
      onUserUpdated(fresh);
      setVerifyToken('');
      setStatusMsg(ack.message || 'Email verified.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setBusy(true);
    try {
      const ack = await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setStatusMsg(ack.message || 'Password updated.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to update password.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    clearAlerts();
    try {
      await authApi.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setStatusMsg('Session revoked.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to revoke session.');
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    clearAlerts();
    setBusy(true);
    try {
      const created = await workspacesApi.create(newWsName.trim());
      const list = await workspacesApi.list();
      onWorkspacesChanged(list, created.workspace.id);
      setNewWsName('');
      setStatusMsg(`Workspace "${created.workspace.name}" created.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed creating workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleRenameWorkspace = async () => {
    if (!activeWs || !renameWsName.trim()) return;
    clearAlerts();
    try {
      await workspacesApi.update(activeWs.workspace.id, { name: renameWsName.trim() });
      const list = await workspacesApi.list();
      onWorkspacesChanged(list, activeWs.workspace.id);
      setStatusMsg('Workspace renamed.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed renaming workspace.');
    }
  };

  const handleAcceptInvite = async () => {
    if (!inviteToken.trim()) return;
    clearAlerts();
    try {
      const joined = await workspacesApi.acceptInvitation(inviteToken.trim());
      const list = await workspacesApi.list();
      onWorkspacesChanged(list, joined.workspace.id);
      setInviteToken('');
      setStatusMsg(`Joined "${joined.workspace.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Invalid or expired invite token.');
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWs || !inviteEmail.trim()) return;
    clearAlerts();
    try {
      const res = await workspacesApi.inviteMember(
        activeWs.workspace.id,
        inviteEmail.trim(),
        inviteRole
      );
      setInviteEmail('');
      setWsInvites((prev) => [res.invitation, ...prev]);
      setStatusMsg(
        res.invitation_token_dev
          ? `Invited ${res.invitation.email}. Dev token: ${res.invitation_token_dev}`
          : `Invitation sent to ${res.invitation.email}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed inviting member.');
    }
  };

  const handleConnectCalendar = async (provider: ExternalCalendarProvider) => {
    clearAlerts();
    try {
      const redirectUri = `${window.location.origin}/calendar/callback`;
      const authz = await calendarApi.authorize(provider, redirectUri);
      window.sessionStorage.setItem('odinmeet_calendar_provider', provider);
      window.location.href = authz.url;
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : `Unable to connect ${provider} calendar.`
      );
    }
  };

  const handleDisconnectCalendar = async (provider: ExternalCalendarProvider) => {
    clearAlerts();
    try {
      await calendarApi.disconnect(provider);
      setCalendarConns((prev) => prev.filter((c) => c.provider !== provider));
      setStatusMsg(`Disconnected ${provider} calendar.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed disconnecting calendar.');
    }
  };

  const handleAddPushSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pushEndpoint.trim()) return;
    clearAlerts();
    try {
      const created = await notificationsApi.upsertPushSubscription({
        kind: pushKind,
        endpoint: pushEndpoint.trim(),
        device_token: pushToken.trim() || undefined,
      });
      setPushSubs((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setPushEndpoint('');
      setPushToken('');
      setStatusMsg('Push subscription registered.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed registering push endpoint.');
    }
  };

  const handleEnableBrowserPush = async () => {
    clearAlerts();
    if (!('Notification' in window)) {
      setErrorMsg('Browser notifications are not supported here.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      setErrorMsg('Browser notification permission was denied.');
      return;
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        const json = sub.toJSON();
        const saved = await notificationsApi.upsertPushSubscription({
          kind: 'web_push',
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh,
          auth_secret: json.keys?.auth,
        });
        setPushSubs((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
        setStatusMsg('Browser Web Push subscription synced.');
        return;
      }
    }
    setStatusMsg('Browser notification permission granted. Register a Web Push / FCM / APNs endpoint below.');
  };

  return (
    <dialog
      open
      className="studio-dialog"
      style={{ border: 'none', padding: 0, margin: 0, background: 'transparent' }}
      onClose={onClose}
    >
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(17, 24, 20, 0.35)',
          backdropFilter: 'blur(4px)',
          display: 'grid',
          placeItems: 'center',
          zIndex: 60,
          padding: 16,
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 620,
            maxHeight: '88vh',
            display: 'flex',
            flexDirection: 'column',
            background: '#ffffff',
            borderRadius: 20,
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Studio Settings</h2>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={onClose}
              aria-label="Close settings"
            >
              <X size={15} />
            </button>
          </div>

          {/* Pill Tabs */}
          <div
            style={{
              display: 'flex',
              gap: 6,
              padding: '10px 20px',
              background: 'var(--bg-sage-soft)',
              borderBottom: '1px solid var(--border-subtle)',
              flexWrap: 'wrap',
            }}
          >
            {(
              [
                ['profile', 'Profile', <UserCheck key="u" size={13} />],
                ['security', 'Security & Alerts', <KeyRound key="k" size={13} />],
                ['workspaces', 'Workspaces', <Building2 key="b" size={13} />],
                ['integrations', 'Calendar & Push', <Calendar key="c" size={13} />],
                ...(isAdmin ? [['admin', 'Admin', <Shield key="a" size={13} />] as const] : []),
              ] as const
            ).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                className={`pill-btn ${tab === id ? 'pill-btn-primary' : ''}`}
                style={{ padding: '5px 12px', fontSize: 12 }}
                onClick={() => {
                  setTab(id);
                  clearAlerts();
                }}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>

          {/* Body */}
          <div style={{ padding: 20, overflowY: 'auto', display: 'grid', gap: 16 }}>
            {errorMsg && (
              <div className="error-banner" role="alert">
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit' }}
                >
                  <X size={14} />
                </button>
              </div>
            )}
            {statusMsg && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 12,
                  background: 'var(--accent-green-light)',
                  color: 'var(--accent-green)',
                  border: '1px solid var(--border-strong)',
                  fontSize: 12.5,
                  wordBreak: 'break-word',
                }}
              >
                {statusMsg}
              </div>
            )}

            {tab === 'profile' && (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 16,
                    flexWrap: 'wrap',
                    padding: '12px 14px',
                    borderRadius: 14,
                    background: 'var(--bg-sage-soft)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Avatar
                    name={displayName || user.display_name}
                    avatarUrl={user.avatar_url}
                    size={64}
                  />
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>
                      Profile Picture
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 8 }}>
                      Upload a photo from your device (PNG, JPG, WebP, GIF up to 5 MB).
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                        style={{ display: 'none' }}
                        onChange={(e) => void handleAvatarFileChange(e)}
                      />
                      <button
                        type="button"
                        disabled={uploadingAvatar || busy}
                        onClick={() => avatarFileInputRef.current?.click()}
                        className="pill-btn pill-btn-primary"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                      >
                        <Camera size={13} />
                        <span>{uploadingAvatar ? 'Uploading…' : user.avatar_url ? 'Change Photo' : 'Upload Photo'}</span>
                      </button>
                      {user.avatar_url && (
                        <button
                          type="button"
                          disabled={uploadingAvatar || busy}
                          onClick={() => void handleRemoveAvatar()}
                          className="pill-btn"
                          style={{
                            padding: '6px 12px',
                            fontSize: 12,
                            color: '#BA1A1A',
                            borderColor: 'rgba(186, 26, 26, 0.35)',
                          }}
                        >
                          <Trash2 size={13} />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSaveProfile} style={{ display: 'grid', gap: 12 }}>
                  <label style={labelStyle}>
                    Display Name
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      style={dialogInputStyle}
                    />
                  </label>
                  <label style={labelStyle}>
                    Status
                    <select
                      value={normalizePresenceKey(myPresence)}
                      onChange={(e) => onPresenceChange(e.target.value as PresenceStatus)}
                      style={dialogInputStyle}
                    >
                      {PRESENCE_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.emoji} {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <button
                      type="button"
                      className="pill-btn"
                      onClick={onToggleSound}
                    >
                      {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                      Dial Audio: {soundEnabled ? 'On' : 'Muted'}
                    </button>

                    <button type="submit" disabled={busy} className="pill-btn pill-btn-primary">
                      Save Profile
                    </button>
                  </div>
                </form>

                {!user.email_verified && (
                  <div style={sectionBoxStyle}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>Verify Email ({user.email})</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="text"
                        value={verifyToken}
                        onChange={(e) => setVerifyToken(e.target.value)}
                        placeholder="Paste email verification token"
                        style={{ ...dialogInputStyle, flex: 1 }}
                      />
                      <button type="button" className="pill-btn pill-btn-primary" onClick={() => void handleVerifyEmail()}>
                        Verify
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Signed in as {user.email} {user.email_verified ? '• Verified' : '• Unverified'}
                  </span>
                  <button
                    type="button"
                    className="pill-btn"
                    style={{ color: 'var(--danger)' }}
                    onClick={onLogout}
                  >
                    <LogOut size={14} /> Sign Out
                  </button>
                </div>
              </>
            )}

            {tab === 'security' && (
              <>
                <form onSubmit={handleChangePassword} style={sectionBoxStyle}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Change Password</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      style={dialogInputStyle}
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (8+ chars)"
                      style={dialogInputStyle}
                    />
                    <button type="submit" disabled={busy} className="pill-btn pill-btn-primary">
                      Update
                    </button>
                  </div>
                </form>

                <div style={sectionBoxStyle}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Active Sessions ({sessions.length})</div>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
                    {sessions.map((s) => (
                      <div key={s.id} style={rowCardStyle}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                            {s.device_name || 'Studio Session'}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                            {s.ip_address || 'Unknown IP'} • Last seen{' '}
                            {new Date(s.last_seen_at).toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="pill-btn"
                          style={{ color: 'var(--danger)', fontSize: 11.5, padding: '4px 10px' }}
                          onClick={() => void handleRevokeSession(s.id)}
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={sectionBoxStyle}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    Recent Notifications ({notifications.length})
                  </div>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>No notifications yet.</div>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <div key={n.id} style={rowCardStyle}>
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 600 }}>{n.kind}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                              {n.status} • {new Date(n.created_at).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}

            {tab === 'workspaces' && (
              <>
                <div style={sectionBoxStyle}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Switch or Rename Workspace</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <select
                      value={activeWs?.workspace.id || ''}
                      onChange={(e) => onWorkspacesChanged(workspaces, e.target.value)}
                      style={{ ...dialogInputStyle, flex: 1 }}
                    >
                      {workspaces.map((w) => (
                        <option key={w.workspace.id} value={w.workspace.id}>
                          {w.workspace.name} ({w.role})
                        </option>
                      ))}
                    </select>
                    {activeWs && ['owner', 'admin'].includes(activeWs.role) && (
                      <>
                        <input
                          type="text"
                          value={renameWsName}
                          onChange={(e) => setRenameWsName(e.target.value)}
                          style={{ ...dialogInputStyle, width: 150 }}
                        />
                        <button type="button" className="pill-btn" onClick={() => void handleRenameWorkspace()}>
                          Rename
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <form onSubmit={handleCreateWorkspace} style={sectionBoxStyle}>
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>New Workspace</div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        required
                        value={newWsName}
                        onChange={(e) => setNewWsName(e.target.value)}
                        placeholder="Design Studio"
                        style={{ ...dialogInputStyle, flex: 1 }}
                      />
                      <button type="submit" disabled={busy} className="pill-btn pill-btn-primary">
                        Create
                      </button>
                    </div>
                  </form>

                  <div style={sectionBoxStyle}>
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>Accept Invitation</div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        value={inviteToken}
                        onChange={(e) => setInviteToken(e.target.value)}
                        placeholder="Paste invite token"
                        style={{ ...dialogInputStyle, flex: 1 }}
                      />
                      <button type="button" className="pill-btn" onClick={() => void handleAcceptInvite()}>
                        Join
                      </button>
                    </div>
                  </div>
                </div>

                {activeWs && (
                  <>
                    {['owner', 'admin'].includes(activeWs.role) && (
                      <form onSubmit={handleInviteMember} style={sectionBoxStyle}>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>Invite Member to {activeWs.workspace.name}</div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            type="email"
                            required
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            placeholder="teammate@company.com"
                            style={{ ...dialogInputStyle, flex: 1 }}
                          />
                          <select
                            value={inviteRole}
                            onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
                            style={{ ...dialogInputStyle, width: 100 }}
                          >
                            <option value="member">Member</option>
                            <option value="admin">Admin</option>
                            <option value="guest">Guest</option>
                          </select>
                          <button type="submit" className="pill-btn pill-btn-primary">
                            Invite
                          </button>
                        </div>
                      </form>
                    )}

                    <div style={sectionBoxStyle}>
                      <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                        Members ({wsMembers.length})
                      </div>
                      <div style={{ display: 'grid', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
                        {wsMembers.map((m) => (
                          <div key={m.id} style={rowCardStyle}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12.5, fontWeight: 600 }}>{m.display_name}</div>
                              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                                {m.email} • {m.role}
                              </div>
                            </div>
                            {['owner', 'admin'].includes(activeWs.role) &&
                              m.user_id !== user.id &&
                              m.role !== 'owner' && (
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <select
                                    value={m.role}
                                    onChange={(e) =>
                                      void workspacesApi
                                        .changeMemberRole(
                                          activeWs.workspace.id,
                                          m.user_id,
                                          e.target.value as WorkspaceRole
                                        )
                                        .then(() => void loadTabDetails())
                                        .catch((err) =>
                                          setErrorMsg(err instanceof ApiError ? err.message : 'Failed updating role.')
                                        )
                                    }
                                    style={{ ...dialogInputStyle, padding: '4px 6px', fontSize: 11.5 }}
                                  >
                                    <option value="member">member</option>
                                    <option value="admin">admin</option>
                                    <option value="guest">guest</option>
                                  </select>
                                  {activeWs.role === 'owner' && (
                                    <button
                                      type="button"
                                      className="pill-btn"
                                      style={{ fontSize: 11, padding: '3px 8px' }}
                                      onClick={() =>
                                        void workspacesApi
                                          .transferOwnership(activeWs.workspace.id, m.user_id)
                                          .then(() => workspacesApi.list())
                                          .then((l) => onWorkspacesChanged(l, activeWs.workspace.id))
                                          .catch((err) =>
                                            setErrorMsg(err instanceof ApiError ? err.message : 'Transfer failed.')
                                          )
                                      }
                                    >
                                      Make Owner
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="pill-btn"
                                    style={{ color: 'var(--danger)', padding: '4px 8px', fontSize: 11 }}
                                    onClick={() =>
                                      void workspacesApi
                                        .removeMember(activeWs.workspace.id, m.user_id)
                                        .then(() => void loadTabDetails())
                                        .catch((err) =>
                                          setErrorMsg(err instanceof ApiError ? err.message : 'Remove failed.')
                                        )
                                    }
                                  >
                                    Remove
                                  </button>
                                </div>
                              )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {wsInvites.length > 0 && (
                      <div style={sectionBoxStyle}>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>Invitations ({wsInvites.length})</div>
                        {wsInvites.slice(0, 6).map((inv) => (
                          <div key={inv.id} style={rowCardStyle}>
                            <span style={{ fontSize: 12 }}>
                              {inv.email} ({inv.role}) — {inv.status}
                            </span>
                            {inv.status === 'pending' && ['owner', 'admin'].includes(activeWs.role) && (
                              <button
                                type="button"
                                className="pill-btn"
                                style={{ fontSize: 11, color: 'var(--danger)', padding: '3px 8px' }}
                                onClick={() =>
                                  void workspacesApi
                                    .revokeInvitation(activeWs.workspace.id, inv.id)
                                    .then(() => void loadTabDetails())
                                }
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {wsAuditLogs.length > 0 && (
                      <div style={sectionBoxStyle}>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>Workspace Audit Log</div>
                        <div style={{ display: 'grid', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
                          {wsAuditLogs.slice(0, 12).map((l) => (
                            <div key={l.id} style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                              <strong>{l.action}</strong> ({l.target_type}) •{' '}
                              {new Date(l.created_at).toLocaleString()}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {tab === 'integrations' && (
              <>
                <div style={sectionBoxStyle}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>External Calendar Sync</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Connect Google Calendar or Microsoft Outlook to automatically sync scheduled meetings.
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(['google', 'microsoft'] as const).map((provider) => {
                      const existing = calendarConns.find((c) => c.provider === provider);
                      return existing ? (
                        <button
                          key={provider}
                          type="button"
                          className="pill-btn"
                          onClick={() => void handleDisconnectCalendar(provider)}
                        >
                          <Calendar size={14} /> Disconnect {provider} (
                          {existing.external_email || 'connected'})
                        </button>
                      ) : (
                        <button
                          key={provider}
                          type="button"
                          className="pill-btn pill-btn-primary"
                          onClick={() => void handleConnectCalendar(provider)}
                        >
                          <Calendar size={14} /> Connect {provider === 'google' ? 'Google' : 'Microsoft'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={sectionBoxStyle}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>
                      Push Subscriptions ({pushSubs.length})
                    </div>
                    <button type="button" className="pill-btn" onClick={() => void handleEnableBrowserPush()}>
                      <Bell size={13} /> Enable Browser Alerts
                    </button>
                  </div>
                  <form onSubmit={handleAddPushSub} style={{ display: 'grid', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select
                        value={pushKind}
                        onChange={(e) => setPushKind(e.target.value as 'web_push' | 'fcm' | 'apns')}
                        style={{ ...dialogInputStyle, width: 115 }}
                      >
                        <option value="web_push">Web Push</option>
                        <option value="fcm">FCM</option>
                        <option value="apns">APNs</option>
                      </select>
                      <input
                        type="url"
                        required
                        value={pushEndpoint}
                        onChange={(e) => setPushEndpoint(e.target.value)}
                        placeholder="https://push.endpoint/..."
                        style={{ ...dialogInputStyle, flex: 1 }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        value={pushToken}
                        onChange={(e) => setPushToken(e.target.value)}
                        placeholder="Device token (optional for FCM/APNs)"
                        style={{ ...dialogInputStyle, flex: 1 }}
                      />
                      <button type="submit" className="pill-btn pill-btn-primary">
                        Register
                      </button>
                    </div>
                  </form>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 130, overflowY: 'auto' }}>
                    {pushSubs.map((sub) => (
                      <div key={sub.id} style={rowCardStyle}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>{sub.kind}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {sub.endpoint}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="icon-circle-btn"
                          style={{ width: 28, height: 28, color: 'var(--danger)' }}
                          onClick={() =>
                            void notificationsApi
                              .deletePushSubscription(sub.id)
                              .then(() => setPushSubs((prev) => prev.filter((p) => p.id !== sub.id)))
                          }
                          aria-label="Delete push subscription"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'admin' && isAdmin && (
              <>
                {adminOverview && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8 }}>
                    {[
                      ['Users', adminOverview.total_users],
                      ['Workspaces', adminOverview.total_workspaces],
                      ['Live Meetings', adminOverview.live_meetings],
                      ['Messages', adminOverview.total_messages_count],
                    ].map(([k, v]) => (
                      <div key={String(k)} style={{ ...sectionBoxStyle, textAlign: 'center', padding: 10 }}>
                        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--accent-green)' }}>{v}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{k}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div style={sectionBoxStyle}>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>Platform Users ({adminUsers.length})</div>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
                    {adminUsers.map((u) => (
                      <div key={u.id} style={rowCardStyle}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>
                            {u.display_name} {u.is_platform_admin ? '• Admin' : ''}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                            {u.email} • {u.status}
                          </div>
                        </div>
                        {u.id !== user.id && (
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="pill-btn"
                              style={{ fontSize: 11, padding: '3px 8px' }}
                              onClick={() =>
                                void adminApi
                                  .forceLogoutUser(u.id)
                                  .then((ack) => setStatusMsg(ack.message))
                              }
                            >
                              Force Logout
                            </button>
                            <button
                              type="button"
                              className="pill-btn"
                              style={{ fontSize: 11, padding: '3px 8px', color: 'var(--danger)' }}
                              onClick={() =>
                                void adminApi
                                  .updateUser(u.id, {
                                    status: u.status === 'suspended' ? 'active' : 'suspended',
                                  })
                                  .then(() => void loadTabDetails())
                              }
                            >
                              {u.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                            </button>
                            <button
                              type="button"
                              className="pill-btn"
                              style={{ fontSize: 11, padding: '3px 8px', color: 'var(--danger)' }}
                              onClick={() => {
                                if (!window.confirm(`Delete user ${u.display_name} (${u.email})?`)) return;
                                void adminApi
                                  .deleteUser(u.id)
                                  .then((ack) => {
                                    setStatusMsg(ack.message);
                                    void loadTabDetails();
                                  })
                                  .catch((err) =>
                                    setErrorMsg(err instanceof ApiError ? err.message : 'Delete failed.')
                                  );
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div style={sectionBoxStyle}>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                    Meetings ({adminMeetings.length}) • Workspaces ({adminWorkspaces.length}) • Chats ({adminConversations.length})
                  </div>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 130, overflowY: 'auto' }}>
                    {adminMeetings.map((m) => (
                      <div key={m.id} style={rowCardStyle}>
                        <span style={{ fontSize: 12 }}>
                          {m.title} ({m.join_code}) — {m.status}
                        </span>
                        {m.status === 'live' && (
                          <button
                            type="button"
                            className="pill-btn"
                            style={{ fontSize: 11, color: 'var(--danger)', padding: '3px 8px' }}
                            onClick={() =>
                              void adminApi
                                .endMeeting(m.id)
                                .then(() => void loadTabDetails())
                            }
                          >
                            End Now
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {adminLogs.length > 0 && (
                  <div style={sectionBoxStyle}>
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>Global Audit Logs</div>
                    <div style={{ display: 'grid', gap: 4, maxHeight: 100, overflowY: 'auto' }}>
                      {adminLogs.slice(0, 10).map((l) => (
                        <div key={l.id} style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          <strong>{l.action}</strong> • {l.target_type} •{' '}
                          {new Date(l.created_at).toLocaleString()}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
};

const labelStyle: React.CSSProperties = {
  display: 'grid',
  gap: 5,
  fontSize: 12.5,
  fontWeight: 600,
};

const dialogInputStyle: React.CSSProperties = {
  padding: '8px 11px',
  borderRadius: 10,
  border: '1px solid var(--border-subtle)',
  fontSize: 13,
  background: '#ffffff',
};

const sectionBoxStyle: React.CSSProperties = {
  padding: 12,
  borderRadius: 14,
  border: '1px solid var(--border-subtle)',
  background: 'rgba(248, 250, 248, 0.7)',
  display: 'grid',
  gap: 8,
};

const rowCardStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  padding: '7px 10px',
  borderRadius: 10,
  background: '#ffffff',
  border: '1px solid var(--border-subtle)',
};

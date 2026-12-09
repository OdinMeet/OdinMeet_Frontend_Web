import React, { useEffect, useRef, useState } from 'react';
import { FileText, MessageSquare, Search, Users, Video, X } from 'lucide-react';
import { meetingsApi, usersApi } from '../lib/api';
import type { AttachmentInfo, Meeting, UserProfile } from '../types/api';
import { Avatar } from './Avatar';

interface SharedFileItem {
  attachment: AttachmentInfo;
  conversationId: string;
  conversationTitle: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  knownUsers: UserProfile[];
  meetings: Meeting[];
  sharedFiles: SharedFileItem[];
  onSelectUser: (user: UserProfile) => void;
  onJoinMeeting: (meeting: Meeting) => void;
  onOpenFile: (item: SharedFileItem) => void;
  onOpenNewMeeting: () => void;
  onOpenNewGroup: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  knownUsers,
  meetings,
  sharedFiles,
  onSelectUser,
  onJoinMeeting,
  onOpenFile,
  onOpenNewMeeting,
  onOpenNewGroup,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [remoteUsers, setRemoteUsers] = useState<UserProfile[]>([]);
  const [codeMatch, setCodeMatch] = useState<Meeting | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setQuery('');
      setRemoteUsers([]);
      setCodeMatch(null);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers without <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) onClose();
    };
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
      dialog.removeEventListener('cancel', onCancel);
    };
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteUsers([]);
      setCodeMatch(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const [usersRes, meetingRes] = await Promise.allSettled([
          usersApi.search(trimmed),
          trimmed.length >= 4 ? meetingsApi.getByCode(trimmed) : Promise.reject(new Error('short')),
        ]);
        if (usersRes.status === 'fulfilled') {
          setRemoteUsers(usersRes.value);
        }
        if (meetingRes.status === 'fulfilled') {
          setCodeMatch(meetingRes.value);
        } else {
          setCodeMatch(null);
        }
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [open, query]);

  const qLower = query.trim().toLowerCase();
  const mergedUsers = (remoteUsers.length > 0 ? remoteUsers : knownUsers).filter((u) => {
    const name = u.display_name.trim();
    if (/^v1(\b|[\s#_-]*\d*)$/i.test(name) || /^verify\s+(one|two|three|\d+)/i.test(name)) {
      return false;
    }
    return !qLower
      ? true
      : u.display_name.toLowerCase().includes(qLower) || u.email.toLowerCase().includes(qLower);
  });

  const filteredMeetings = [
    ...(codeMatch ? [codeMatch] : []),
    ...meetings.filter((m) => m.id !== codeMatch?.id),
  ].filter((m) =>
    !qLower
      ? true
      : m.title.toLowerCase().includes(qLower) || m.join_code.toLowerCase().includes(qLower)
  );

  const filteredFiles = sharedFiles.filter((f) =>
    !qLower ? true : f.attachment.file_name.toLowerCase().includes(qLower)
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cmd-palette-title"
      {...({ closedby: 'any' } as Record<string, unknown>)}
    >
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '76vh' }}>
        <h1 id="cmd-palette-title" className="visually-hidden">
          Search people, meetings, and shared files
        </h1>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '14px 18px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <Search size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people, meeting titles or join codes, and shared files..."
            aria-label="Search people, meetings, and shared files"
            autoFocus
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              fontSize: 15,
              background: 'transparent',
              color: 'var(--text-primary)',
            }}
          />
          {searching && (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Searching…</span>
          )}
          <button
            type="button"
            className="icon-circle-btn"
            onClick={onClose}
            aria-label="Close search"
            style={{ width: 30, height: 30 }}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: '12px 14px', display: 'grid', gap: 16 }}>
          {/* Quick Actions */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="pill-btn pill-btn-primary"
              onClick={() => {
                onClose();
                onOpenNewMeeting();
              }}
            >
              <Video size={14} /> New Video Meeting
            </button>
            <button
              type="button"
              className="pill-btn"
              onClick={() => {
                onClose();
                onOpenNewGroup();
              }}
            >
              <Users size={14} /> New Group Chat
            </button>
          </div>

          {/* People */}
          <section>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-muted)',
                marginBottom: 6,
                paddingLeft: 6,
              }}
            >
              People ({mergedUsers.length})
            </div>
            {mergedUsers.length === 0 ? (
              <p style={{ margin: '4px 6px', fontSize: 13, color: 'var(--text-muted)' }}>
                No matching teammates found.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 4 }}>
                {mergedUsers.slice(0, 6).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      onSelectUser(u);
                      onClose();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                      width: '100%',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-sage-soft)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <Avatar
                      name={u.display_name}
                      avatarUrl={u.avatar_url}
                      size={34}
                      online={u.status === 'active'}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {u.display_name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{u.email}</div>
                    </div>
                    <MessageSquare size={15} style={{ color: 'var(--accent-green)' }} />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Meetings */}
          <section>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-muted)',
                marginBottom: 6,
                paddingLeft: 6,
              }}
            >
              Meetings ({filteredMeetings.length})
            </div>
            {filteredMeetings.length === 0 ? (
              <p style={{ margin: '4px 6px', fontSize: 13, color: 'var(--text-muted)' }}>
                Type a meeting title or join code to look up a room.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 4 }}>
                {filteredMeetings.slice(0, 5).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onJoinMeeting(m);
                      onClose();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                      width: '100%',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-sage-soft)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: 'var(--accent-green-light)',
                        color: 'var(--accent-green)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Video size={16} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {m.title}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Code: {m.join_code} • {m.status}
                      </div>
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-green)' }}>
                      Join →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Shared Files */}
          {filteredFiles.length > 0 && (
            <section>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                  paddingLeft: 6,
                }}
              >
                Shared Files ({filteredFiles.length})
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {filteredFiles.slice(0, 5).map((item) => (
                  <button
                    key={item.attachment.id}
                    type="button"
                    onClick={() => {
                      onOpenFile(item);
                      onClose();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                      width: '100%',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-sage-soft)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <FileText size={16} style={{ color: 'var(--accent-green)' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)' }}>
                        {item.attachment.file_name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        in {item.conversationTitle}
                      </div>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--accent-green)', fontWeight: 600 }}>
                      Open
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </dialog>
  );
};

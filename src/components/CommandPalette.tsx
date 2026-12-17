import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  MessageSquare,
  Search,
  Users,
  Video,
  X,
} from 'lucide-react';
import { conversationsApi } from '../lib/api';
import type { ChatMessage, Meeting, PresenceStatus, UserProfile } from '../types/api';
import { Avatar } from './Avatar';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  users: UserProfile[];
  meetings: Meeting[];
  presenceMap: Record<string, PresenceStatus | string>;
  onSelectUser: (user: UserProfile) => void;
  onJoinMeeting: (meetingId: string) => void;
  onOpenConversation: (conversationId: string) => void;
  onNewMeeting: () => void;
  onNewGroup: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  users,
  meetings,
  presenceMap,
  onSelectUser,
  onJoinMeeting,
  onOpenConversation,
  onNewMeeting,
  onNewGroup,
}) => {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'people' | 'meetings' | 'messages'>('all');
  const [messageHits, setMessageHits] = useState<ChatMessage[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveTab('all');
      setMessageHits([]);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setMessageHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      conversationsApi
        .searchGlobalMessages(trimmed, 8)
        .then((hits) => setMessageHits(hits))
        .catch(() => setMessageHits([]));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [isOpen, query]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const q = query.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    if (!q) return users.slice(0, 6);
    return users.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, q]);

  const filteredMeetings = useMemo(() => {
    if (!q) return meetings.slice(0, 5);
    return meetings.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.join_code.toLowerCase().includes(q)
    );
  }, [meetings, q]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search command palette"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(17, 24, 20, 0.35)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '11vh',
        paddingLeft: 16,
        paddingRight: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 580,
          background: '#ffffff',
          borderRadius: 20,
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
          overflow: 'hidden',
        }}
      >
        {/* Top Search Input */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '14px 16px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <Search size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search teammates, meetings, join codes, or chat messages..."
            aria-label="Search teammates, meetings, or messages"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              fontSize: 15,
              background: 'transparent',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            style={{
              width: 28,
              height: 28,
              borderRadius: 9999,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-sage-soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
            }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Category Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '10px 16px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-sage-soft)',
          }}
        >
          {(['all', 'people', 'meetings', 'messages'] as const).map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 9999,
                  border: '1px solid',
                  borderColor: active ? '#D1B05A' : 'var(--border-subtle)',
                  background: active ? '#D1B05A' : '#ffffff',
                  color: active ? '#0C181F' : 'var(--text-secondary)',
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                }}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* Results */}
        <div style={{ maxHeight: 370, overflowY: 'auto', padding: 10 }}>
          {(activeTab === 'all' || activeTab === 'people') && (
            <div style={{ marginBottom: 10 }}>
              <div style={sectionHeaderStyle}>People</div>
              {filteredUsers.length === 0 ? (
                <div style={emptyHintStyle}>No matching teammates found.</div>
              ) : (
                filteredUsers.map((u) => {
                  const presence = presenceMap[u.id] || 'bye';
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        onSelectUser(u);
                        onClose();
                      }}
                      style={resultRowStyle}
                    >
                      <Avatar
                        name={u.display_name}
                        avatarUrl={u.avatar_url}
                        email={u.email}
                        status={presence}
                        size={32}
                      />
                      <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                          {u.display_name}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {u.email}
                        </div>
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--accent-green)', fontWeight: 500 }}>
                        Open Chat
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'meetings') && (
            <div style={{ marginBottom: 10 }}>
              <div style={sectionHeaderStyle}>Meetings & Join Codes</div>
              {filteredMeetings.length === 0 ? (
                <div style={emptyHintStyle}>No matching meetings.</div>
              ) : (
                filteredMeetings.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onJoinMeeting(m.id);
                      onClose();
                    }}
                    style={resultRowStyle}
                  >
                    <span style={iconBoxStyle}>
                      <Video size={15} />
                    </span>
                    <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>{m.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Code: {m.join_code} • {m.status}
                      </div>
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--accent-green)', fontWeight: 600 }}>
                      Join
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'messages') && (
            <div style={{ marginBottom: 10 }}>
              <div style={sectionHeaderStyle}>Messages</div>
              {q.length < 2 ? (
                <div style={emptyHintStyle}>Type at least 2 characters to search messages.</div>
              ) : messageHits.length === 0 ? (
                <div style={emptyHintStyle}>No matching messages found.</div>
              ) : (
                messageHits.map((msg) => (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => {
                      onOpenConversation(msg.conversation_id);
                      onClose();
                    }}
                    style={resultRowStyle}
                  >
                    <span style={iconBoxStyle}>
                      <MessageSquare size={15} />
                    </span>
                    <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 500,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {msg.body}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {new Date(msg.created_at).toLocaleString()}
                      </div>
                    </div>
                    <FileText size={13} style={{ color: 'var(--text-muted)' }} />
                  </button>
                ))
              )}
            </div>
          )}

          {activeTab === 'all' && (
            <div>
              <div style={sectionHeaderStyle}>Quick Actions</div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNewMeeting();
                }}
                style={resultRowStyle}
              >
                <span style={iconBoxStyle}>
                  <Video size={15} />
                </span>
                <div style={{ flex: 1, textAlign: 'left', fontSize: 13.5, fontWeight: 500 }}>
                  Start an Instant Meeting
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNewGroup();
                }}
                style={resultRowStyle}
              >
                <span style={iconBoxStyle}>
                  <Users size={15} />
                </span>
                <div style={{ flex: 1, textAlign: 'left', fontSize: 13.5, fontWeight: 500 }}>
                  Create a Group Chat
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const sectionHeaderStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: 'var(--text-muted)',
  padding: '6px 10px 4px',
};

const emptyHintStyle: React.CSSProperties = {
  fontSize: 12.5,
  color: 'var(--text-muted)',
  padding: '6px 10px',
};

const resultRowStyle: React.CSSProperties = {
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 10px',
  borderRadius: 12,
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
};

const iconBoxStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 10,
  background: 'var(--bg-sage-soft)',
  color: 'var(--accent-green)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
};

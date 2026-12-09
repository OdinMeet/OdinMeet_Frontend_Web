import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Pointer,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ConversationSummary, UserProfile } from '../types/api';
import { Avatar, getInitials } from './Avatar';
import { SpatialDial, type DialPerson } from './SpatialDial';
import { detentAudio } from '../lib/audio';

interface HomeHubProps {
  me: UserProfile;
  teammates: DialPerson[];
  conversations: ConversationSummary[];
  onOpenChatWithPerson: (person: DialPerson) => void;
  onOpenConversation: (conv: ConversationSummary) => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

export const HomeHub: React.FC<HomeHubProps> = ({
  me,
  teammates,
  conversations,
  onOpenChatWithPerson,
  onOpenConversation,
  onOpenSearch,
  onOpenSettings,
}) => {
  const [dialAngle, setDialAngle] = useState(0);
  const [audioOn, setAudioOn] = useState(detentAudio.isEnabled());
  const [focusedPerson, setFocusedPerson] = useState<DialPerson | null>(
    teammates[0] ?? {
      id: me.id,
      display_name: me.display_name,
      email: me.email,
      avatar_url: me.avatar_url,
      role_label: 'Studio Member',
      online: true,
    }
  );
  const [unreadExpanded, setUnreadExpanded] = useState(true);

  const toggleAudio = () => {
    const next = !audioOn;
    setAudioOn(next);
    detentAudio.setEnabled(next);
    if (next) detentAudio.playDetentTick(1);
  };

  const unreadList = conversations.filter((c) => (c.unread_count ?? 0) > 0);
  const displayChats = unreadList.length > 0 ? unreadList : conversations.slice(0, 4);
  const totalUnread = unreadList.reduce((acc, c) => acc + (c.unread_count ?? 0), 0);

  const currentFocus = focusedPerson ?? teammates[0] ?? null;

  return (
    <div
      className="studio-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        padding: '18px 24px 28px',
      }}
    >
      {/* Top Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open profile and studio settings"
          style={{
            background: 'transparent',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            borderRadius: '9999px',
          }}
        >
          <Avatar
            name={me.display_name}
            avatarUrl={me.avatar_url}
            size={40}
            online={me.status === 'active'}
          />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className="pill-btn"
            style={{ cursor: 'default', fontVariantNumeric: 'tabular-nums' }}
            aria-label={`Dial angle ${dialAngle} degrees`}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '9999px',
                background: 'var(--online-dot)',
              }}
            />
            {dialAngle}°
          </span>

          <button type="button" className="pill-btn" onClick={toggleAudio}>
            {audioOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
            Click Audio {audioOn ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            className="icon-circle-btn"
            onClick={onOpenSettings}
            aria-label="Settings"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {/* Top-Center Semi-Circular Teammate Dial */}
      <div style={{ marginTop: -8 }}>
        <SpatialDial
          people={teammates}
          variant="hero"
          onInspect={(person, angle) => {
            setFocusedPerson(person);
            setDialAngle(angle);
          }}
          onAngleChange={setDialAngle}
          onSelect={onOpenChatWithPerson}
          onOpenSearch={onOpenSearch}
        />
      </div>

      {/* Center Hero */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          maxWidth: 640,
          margin: '8px auto 0',
          width: '100%',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 14px',
            borderRadius: '9999px',
            background: 'rgba(255, 255, 255, 0.88)',
            border: '1px solid var(--border-subtle)',
            fontSize: 12.5,
            color: 'var(--text-secondary)',
            marginBottom: 16,
          }}
        >
          <Pointer size={13} style={{ color: 'var(--accent-green)' }} />
          <span>Drag, scroll, or use arrows to spin the dial • Hover to inspect • Click a teammate to start chatting</span>
        </div>

        <h1
          style={{
            margin: '0 0 10px',
            fontSize: 'clamp(28px, 4vw, 38px)',
            fontWeight: 700,
            letterSpacing: '-0.03em',
            color: 'var(--text-primary)',
          }}
        >
          Connect with your studio in one spin
        </h1>

        <p
          style={{
            margin: '0 0 24px',
            fontSize: 15,
            lineHeight: 1.55,
            color: 'var(--text-secondary)',
            maxWidth: 520,
          }}
        >
          Rotate the top dial to browse online teammates by portrait or initials, or open the
          central search hub to jump straight to a person, meeting, or shared file.
        </p>

        {/* Focused Teammate Preview Card */}
        {currentFocus && (
          <div
            style={{
              width: '100%',
              maxWidth: 460,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-card)',
              padding: '14px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              textAlign: 'left',
              marginBottom: 28,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <Avatar
                name={currentFocus.display_name}
                avatarUrl={currentFocus.avatar_url}
                size={46}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                    {currentFocus.display_name}
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: '2px 6px',
                      borderRadius: 6,
                      background: 'var(--bg-sage-soft)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {getInitials(currentFocus.display_name)}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {currentFocus.role_label || currentFocus.email || 'Studio Teammate'} • Online
                </div>
              </div>
            </div>

            <button
              type="button"
              className="pill-btn pill-btn-primary"
              onClick={() => onOpenChatWithPerson(currentFocus)}
              style={{ flexShrink: 0, padding: '9px 16px', fontWeight: 600 }}
            >
              Open Chat <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* Bottom Collapsible Unread Chats Stack */}
        <section
          aria-label="Unread Chats"
          style={{ width: '100%', maxWidth: 460, textAlign: 'left' }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
              padding: '0 4px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <MessageSquare size={15} style={{ color: 'var(--accent-green)' }} />
              <span style={{ fontSize: 13.5, fontWeight: 600 }}>Unread Chats</span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: 9999,
                  background: '#E0F2FE',
                  color: '#0369A1',
                }}
              >
                {totalUnread || displayChats.length}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setUnreadExpanded((prev) => !prev)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'transparent',
                border: 'none',
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <span>{unreadExpanded ? 'Scroll up to reveal' : 'Show chats'}</span>
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '9999px',
                  border: '1px solid var(--border-subtle)',
                  background: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {unreadExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </span>
            </button>
          </div>

          {unreadExpanded && (
            <div style={{ display: 'grid', gap: 8 }}>
              {displayChats.length === 0 ? (
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.8)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 13,
                    color: 'var(--text-secondary)',
                    textAlign: 'center',
                  }}
                >
                  All caught up! Spin the dial above to start a conversation.
                </div>
              ) : (
                displayChats.map((conv, idx) => {
                  const other = conv.participants?.find((p) => p.user_id !== me.id) ?? conv.participants?.[0];
                  const title = conv.title || other?.display_name || 'Studio Conversation';
                  const preview =
                    conv.last_message_preview ||
                    conv.last_message?.body ||
                    'Open conversation';
                  const timeStr = conv.last_message_at || conv.updated_at;
                  const formattedTime = timeStr
                    ? new Date(timeStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '';

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => onOpenConversation(conv)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: '10px 14px',
                        borderRadius: 14,
                        background: idx === 0 ? 'rgba(255,255,255,0.96)' : 'rgba(245,248,244,0.9)',
                        border: '1px solid var(--border-subtle)',
                        boxShadow: idx === 0 ? '0 4px 14px rgba(17,24,20,0.05)' : 'none',
                        cursor: 'pointer',
                        textAlign: 'left',
                        width: '100%',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <Avatar
                          name={title}
                          avatarUrl={other?.avatar_url}
                          size={34}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                            <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {title}
                            </span>
                            {formattedTime && (
                              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                {formattedTime}
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              fontSize: 12.5,
                              color: 'var(--text-secondary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              maxWidth: 300,
                            }}
                          >
                            {preview}
                          </div>
                        </div>
                      </div>

                      {(conv.unread_count ?? 0) > 0 && (
                        <span
                          style={{
                            minWidth: 20,
                            height: 20,
                            padding: '0 6px',
                            borderRadius: 9999,
                            background: 'var(--accent-green)',
                            color: '#ffffff',
                            fontSize: 11,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {conv.unread_count}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

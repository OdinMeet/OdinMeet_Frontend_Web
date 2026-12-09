import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  FileText,
  Image as ImageIcon,
  MonitorUp,
  Palette,
  Paperclip,
  Phone,
  Search,
  Send,
  Smile,
  Video,
  X,
} from 'lucide-react';
import { ApiError, attachmentsApi, conversationsApi } from '../lib/api';
import { connectWebSocket } from '../lib/ws';
import type {
  AttachmentInfo,
  ChatMessage,
  ConversationSummary,
  UserProfile,
} from '../types/api';
import { Avatar } from './Avatar';
import { SpatialDial, type DialPerson } from './SpatialDial';

const CHAT_BACKGROUNDS: Record<string, { label: string; css: string }> = {
  ivory: { label: 'Studio Ivory', css: '#FFFFFF' },
  sage: { label: 'Soft Sage', css: 'linear-gradient(180deg, #F6FAF5 0%, #EEF4EC 100%)' },
  linen: { label: 'Warm Linen', css: 'linear-gradient(180deg, #FAF8F5 0%, #F4EFE6 100%)' },
  mist: { label: 'Mist Slate', css: 'linear-gradient(180deg, #F5F7FA 0%, #ECEFF4 100%)' },
};

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '🎉', '👏', '👀', '🚀', '✨', '😄', '🙏'];

const STUDIO_GIFS = [
  { label: 'Thumbs Up', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
  { label: 'Celebrate', url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif' },
  { label: 'Ship It', url: 'https://media.giphy.com/media/3o7abB06u9bNzA8lu8/giphy.gif' },
  { label: 'Mind Blown', url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif' },
];

interface ChatViewProps {
  me: UserProfile;
  conversation: ConversationSummary;
  teammates: DialPerson[];
  activePerson: DialPerson | null;
  onBackHome: () => void;
  onOpenSearch: () => void;
  onSelectTeammate: (person: DialPerson) => void;
  onStartCall: (mode: 'audio' | 'video' | 'screen', title: string) => void;
  onJoinMeetingCode?: (joinCode: string) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  me,
  conversation,
  teammates,
  activePerson,
  onBackHome,
  onOpenSearch,
  onSelectTeammate,
  onStartCall,
  onJoinMeetingCode,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [pendingAttachments, setPendingAttachments] = useState<AttachmentInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [selectedGif, setSelectedGif] = useState<string | null>(null);
  const [scheduledFor, setScheduledFor] = useState<string>('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showBgPicker, setShowBgPicker] = useState(false);
  const [bgTheme, setBgTheme] = useState<string>(conversation.background_theme || 'ivory');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const timelineEndRef = useRef<HTMLDivElement>(null);

  const otherParticipant =
    conversation.participants?.find((p) => p.user_id !== me.id) ?? conversation.participants?.[0];
  const headerTitle =
    conversation.title || activePerson?.display_name || otherParticipant?.display_name || 'Studio Chat';
  const headerAvatar = activePerson?.avatar_url ?? otherParticipant?.avatar_url;
  const headerSubtitle =
    conversation.kind === 'group'
      ? `${conversation.participants?.length ?? 2} members • Group Chat`
      : `Available • ${activePerson?.role_label || otherParticipant?.status || 'Studio Teammate'}`;

  // Load initial messages, background, and mark as read
  useEffect(() => {
    let cancelled = false;
    setLoadingMessages(true);
    setError(null);
    conversationsApi.markRead(conversation.id).catch(() => {});
    conversationsApi
      .getBackground(conversation.id)
      .then((res) => {
        if (!cancelled && res?.background?.theme) {
          setBgTheme(res.background.theme);
        }
      })
      .catch(() => {});
    conversationsApi
      .messages(conversation.id)
      .then((list) => {
        if (!cancelled) {
          setMessages(Array.isArray(list) ? list : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Failed to load messages.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversation.id]);

  // Connect real-time WebSocket /ws/conversations/{id}
  useEffect(() => {
    const sub = connectWebSocket(`/ws/conversations/${conversation.id}`, {
      onMessage: (payload) => {
        const evt = payload as { type?: string; message?: ChatMessage; data?: ChatMessage };
        const incoming = evt?.message || evt?.data || (evt as unknown as ChatMessage);
        if (incoming && incoming.id && incoming.body !== undefined) {
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === incoming.id);
            if (exists) {
              return prev.map((m) => (m.id === incoming.id ? incoming : m));
            }
            return [...prev, incoming];
          });
        }
      },
      onError: (msg) => setError(msg),
    });

    return () => sub.close();
  }, [conversation.id]);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      const presigned = await attachmentsApi.presign(file, conversation.id);
      await attachmentsApi.uploadToPresignedUrl(presigned.upload_url, file, presigned.headers);
      const completed = await attachmentsApi.complete(presigned.attachment_id);
      setPendingAttachments((prev) => [
        ...prev,
        {
          id: completed.id || presigned.attachment_id,
          file_name: file.name,
          content_type: file.type,
          size_bytes: file.size,
          download_url: completed.download_url,
        },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Attachment upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenAttachment = async (att: AttachmentInfo) => {
    try {
      let url = att.download_url;
      if (!url) {
        const res = await attachmentsApi.getDownloadUrl(att.id);
        url = res.download_url;
      }
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open attachment.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text && pendingAttachments.length === 0 && !selectedGif) return;

    setSending(true);
    setError(null);
    try {
      const sent =
        showSchedule && scheduledFor
          ? await conversationsApi.scheduleMessage(conversation.id, {
              body: text || 'Scheduled message',
              scheduled_for: new Date(scheduledFor).toISOString(),
              attachment_ids: pendingAttachments.map((a) => a.id),
            })
          : await conversationsApi.sendMessage(conversation.id, {
              body: text || (selectedGif ? 'Sent a GIF' : 'Shared an attachment'),
              attachment_ids: pendingAttachments.map((a) => a.id),
              ...(selectedGif ? { gif_url: selectedGif } : {}),
            });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setDraft('');
      setPendingAttachments([]);
      setSelectedGif(null);
      setShowSchedule(false);
      setScheduledFor('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Message failed to send.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    try {
      const updated = await conversationsApi.toggleReaction(conversation.id, messageId, emoji);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? updated : m)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update reaction.');
    }
  };

  const handleSelectBg = async (key: string) => {
    setBgTheme(key);
    setShowBgPicker(false);
    try {
      await conversationsApi.updateBackground(conversation.id, key);
    } catch {
      // Keep local background selection if backend patch is unsupported
    }
  };

  return (
    <div
      className="studio-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        padding: '14px 24px 20px',
      }}
    >
      {/* Top Search Pill + Back */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          marginBottom: 4,
        }}
      >
        <button
          type="button"
          className="pill-btn"
          onClick={onBackHome}
          aria-label="Back to Studio Home"
          style={{ position: 'absolute', left: 0 }}
        >
          <ArrowLeft size={14} /> Studio
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          style={{
            width: '100%',
            maxWidth: 430,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '9px 14px',
            borderRadius: 9999,
            border: '1px solid var(--border-subtle)',
            background: '#ffffff',
            color: 'var(--text-secondary)',
            fontSize: 13.5,
            cursor: 'pointer',
            boxShadow: '0 2px 8px rgba(17, 24, 20, 0.04)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Search size={14} />
            Search people, meetings, or shared content...
          </span>
          <kbd
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '2px 6px',
              borderRadius: 6,
              background: 'var(--bg-sage-soft)',
              color: 'var(--text-secondary)',
            }}
          >
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Compact Semi-Circular Teammate Dial */}
      <SpatialDial
        people={teammates}
        activeId={activePerson?.id ?? otherParticipant?.user_id}
        variant="compact"
        onSelect={onSelectTeammate}
      />

      {/* Elevated White Chat Card */}
      <main
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 960,
          margin: '4px auto 0',
          background: CHAT_BACKGROUNDS[bgTheme]?.css || '#FFFFFF',
          border: '1px solid var(--border-subtle)',
          borderRadius: 20,
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          minHeight: 480,
          maxHeight: 'calc(100vh - 230px)',
        }}
      >
        {/* Chat Card Header */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 20px',
            background: 'var(--bg-sage-header)',
            borderBottom: '1px solid var(--border-subtle)',
            position: 'relative',
          }}
        >
          <div style={{ width: 120 }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar name={headerTitle} avatarUrl={headerAvatar} size={36} />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {headerTitle}
                </span>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 9999,
                    background: 'var(--online-dot)',
                  }}
                />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{headerSubtitle}</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={() => setShowBgPicker((p) => !p)}
              aria-label="Chat background theme"
            >
              <Palette size={15} />
            </button>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={() => onStartCall('audio', `Audio Call • ${headerTitle}`)}
              aria-label="Start audio call"
            >
              <Phone size={15} />
            </button>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={() => onStartCall('video', `Video Call • ${headerTitle}`)}
              aria-label="Start video call"
              style={{
                background: 'var(--accent-green)',
                color: '#ffffff',
                borderColor: 'var(--accent-green)',
              }}
            >
              <Video size={15} />
            </button>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={() => onStartCall('screen', `Screen Share • ${headerTitle}`)}
              aria-label="Start screen share"
            >
              <MonitorUp size={15} />
            </button>

            {showBgPicker && (
              <div
                style={{
                  position: 'absolute',
                  top: 44,
                  right: 0,
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  boxShadow: 'var(--shadow-card)',
                  padding: 8,
                  display: 'grid',
                  gap: 4,
                  zIndex: 20,
                  minWidth: 150,
                }}
              >
                {Object.entries(CHAT_BACKGROUNDS).map(([key, item]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectBg(key)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: 'none',
                      background: bgTheme === key ? 'var(--bg-sage-soft)' : 'transparent',
                      textAlign: 'left',
                      fontSize: 12.5,
                      fontWeight: bgTheme === key ? 600 : 400,
                      cursor: 'pointer',
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert" style={{ margin: '10px 18px 0' }}>
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit' }}
              aria-label="Dismiss error"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Message Timeline */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '18px 22px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--text-secondary)',
                background: 'var(--bg-sage-soft)',
                padding: '4px 12px',
                borderRadius: 9999,
              }}
            >
              Today
            </span>
          </div>

          {loadingMessages ? (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5, padding: 24 }}>
              Loading conversation…
            </div>
          ) : messages.length === 0 ? (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5, padding: 24 }}>
              No messages yet. Say hello to {headerTitle}!
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.sender_id === me.id;
              const timeLabel = new Date(msg.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={msg.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isMine ? 'flex-end' : 'flex-start',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', padding: '0 4px' }}>
                    {isMine ? 'You' : msg.sender_name || headerTitle} {timeLabel}
                    {msg.scheduled_for ? ' (Scheduled)' : ''}
                  </span>

                  <div
                    style={{
                      maxWidth: '72%',
                      padding: '10px 14px',
                      borderRadius: 14,
                      borderTopRightRadius: isMine ? 4 : 14,
                      borderTopLeftRadius: isMine ? 14 : 4,
                      background: isMine ? 'var(--accent-green)' : 'var(--bg-sage-soft)',
                      color: isMine ? '#ffffff' : 'var(--text-primary)',
                      fontSize: 13.5,
                      lineHeight: 1.48,
                    }}
                  >
                    {msg.body && <div style={{ whiteSpace: 'pre-wrap' }}>{msg.body}</div>}

                    {onJoinMeetingCode && (() => {
                      const match = msg.body?.match(/Join Code:\s*([A-Za-z0-9_-]+)/);
                      if (!match) return null;
                      const code = match[1];
                      return (
                        <button
                          type="button"
                          onClick={() => onJoinMeetingCode(code)}
                          style={{
                            marginTop: 8,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '6px 12px',
                            borderRadius: 9999,
                            border: '1px solid var(--border-subtle)',
                            background: '#ffffff',
                            color: 'var(--accent-green)',
                            fontSize: 12.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <Video size={13} /> Join Meeting ({code}) →
                        </button>
                      );
                    })()}

                    {msg.gif_url && (
                      <img
                        src={msg.gif_url}
                        alt="Shared GIF"
                        style={{
                          marginTop: 8,
                          maxWidth: 220,
                          borderRadius: 10,
                          display: 'block',
                        }}
                      />
                    )}

                    {msg.attachments && msg.attachments.length > 0 && (
                      <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 16,
                              padding: '8px 12px',
                              borderRadius: 10,
                              background: '#ffffff',
                              color: 'var(--text-primary)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                fontSize: 13,
                                fontWeight: 600,
                              }}
                            >
                              <FileText size={15} style={{ color: 'var(--accent-green)' }} />
                              {att.file_name}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenAttachment(att)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: 'var(--accent-green)',
                                fontWeight: 600,
                                fontSize: 12.5,
                                cursor: 'pointer',
                              }}
                            >
                              Open
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Emoji Reactions Row */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                    {msg.reactions?.map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        onClick={() => handleToggleReaction(msg.id, r.emoji)}
                        style={{
                          padding: '2px 8px',
                          borderRadius: 9999,
                          border: `1px solid ${r.reacted_by_me ? 'var(--accent-green)' : 'var(--border-subtle)'}`,
                          background: r.reacted_by_me ? 'var(--accent-green-light)' : '#ffffff',
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        {r.emoji} {r.count}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleToggleReaction(msg.id, '👍')}
                      aria-label="React with thumbs up"
                      style={{
                        padding: '2px 7px',
                        borderRadius: 9999,
                        border: '1px solid transparent',
                        background: 'transparent',
                        fontSize: 11.5,
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                      }}
                    >
                      +👍
                    </button>
                  </div>
                </div>
              );
            })
          )}
          <div ref={timelineEndRef} />
        </div>

        {/* Pending Attachments / GIF / Schedule Preview */}
        {(pendingAttachments.length > 0 || selectedGif || showSchedule) && (
          <div
            style={{
              padding: '8px 18px',
              borderTop: '1px solid var(--border-subtle)',
              background: 'var(--bg-sage-soft)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            {pendingAttachments.map((att) => (
              <span
                key={att.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 9999,
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12,
                }}
              >
                <FileText size={13} />
                {att.file_name}
                <button
                  type="button"
                  onClick={() => setPendingAttachments((p) => p.filter((x) => x.id !== att.id))}
                  aria-label={`Remove ${att.file_name}`}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            {selectedGif && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 9999,
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12,
                }}
              >
                GIF attached
                <button
                  type="button"
                  onClick={() => setSelectedGif(null)}
                  aria-label="Remove GIF"
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                >
                  <X size={12} />
                </button>
              </span>
            )}
            {showSchedule && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <Clock size={13} />
                Schedule:
                <input
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  style={{
                    fontSize: 12,
                    padding: '3px 6px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                  }}
                />
              </label>
            )}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSend}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 16px',
            borderTop: '1px solid var(--border-subtle)',
            background: '#ffffff',
            position: 'relative',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            hidden
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="icon-circle-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            aria-label="Upload attachment"
          >
            <Paperclip size={15} />
          </button>
          <button
            type="button"
            className="icon-circle-btn"
            onClick={() => {
              setShowEmojiPicker((p) => !p);
              setShowGifPicker(false);
            }}
            aria-label="Insert emoji"
          >
            <Smile size={15} />
          </button>
          <button
            type="button"
            className="icon-circle-btn"
            onClick={() => {
              setShowGifPicker((p) => !p);
              setShowEmojiPicker(false);
            }}
            aria-label="Pick a GIF"
          >
            <ImageIcon size={15} />
          </button>
          <button
            type="button"
            className="icon-circle-btn"
            onClick={() => setShowSchedule((p) => !p)}
            aria-label="Schedule message"
            style={{
              background: showSchedule ? 'var(--accent-green-light)' : undefined,
              color: showSchedule ? 'var(--accent-green)' : undefined,
            }}
          >
            <Clock size={15} />
          </button>

          {showEmojiPicker && (
            <div
              style={{
                position: 'absolute',
                bottom: 62,
                left: 16,
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                borderRadius: 14,
                boxShadow: 'var(--shadow-card)',
                padding: 8,
                display: 'flex',
                gap: 4,
                zIndex: 20,
              }}
            >
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setDraft((d) => d + emoji);
                    setShowEmojiPicker(false);
                  }}
                  style={{
                    fontSize: 18,
                    padding: '4px 6px',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    borderRadius: 8,
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {showGifPicker && (
            <div
              style={{
                position: 'absolute',
                bottom: 62,
                left: 60,
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                borderRadius: 14,
                boxShadow: 'var(--shadow-card)',
                padding: 10,
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 110px)',
                gap: 8,
                zIndex: 20,
              }}
            >
              {STUDIO_GIFS.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  onClick={() => {
                    setSelectedGif(g.url);
                    setShowGifPicker(false);
                  }}
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 8,
                    padding: 4,
                    background: '#ffffff',
                    cursor: 'pointer',
                    textAlign: 'center',
                    fontSize: 11.5,
                  }}
                >
                  <img
                    src={g.url}
                    alt={g.label}
                    style={{ width: '100%', height: 64, objectFit: 'cover', borderRadius: 6 }}
                  />
                  <div style={{ marginTop: 2 }}>{g.label}</div>
                </button>
              ))}
            </div>
          )}

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={uploading ? 'Uploading attachment…' : `Write a message to ${headerTitle}...`}
            aria-label={`Write a message to ${headerTitle}`}
            style={{
              flex: 1,
              padding: '10px 16px',
              borderRadius: 9999,
              border: '1px solid var(--border-subtle)',
              background: '#ffffff',
              fontSize: 13.5,
              outline: 'none',
            }}
          />

          <button
            type="submit"
            disabled={sending || uploading}
            className="pill-btn pill-btn-primary"
            style={{ padding: '10px 18px', fontWeight: 600 }}
          >
            Send <Send size={14} />
          </button>
        </form>
      </main>
    </div>
  );
};

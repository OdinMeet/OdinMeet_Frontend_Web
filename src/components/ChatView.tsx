import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Clock,
  Download,
  Edit3,
  Image as ImageIcon,
  Paperclip,
  Palette,
  Phone,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Settings,
  Smile,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { ApiError, attachmentsApi, conversationsApi } from '../lib/api';
import { connectWebSocket, unwrapRealtimeEvent } from '../lib/ws';
import type {
  BackgroundSpec,
  ChatMessage,
  ConversationMemberProfile,
  ConversationSummary,
  LinkPreviewResponse,
  MessageReaction,
  PinnedMessageItem,
  PresenceStatus,
  ScheduledMessage,
  UserProfile,
} from '../types/api';
import { Avatar } from './Avatar';
import { SpatialDial, type DialPerson } from './SpatialDial';

interface ChatViewProps {
  currentUser: UserProfile;
  users: UserProfile[];
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  presenceMap: Record<string, PresenceStatus | string>;
  onSelectConversation: (conversationId: string) => void;
  onSelectPerson: (personId: string) => void;
  onStartDirectCall: (
    person: UserProfile,
    callType: 'audio' | 'video',
    conversationId?: string
  ) => void;
  onStartGroupCall: (conversationId: string, callType: 'audio' | 'video') => void;
  onJoinCallMeeting: (meetingId: string, callType: 'audio' | 'video') => void;
  onConversationsChanged: () => void;
  onBack: () => void;
  onOpenSearch: () => void;
  onNewMeeting: () => void;
  onScheduleMeeting: () => void;
  onNewGroup: () => void;
  onOpenSettings: () => void;
}

const WALLPAPER_PRESETS: Array<{ id: string; label: string; css: string; spec: BackgroundSpec }> = [
  { id: 'sage-mist', label: 'Sage Mist', css: '#DCE4DA', spec: { kind: 'preset', preset_id: 'sage-mist', color: '#DCE4DA' } },
  { id: 'ivory-linen', label: 'Ivory', css: '#F6F7F4', spec: { kind: 'preset', preset_id: 'ivory-linen', color: '#F6F7F4' } },
  {
    id: 'meadow-grad',
    label: 'Meadow',
    css: 'linear-gradient(135deg, #E2EFE3 0%, #D9E2EC 100%)',
    spec: { kind: 'gradient', gradient: 'linear-gradient(135deg, #E2EFE3 0%, #D9E2EC 100%)' },
  },
  {
    id: 'dusk-lilac',
    label: 'Dusk Lilac',
    css: 'linear-gradient(135deg, #EAE6F3 0%, #F7EDE2 100%)',
    spec: { kind: 'gradient', gradient: 'linear-gradient(135deg, #EAE6F3 0%, #F7EDE2 100%)' },
  },
  {
    id: 'sunset-warm',
    label: 'Warm Clay',
    css: 'linear-gradient(135deg, #F5E6D3 0%, #E8DDD5 100%)',
    spec: { kind: 'gradient', gradient: 'linear-gradient(135deg, #F5E6D3 0%, #E8DDD5 100%)' },
  },
];

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '👏', '✅', '🚀'];

const STUDIO_GIFS = [
  { label: 'Applause', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { label: 'Thumbs Up', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
  { label: 'Celebrate', url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif' },
  { label: 'Mind Blown', url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif' },
];

function resolveBgCss(bg?: BackgroundSpec | Record<string, unknown> | null): string {
  if (!bg || typeof bg !== 'object') return '#DCE4DA';
  const spec = bg as BackgroundSpec;
  if (spec.kind === 'none') return '#DCE4DA';
  if (spec.kind === 'color' && spec.color) return spec.color;
  if (spec.kind === 'gradient' && spec.gradient) return spec.gradient;
  if (spec.kind === 'image' && spec.image_url) {
    return `url(${spec.image_url}) center / cover no-repeat`;
  }
  if (spec.kind === 'preset' && spec.preset_id) {
    const found = WALLPAPER_PRESETS.find((p) => p.id === spec.preset_id);
    if (found) return found.css;
  }
  if (typeof (bg as { color?: string }).color === 'string') return (bg as { color: string }).color;
  return '#DCE4DA';
}

function extractFirstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s]+/i);
  return match ? match[0] : null;
}

export const ChatView: React.FC<ChatViewProps> = ({
  currentUser,
  users,
  conversations,
  activeConversationId,
  presenceMap,
  onSelectConversation,
  onSelectPerson,
  onStartDirectCall,
  onStartGroupCall,
  onJoinCallMeeting,
  onConversationsChanged,
  onBack,
  onOpenSearch,
  onNewMeeting,
  onScheduleMeeting,
  onNewGroup,
  onOpenSettings,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pickers, Popovers & Drawers
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [selectedGif, setSelectedGif] = useState<string | null>(null);
  const [showBgPicker, setShowBgPicker] = useState(false);
  const [bgScope, setBgScope] = useState<'conversation' | 'personal'>('conversation');
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [wallpaper, setWallpaper] = useState<string>('#DCE4DA');
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleAt, setScheduleAt] = useState('');

  const [activePanel, setActivePanel] = useState<'none' | 'search' | 'pins' | 'scheduled' | 'group'>('none');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ChatMessage[]>([]);
  const [pins, setPins] = useState<PinnedMessageItem[]>([]);
  const [scheduledList, setScheduledList] = useState<ScheduledMessage[]>([]);
  const [members, setMembers] = useState<ConversationMemberProfile[]>([]);
  const [renameTitle, setRenameTitle] = useState('');
  const [addMemberId, setAddMemberId] = useState('');

  // Message interactions
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [linkPreviews, setLinkPreviews] = useState<Record<string, LinkPreviewResponse>>({});
  const fetchedUrlsRef = useRef<Set<string>>(new Set());

  // Typing & Uploads
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<Array<{ id: string; name: string }>>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);

  const activeSummary = useMemo(
    () =>
      conversations.find((c) => c.conversation.id === activeConversationId) ||
      conversations[0] ||
      null,
    [conversations, activeConversationId]
  );

  const activeConv = activeSummary?.conversation || null;
  const activeId = activeConv?.id || null;

  useEffect(() => {
    if (activeConv?.title) {
      setRenameTitle(activeConv.title);
    }
  }, [activeConv]);

  const dialPeople: DialPerson[] = useMemo(() => {
    return users
      .filter((u) => u.id !== currentUser.id)
      .map((u) => {
        const presence = presenceMap[u.id];
        return {
          id: u.id,
          display_name: u.display_name,
          email: u.email,
          avatar_url: u.avatar_url,
          online: presence ? presence !== 'offline' : u.status === 'active',
        };
      });
  }, [users, currentUser.id, presenceMap]);

  const userNameMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.id, u));
    map.set(currentUser.id, currentUser);
    return map;
  }, [users, currentUser]);

  const loadConversationDetails = useCallback(async (convId: string) => {
    const [mList, pinList, schedList] = await Promise.all([
      conversationsApi.members(convId).catch(() => [] as ConversationMemberProfile[]),
      conversationsApi.listPins(convId).catch(() => [] as PinnedMessageItem[]),
      conversationsApi.listScheduledMessages(convId).catch(() => [] as ScheduledMessage[]),
    ]);
    setMembers(mList);
    setPins(pinList);
    setScheduledList(schedList);
  }, []);

  // Fetch messages & background whenever active conversation changes
  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    setLoadingMsgs(true);
    setError(null);
    setActivePanel('none');
    setReplyTo(null);
    setEditingMsgId(null);

    Promise.all([
      conversationsApi.messages(activeId),
      conversationsApi.getBackground(activeId).catch(() => null),
    ])
      .then(([msgs, bgRes]) => {
        if (cancelled) return;
        setMessages(msgs);
        if (bgRes) {
          const personalCss = bgRes.personal_background
            ? resolveBgCss(bgRes.personal_background)
            : null;
          const convCss = resolveBgCss(bgRes.conversation_background);
          setWallpaper(
            bgRes.personal_background && (bgRes.personal_background as BackgroundSpec).kind !== 'none'
              ? personalCss || convCss
              : convCss
          );
        }
        if (msgs.length > 0) {
          const lastId = msgs[msgs.length - 1].id;
          void conversationsApi.markRead(activeId, lastId).catch(() => {});
        }
        void loadConversationDetails(activeId);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Unable to load messages.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeId, loadConversationDetails]);

  // Fetch link previews for URLs seen in messages
  useEffect(() => {
    for (const msg of messages.slice(-15)) {
      const url = extractFirstUrl(msg.body);
      if (url && !fetchedUrlsRef.current.has(url)) {
        fetchedUrlsRef.current.add(url);
        conversationsApi
          .linkPreview(url)
          .then((preview) => {
            if (preview.title || preview.description || preview.image) {
              setLinkPreviews((prev) => ({ ...prev, [url]: preview }));
            }
          })
          .catch(() => {});
      }
    }
  }, [messages]);

  // Subscribe to real-time updates for active conversation
  useEffect(() => {
    if (!activeId) return;
    const sub = connectWebSocket(`/ws/conversations/${activeId}`, {
      onMessage: (raw) => {
        const parsed = unwrapRealtimeEvent(raw);
        if (!parsed) return;
        const { type, data } = parsed;

        if (type === 'message_created' && data.message) {
          const incoming = data.message as ChatMessage;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          if (incoming.sender_id !== currentUser.id) {
            void conversationsApi.markRead(activeId, incoming.id).catch(() => {});
          }
        } else if (type === 'message_updated' && data.message) {
          const updated = data.message as ChatMessage;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === updated.id
                ? { ...m, ...updated, attachments: m.attachments, reactions: m.reactions }
                : m
            )
          );
        } else if (type === 'message_deleted' && typeof data.message_id === 'string') {
          setMessages((prev) => prev.filter((m) => m.id !== data.message_id));
        } else if (type === 'reaction_added' && data.reaction) {
          const reaction = data.reaction as MessageReaction;
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== reaction.message_id) return m;
              const existing = m.reactions || [];
              if (existing.some((r) => r.user_id === reaction.user_id && r.emoji === reaction.emoji)) {
                return m;
              }
              return { ...m, reactions: [...existing, reaction] };
            })
          );
        } else if (type === 'reaction_removed') {
          const msgId = data.message_id as string;
          const uid = data.user_id as string;
          const emoji = data.emoji as string;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    reactions: (m.reactions || []).filter(
                      (r) => !(r.user_id === uid && r.emoji === emoji)
                    ),
                  }
                : m
            )
          );
        } else if (type === 'typing_indicator') {
          const uid = String(data.user_id || '');
          const isTyping = Boolean(data.is_typing);
          if (uid && uid !== currentUser.id) {
            const label = userNameMap.get(uid)?.display_name || 'Teammate';
            setTypingUsers((prev) =>
              isTyping ? Array.from(new Set([...prev, label])) : prev.filter((n) => n !== label)
            );
          }
        } else if (type === 'message_pinned' || type === 'message_unpinned') {
          void conversationsApi.listPins(activeId).then(setPins).catch(() => {});
        } else if (type === 'scheduled_message_updated') {
          void conversationsApi.listScheduledMessages(activeId).then(setScheduledList).catch(() => {});
        } else if (
          type === 'conversation_member_added' ||
          type === 'conversation_member_removed'
        ) {
          void conversationsApi.members(activeId).then(setMembers).catch(() => {});
        }
      },
      onError: () => {},
    });
    return () => sub.close();
  }, [activeId, currentUser.id, userNameMap]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeId) return;
    if (typingTimerRef.current === null) {
      void conversationsApi.sendTyping(activeId, true).catch(() => {});
    }
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = window.setTimeout(() => {
      typingTimerRef.current = null;
      void conversationsApi.sendTyping(activeId, false).catch(() => {});
    }, 2500);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    const text = draft.trim();
    if (!text && !selectedGif && pendingAttachments.length === 0) return;

    setSending(true);
    setError(null);
    try {
      const msgType = selectedGif
        ? 'gif'
        : pendingAttachments.length > 0 && !text
          ? 'file'
          : 'text';
      const metadata = selectedGif ? { gif_url: selectedGif } : undefined;
      const attIds = pendingAttachments.map((a) => a.id);

      if (showSchedule && scheduleAt) {
        await conversationsApi.scheduleMessage(activeId, {
          body: text || (selectedGif ? 'GIF' : 'Attachment'),
          message_type: msgType,
          scheduled_for: new Date(scheduleAt).toISOString(),
          metadata,
          attachment_ids: attIds.length ? attIds : undefined,
        });
        setShowSchedule(false);
        setScheduleAt('');
        void loadConversationDetails(activeId);
      } else {
        const sent = await conversationsApi.sendMessage(activeId, {
          body: text || (selectedGif ? 'GIF' : 'Attachment'),
          message_type: msgType,
          reply_to_id: replyTo?.id || undefined,
          attachment_ids: attIds.length ? attIds : undefined,
          metadata,
        });
        for (const att of pendingAttachments) {
          await attachmentsApi.complete(att.id, sent.id).catch(() => {});
        }
        const refreshed = await conversationsApi.messages(activeId);
        setMessages(refreshed);
      }

      setDraft('');
      setSelectedGif(null);
      setPendingAttachments([]);
      setReplyTo(null);
      void conversationsApi.sendTyping(activeId, false).catch(() => {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeId) return;
    setUploading(true);
    setError(null);
    try {
      const presigned = await attachmentsApi.presign({
        file_name: file.name,
        content_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        conversation_id: activeId,
      });
      await attachmentsApi.uploadToS3(presigned.upload_url, file);
      await attachmentsApi.complete(presigned.attachment.id);
      setPendingAttachments((prev) => [
        ...prev,
        { id: presigned.attachment.id, name: file.name },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Attachment upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleWallpaperSelect = async (spec: BackgroundSpec, previewCss: string) => {
    setWallpaper(previewCss);
    setShowBgPicker(false);
    if (!activeId) return;
    try {
      await conversationsApi.updateBackground(activeId, spec, bgScope);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save wallpaper.');
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string, alreadyMine: boolean) => {
    setReactPickerMsgId(null);
    try {
      if (alreadyMine) {
        await conversationsApi.removeReaction(messageId, emoji);
      } else {
        await conversationsApi.addReaction(messageId, emoji);
      }
      if (activeId) {
        const refreshed = await conversationsApi.messages(activeId);
        setMessages(refreshed);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reaction failed.');
    }
  };

  const handleSaveEdit = async (messageId: string) => {
    if (!editDraft.trim()) return;
    try {
      const updated = await conversationsApi.editMessage(messageId, editDraft.trim());
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, body: updated.body, edited_at: updated.edited_at } : m))
      );
      setEditingMsgId(null);
      setEditDraft('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed editing message.');
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      await conversationsApi.deleteMessage(messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed deleting message.');
    }
  };

  const handlePinToggle = async (messageId: string) => {
    if (!activeId) return;
    const isPinned = pins.some((p) => p.message_id === messageId);
    try {
      if (isPinned) {
        await conversationsApi.unpinMessage(activeId, messageId);
        setPins((prev) => prev.filter((p) => p.message_id !== messageId));
      } else {
        await conversationsApi.pinMessage(activeId, messageId);
        const updated = await conversationsApi.listPins(activeId);
        setPins(updated);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Pin action failed.');
    }
  };

  const handleDownloadAttachment = async (attachmentId: string, fileName: string) => {
    try {
      const res = await attachmentsApi.downloadUrl(attachmentId);
      const a = document.createElement('a');
      a.href = res.download_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = fileName;
      a.click();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate download link.');
    }
  };

  const handleSearchInChat = async (q: string) => {
    setSearchQuery(q);
    if (!activeId || q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    try {
      const hits = await conversationsApi.searchMessages(activeId, q.trim(), 20);
      setSearchResults(hits);
    } catch {
      setSearchResults([]);
    }
  };

  const peerMember = useMemo(() => {
    if (!activeConv || (activeConv.kind !== 'direct' && activeConv.kind !== 'dm')) return null;
    const other = members.find((m) => m.user_id !== currentUser.id);
    if (other) return users.find((u) => u.id === other.user_id) || null;
    return null;
  }, [activeConv, members, currentUser.id, users]);

  const headerTitle =
    activeConv?.title ||
    peerMember?.display_name ||
    (activeConv?.kind === 'direct' || activeConv?.kind === 'dm'
      ? 'Direct Message'
      : 'Studio Group');

  const isGroup = activeConv?.kind === 'group';

  return (
    <div
      className="studio-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Minimal Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 20px',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="icon-circle-btn"
            onClick={onBack}
            aria-label="Back to Spatial Studio Hub"
          >
            <ArrowLeft size={16} />
          </button>
          <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em' }}>OdinMeet</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="pill-btn" onClick={onOpenSearch}>
            <Search size={14} /> Search
          </button>
          <button type="button" className="pill-btn" onClick={onNewMeeting}>
            New Meeting
          </button>
          <button type="button" className="pill-btn" onClick={onScheduleMeeting}>
            Schedule
          </button>
          <button type="button" className="pill-btn" onClick={onNewGroup}>
            New Group
          </button>
          <button
            type="button"
            className="icon-circle-btn"
            onClick={onOpenSettings}
            aria-label="Settings"
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      {/* Compact Top Spatial Dial + Conversation Switcher */}
      <section style={{ padding: '0 16px 10px' }}>
        {dialPeople.length > 0 && (
          <SpatialDial
            people={dialPeople}
            variant="compact"
            onSelect={(person) => onSelectPerson(person.id)}
          />
        )}

        {conversations.length > 0 && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 6,
              flexWrap: 'wrap',
              marginTop: 4,
            }}
          >
            {conversations.slice(0, 6).map((entry) => {
              const c = entry.conversation;
              const active = c.id === activeId;
              const label =
                c.title || (c.kind === 'direct' || c.kind === 'dm' ? 'Direct Chat' : 'Group');
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectConversation(c.id)}
                  className={`pill-btn ${active ? 'pill-btn-primary' : ''}`}
                  style={{ fontSize: 12, padding: '5px 12px' }}
                >
                  {label}
                  {entry.unread_count > 0 ? ` (${entry.unread_count})` : ''}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Active Chat Card */}
      <main
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 780,
          margin: '0 auto 24px',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 20,
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
          overflow: 'hidden',
          background: '#ffffff',
          minHeight: 450,
          position: 'relative',
        }}
      >
        {/* Sage-Tinted Chat Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 18px',
            background: 'var(--bg-sage-header)',
            borderBottom: '1px solid var(--border-subtle)',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <Avatar name={headerTitle} size={36} online={Boolean(peerMember && presenceMap[peerMember.id] !== 'offline')} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {headerTitle}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                {typingUsers.length > 0
                  ? `${typingUsers.join(', ')} typing…`
                  : peerMember && presenceMap[peerMember.id]
                    ? `${presenceMap[peerMember.id]}`
                    : `${members.length || 1} member${members.length === 1 ? '' : 's'}`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative' }}>
            {activeId && (
              <>
                <button
                  type="button"
                  className="icon-circle-btn"
                  style={{ width: 32, height: 32 }}
                  onClick={() =>
                    peerMember
                      ? onStartDirectCall(peerMember, 'audio', activeId)
                      : onStartGroupCall(activeId, 'audio')
                  }
                  aria-label="Start audio call"
                  title={peerMember ? 'Start audio call' : 'Start / re-initiate group audio call'}
                >
                  <Phone size={14} />
                </button>
                <button
                  type="button"
                  className="icon-circle-btn"
                  style={{ width: 32, height: 32 }}
                  onClick={() =>
                    peerMember
                      ? onStartDirectCall(peerMember, 'video', activeId)
                      : onStartGroupCall(activeId, 'video')
                  }
                  aria-label="Start video call"
                  title={peerMember ? 'Start video call' : 'Start / re-initiate group video call'}
                >
                  <Video size={14} />
                </button>
              </>
            )}

            <button
              type="button"
              className="icon-circle-btn"
              style={{
                width: 32,
                height: 32,
                background: activePanel === 'search' ? 'var(--accent-green-light)' : undefined,
              }}
              onClick={() => setActivePanel((p) => (p === 'search' ? 'none' : 'search'))}
              aria-label="Search messages"
            >
              <Search size={14} />
            </button>

            <button
              type="button"
              className="icon-circle-btn"
              style={{
                width: 32,
                height: 32,
                background: activePanel === 'pins' ? 'var(--accent-green-light)' : undefined,
              }}
              onClick={() => setActivePanel((p) => (p === 'pins' ? 'none' : 'pins'))}
              aria-label={`Pinned messages (${pins.length})`}
              title={`Pinned messages (${pins.length})`}
            >
              <Pin size={14} />
            </button>

            <button
              type="button"
              className="icon-circle-btn"
              style={{
                width: 32,
                height: 32,
                background: activePanel === 'scheduled' ? 'var(--accent-green-light)' : undefined,
              }}
              onClick={() => setActivePanel((p) => (p === 'scheduled' ? 'none' : 'scheduled'))}
              aria-label={`Scheduled messages (${scheduledList.length})`}
              title={`Scheduled messages (${scheduledList.length})`}
            >
              <CalendarClock size={14} />
            </button>

            {isGroup && (
              <button
                type="button"
                className="icon-circle-btn"
                style={{
                  width: 32,
                  height: 32,
                  background: activePanel === 'group' ? 'var(--accent-green-light)' : undefined,
                }}
                onClick={() => setActivePanel((p) => (p === 'group' ? 'none' : 'group'))}
                aria-label="Manage group members"
              >
                <Users size={14} />
              </button>
            )}

            <button
              type="button"
              className="icon-circle-btn"
              style={{ width: 32, height: 32 }}
              onClick={() => setShowBgPicker((p) => !p)}
              aria-label="Change chat background"
            >
              <Palette size={14} />
            </button>

            {showBgPicker && (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 40,
                  zIndex: 25,
                  width: 240,
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 14,
                  boxShadow: 'var(--shadow-card)',
                  padding: 12,
                  display: 'grid',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>Wallpaper</span>
                  <select
                    value={bgScope}
                    onChange={(e) => setBgScope(e.target.value as 'conversation' | 'personal')}
                    style={{ fontSize: 11.5, borderRadius: 6, padding: '2px 6px' }}
                  >
                    <option value="conversation">Shared</option>
                    <option value="personal">Personal only</option>
                  </select>
                </div>
                {WALLPAPER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void handleWallpaperSelect(preset.spec, preset.css)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '5px 8px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      fontSize: 12.5,
                    }}
                  >
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 6,
                        background: preset.css,
                        border: '1px solid var(--border-subtle)',
                      }}
                    />
                    {preset.label}
                  </button>
                ))}
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    type="url"
                    value={customImageUrl}
                    onChange={(e) => setCustomImageUrl(e.target.value)}
                    placeholder="https:// image URL"
                    style={{
                      flex: 1,
                      fontSize: 11.5,
                      padding: '5px 8px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                  <button
                    type="button"
                    className="pill-btn pill-btn-primary"
                    style={{ fontSize: 11, padding: '4px 9px' }}
                    onClick={() => {
                      if (customImageUrl.trim()) {
                        void handleWallpaperSelect(
                          { kind: 'image', image_url: customImageUrl.trim() },
                          `url(${customImageUrl.trim()}) center / cover no-repeat`
                        );
                      }
                    }}
                  >
                    Set
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sub-panels for Search / Pins / Scheduled / Group */}
        {activePanel === 'search' && (
          <div style={subPanelStyle}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => void handleSearchInChat(e.target.value)}
                placeholder="Search in this conversation..."
                style={subInputStyle}
              />
              <button type="button" className="icon-circle-btn" style={{ width: 28, height: 28 }} onClick={() => setActivePanel('none')}>
                <X size={13} />
              </button>
            </div>
            {searchResults.length > 0 && (
              <div style={{ display: 'grid', gap: 4, maxHeight: 120, overflowY: 'auto' }}>
                {searchResults.map((hit) => (
                  <div key={hit.id} style={{ fontSize: 12, padding: '4px 8px', borderRadius: 8, background: '#fff' }}>
                    <strong>{userNameMap.get(hit.sender_id)?.display_name || 'User'}:</strong> {hit.body}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activePanel === 'pins' && (
          <div style={subPanelStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 12.5 }}>Pinned Messages ({pins.length})</strong>
              <button type="button" className="icon-circle-btn" style={{ width: 26, height: 26 }} onClick={() => setActivePanel('none')}>
                <X size={12} />
              </button>
            </div>
            {pins.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>No pinned messages yet.</div>
            ) : (
              pins.map((p) => (
                <div key={p.message_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, background: '#fff', padding: '6px 8px', borderRadius: 8 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.body}</span>
                  <button
                    type="button"
                    className="pill-btn"
                    style={{ fontSize: 11, padding: '2px 8px' }}
                    onClick={() => void handlePinToggle(p.message_id)}
                  >
                    Unpin
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {activePanel === 'scheduled' && (
          <div style={subPanelStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 12.5 }}>Scheduled Messages ({scheduledList.length})</strong>
              <button type="button" className="icon-circle-btn" style={{ width: 26, height: 26 }} onClick={() => setActivePanel('none')}>
                <X size={12} />
              </button>
            </div>
            {scheduledList.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>No scheduled messages.</div>
            ) : (
              scheduledList.map((s) => (
                <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, background: '#fff', padding: '6px 8px', borderRadius: 8, gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500 }}>{s.body}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      {s.status} • {new Date(s.scheduled_for).toLocaleString()}
                    </div>
                  </div>
                  {s.status === 'pending' && (
                    <button
                      type="button"
                      className="pill-btn"
                      style={{ fontSize: 11, color: 'var(--danger)', padding: '2px 8px' }}
                      onClick={() =>
                        void conversationsApi
                          .cancelScheduledMessage(s.id)
                          .then(() => setScheduledList((prev) => prev.filter((item) => item.id !== s.id)))
                      }
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {activePanel === 'group' && activeId && (
          <div style={subPanelStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 12.5 }}>Group Settings & Members ({members.length})</strong>
              <button type="button" className="icon-circle-btn" style={{ width: 26, height: 26 }} onClick={() => setActivePanel('none')}>
                <X size={12} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                placeholder="Group title"
                style={{ ...subInputStyle, flex: 1 }}
              />
              <button
                type="button"
                className="pill-btn"
                style={{ fontSize: 11.5 }}
                onClick={() =>
                  void conversationsApi
                    .update(activeId, renameTitle.trim())
                    .then(() => onConversationsChanged())
                }
              >
                Rename
              </button>
              <button
                type="button"
                className="pill-btn"
                style={{ fontSize: 11.5, color: 'var(--danger)' }}
                onClick={() =>
                  void conversationsApi
                    .remove(activeId)
                    .then(() => {
                      onConversationsChanged();
                      onBack();
                    })
                }
              >
                Delete
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                value={addMemberId}
                onChange={(e) => setAddMemberId(e.target.value)}
                style={{ ...subInputStyle, flex: 1 }}
              >
                <option value="">Select user to add…</option>
                {users
                  .filter((u) => !members.some((m) => m.user_id === u.id))
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.display_name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="pill-btn pill-btn-primary"
                style={{ fontSize: 11.5 }}
                onClick={() => {
                  if (!addMemberId) return;
                  void conversationsApi
                    .addMembers(activeId, [addMemberId])
                    .then((updated) => {
                      setMembers(updated);
                      setAddMemberId('');
                    });
                }}
              >
                <UserPlus size={12} /> Add
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {members.map((m) => (
                <span
                  key={m.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11.5,
                    background: '#fff',
                    padding: '3px 8px',
                    borderRadius: 9999,
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {m.display_name} ({m.role})
                  {m.user_id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() =>
                        void conversationsApi
                          .removeMember(activeId, m.user_id)
                          .then(() => setMembers((prev) => prev.filter((x) => x.user_id !== m.user_id)))
                      }
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: 'var(--danger)' }}
                      aria-label={`Remove ${m.display_name}`}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Messages Timeline */}
        <div
          style={{
            flex: 1,
            padding: 18,
            background: wallpaper,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit' }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {loadingMsgs ? (
            <div style={{ margin: 'auto', fontSize: 13, color: 'var(--text-secondary)' }}>
              Loading conversation…
            </div>
          ) : messages.length === 0 ? (
            <div
              style={{
                margin: 'auto',
                padding: '16px 22px',
                borderRadius: 16,
                background: 'rgba(255,255,255,0.8)',
                fontSize: 13,
                color: 'var(--text-secondary)',
              }}
            >
              No messages yet — say hello to start the studio thread!
            </div>
          ) : (
            messages.map((m) => {
              const isMine = m.sender_id === currentUser.id;
              const sender = userNameMap.get(m.sender_id);
              const senderName = isMine ? 'You' : sender?.display_name || 'Teammate';
              const gifUrl =
                typeof m.metadata?.gif_url === 'string' ? m.metadata.gif_url : undefined;
              const msgUrl = extractFirstUrl(m.body);
              const preview = msgUrl ? linkPreviews[msgUrl] : undefined;
              const replyTarget = m.reply_to_id
                ? messages.find((cand) => cand.id === m.reply_to_id)
                : null;
              const isPinned = pins.some((p) => p.message_id === m.id);

              // Group flat reaction rows into counts + mine
              const reactionGroups = new Map<string, { emoji: string; count: number; mine: boolean }>();
              for (const r of m.reactions || []) {
                const existing = reactionGroups.get(r.emoji) || {
                  emoji: r.emoji,
                  count: 0,
                  mine: false,
                };
                existing.count += 1;
                if (r.user_id === currentUser.id) existing.mine = true;
                reactionGroups.set(r.emoji, existing);
              }

              return (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isMine ? 'flex-end' : 'flex-start',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {!isMine && <Avatar name={senderName} size={22} />}
                    <span style={{ fontWeight: 600 }}>{senderName}</span>
                    <span>
                      {new Date(m.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {m.edited_at ? ' (edited)' : ''}
                      {isPinned ? ' • Pinned' : ''}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '82%' }}>
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 16,
                        background: isMine ? 'var(--bg-sage-soft)' : '#ffffff',
                        border: '1px solid var(--border-subtle)',
                        boxShadow: '0 2px 6px rgba(17, 24, 20, 0.04)',
                        fontSize: 13.5,
                        lineHeight: 1.45,
                        wordBreak: 'break-word',
                      }}
                    >
                      {replyTarget && (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-secondary)',
                            borderLeft: '2px solid var(--accent-green)',
                            paddingLeft: 8,
                            marginBottom: 6,
                          }}
                        >
                          Replying to: {replyTarget.body.slice(0, 80)}
                        </div>
                      )}

                      {editingMsgId === m.id ? (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type="text"
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            style={{ ...subInputStyle, minWidth: 180 }}
                          />
                          <button
                            type="button"
                            className="pill-btn pill-btn-primary"
                            style={{ fontSize: 11.5, padding: '4px 8px' }}
                            onClick={() => void handleSaveEdit(m.id)}
                          >
                            <Check size={12} />
                          </button>
                          <button
                            type="button"
                            className="pill-btn"
                            style={{ fontSize: 11.5, padding: '4px 8px' }}
                            onClick={() => setEditingMsgId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          {gifUrl && (
                            <img
                              src={gifUrl}
                              alt="GIF attachment"
                              style={{ maxWidth: 220, borderRadius: 10, display: 'block', marginBottom: 6 }}
                            />
                          )}
                          {m.body && !(gifUrl && m.body === 'GIF') && <span>{m.body}</span>}

                          {m.metadata &&
                            typeof m.metadata === 'object' &&
                            m.metadata.event === 'call_started' &&
                            typeof m.metadata.meeting_id === 'string' && (
                              <div style={{ marginTop: 8 }}>
                                <button
                                  type="button"
                                  className="pill-btn pill-btn-primary"
                                  style={{ fontSize: 12, padding: '5px 12px' }}
                                  onClick={() =>
                                    onJoinCallMeeting(
                                      String(m.metadata!.meeting_id),
                                      m.metadata!.call_type === 'audio' ? 'audio' : 'video'
                                    )
                                  }
                                >
                                  {m.metadata.call_type === 'audio' ? (
                                    <Phone size={13} />
                                  ) : (
                                    <Video size={13} />
                                  )}
                                  Join {m.metadata.call_type === 'audio' ? 'Audio' : 'Video'} Call
                                </button>
                              </div>
                            )}

                          {m.attachments && m.attachments.length > 0 && (
                            <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
                              {m.attachments.map((att) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  className="pill-btn"
                                  style={{ fontSize: 11.5, padding: '4px 10px' }}
                                  onClick={() => void handleDownloadAttachment(att.id, att.file_name)}
                                >
                                  <Download size={12} /> {att.file_name} (
                                  {Math.max(1, Math.round(att.size_bytes / 1024))} KB)
                                </button>
                              ))}
                            </div>
                          )}

                          {preview && (
                            <a
                              href={preview.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'block',
                                marginTop: 8,
                                padding: '8px 10px',
                                borderRadius: 10,
                                border: '1px solid var(--border-subtle)',
                                background: '#ffffff',
                                textDecoration: 'none',
                                color: 'inherit',
                              }}
                            >
                              {preview.title && (
                                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{preview.title}</div>
                              )}
                              {preview.description && (
                                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                                  {preview.description.slice(0, 120)}
                                </div>
                              )}
                            </a>
                          )}
                        </>
                      )}

                      {/* Reactions row */}
                      {reactionGroups.size > 0 && (
                        <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                          {Array.from(reactionGroups.values()).map((r) => (
                            <button
                              key={r.emoji}
                              type="button"
                              onClick={() => void handleToggleReaction(m.id, r.emoji, r.mine)}
                              style={{
                                padding: '2px 7px',
                                borderRadius: 9999,
                                border: '1px solid',
                                borderColor: r.mine ? 'var(--accent-green)' : 'var(--border-subtle)',
                                background: r.mine ? 'var(--accent-green-light)' : '#ffffff',
                                fontSize: 11.5,
                                cursor: 'pointer',
                              }}
                            >
                              {r.emoji} {r.count}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Quick message actions */}
                    <div style={{ display: 'flex', gap: 3, position: 'relative' }}>
                      <button
                        type="button"
                        onClick={() => setReactPickerMsgId((p) => (p === m.id ? null : m.id))}
                        aria-label="React to message"
                        style={miniActionBtn}
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyTo(m)}
                        aria-label="Reply to message"
                        style={miniActionBtn}
                      >
                        <Reply size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePinToggle(m.id)}
                        aria-label={isPinned ? 'Unpin message' : 'Pin message'}
                        style={miniActionBtn}
                      >
                        <Pin size={12} />
                      </button>
                      {isMine && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(m.id);
                              setEditDraft(m.body);
                            }}
                            aria-label="Edit message"
                            style={miniActionBtn}
                          >
                            <Edit3 size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(m.id)}
                            aria-label="Delete message"
                            style={{ ...miniActionBtn, color: 'var(--danger)' }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}

                      {reactPickerMsgId === m.id && (
                        <div
                          style={{
                            position: 'absolute',
                            bottom: 30,
                            right: isMine ? 0 : undefined,
                            left: isMine ? undefined : 0,
                            background: '#ffffff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 9999,
                            boxShadow: 'var(--shadow-card)',
                            padding: '4px 6px',
                            display: 'flex',
                            gap: 2,
                            zIndex: 15,
                          }}
                        >
                          {QUICK_EMOJIS.slice(0, 5).map((emoji) => {
                            const mine = Boolean(reactionGroups.get(emoji)?.mine);
                            return (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => void handleToggleReaction(m.id, emoji, mine)}
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  cursor: 'pointer',
                                  fontSize: 15,
                                  padding: '2px 4px',
                                }}
                              >
                                {emoji}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Reply / Attachment / GIF / Schedule Preview Strip */}
        {(replyTo || pendingAttachments.length > 0 || selectedGif || showSchedule) && (
          <div
            style={{
              padding: '8px 16px',
              background: 'var(--bg-sage-soft)',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              fontSize: 12.5,
            }}
          >
            {replyTo && (
              <span className="pill-btn" style={{ padding: '4px 10px', fontSize: 12 }}>
                <Reply size={12} /> {replyTo.body.slice(0, 40)}
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                >
                  ×
                </button>
              </span>
            )}
            {pendingAttachments.map((att) => (
              <span key={att.id} className="pill-btn" style={{ padding: '4px 10px', fontSize: 12 }}>
                📎 {att.name}
              </span>
            ))}
            {selectedGif && (
              <span className="pill-btn" style={{ padding: '4px 10px', fontSize: 12 }}>
                GIF ready
                <button
                  type="button"
                  onClick={() => setSelectedGif(null)}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                >
                  ×
                </button>
              </span>
            )}
            {showSchedule && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                Send at:
                <input
                  type="datetime-local"
                  value={scheduleAt}
                  onChange={(e) => setScheduleAt(e.target.value)}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle)',
                    fontSize: 12,
                  }}
                />
              </label>
            )}
          </div>
        )}

        {/* Composer Bar */}
        <form
          onSubmit={handleSend}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 16px',
            background: '#ffffff',
            borderTop: '1px solid var(--border-subtle)',
            position: 'relative',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            hidden
            onChange={(e) => void handleFileSelect(e)}
          />
          <button
            type="button"
            className="icon-circle-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            aria-label="Attach file"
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
            onChange={(e) => handleDraftChange(e.target.value)}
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
            {showSchedule && scheduleAt ? 'Schedule' : 'Send'} <Send size={14} />
          </button>
        </form>
      </main>
    </div>
  );
};

const subPanelStyle: React.CSSProperties = {
  padding: '10px 16px',
  background: 'var(--bg-sage-soft)',
  borderBottom: '1px solid var(--border-subtle)',
  display: 'grid',
  gap: 8,
};

const subInputStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 10,
  border: '1px solid var(--border-subtle)',
  fontSize: 12.5,
  background: '#ffffff',
  width: '100%',
};

const miniActionBtn: React.CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 9999,
  border: '1px solid var(--border-subtle)',
  background: 'rgba(255,255,255,0.9)',
  color: 'var(--text-secondary)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  flexShrink: 0,
};

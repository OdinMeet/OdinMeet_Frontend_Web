import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  Check,
  Clock,
  Edit3,
  FileText,
  Image as ImageIcon,
  MonitorUp,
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
  Star,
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
import { FlyoutRadialRail, RadialNavId, StudioHeader } from './StudioChrome';

interface ChatViewProps {
  currentUser: UserProfile;
  users: UserProfile[];
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  presenceMap: Record<string, PresenceStatus | string>;
  myPresence: PresenceStatus;
  soundEnabled: boolean;
  onPresenceChange: (status: PresenceStatus) => void;
  onToggleSound: () => void;
  onLogout: () => void;
  onSelectConversation: (conversationId: string) => void;
  onSelectPerson: (personId: string) => void;
  onStartDirectCall: (
    person: UserProfile,
    callType: 'audio' | 'video' | 'screen',
    conversationId?: string
  ) => void;
  onStartGroupCall: (
    conversationId: string,
    callType: 'audio' | 'video' | 'screen'
  ) => void;
  onJoinCallMeeting: (meetingId: string, callType: 'audio' | 'video') => void;
  onConversationsChanged: () => void;
  onBack: () => void;
  onOpenSearch: () => void;
  onNewMeeting: () => void;
  onScheduleMeeting: () => void;
  onNewGroup: () => void;
  onJoinByCode: (code: string) => void;
  onOpenSettings: () => void;
  onNavigateSection: (section: RadialNavId) => void;
}

const WALLPAPER_PRESETS: Array<{ id: string; label: string; css: string; spec: BackgroundSpec }> = [
  { id: 'sage-mist', label: 'Studio Clean', css: 'transparent', spec: { kind: 'preset', preset_id: 'sage-mist', color: '#FFFFFF' } },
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
  if (!bg || typeof bg !== 'object') return 'transparent';
  const spec = bg as BackgroundSpec;
  if (spec.kind === 'none') return 'transparent';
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
  return 'transparent';
}

function formatSidebarTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatDayDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Today';
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return 'Today';
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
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
  myPresence,
  soundEnabled,
  onPresenceChange,
  onToggleSound,
  onLogout,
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
  onJoinByCode,
  onOpenSettings,
  onNavigateSection,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sidebarQuery, setSidebarQuery] = useState('');
  const [showDmPicker, setShowDmPicker] = useState(false);
  const [mobilePane, setMobilePane] = useState<'list' | 'thread'>(
    activeConversationId ? 'thread' : 'list'
  );
  const favStorageKey = `odinmeet_fav_convs_${currentUser.id}`;
  const [favIds, setFavIds] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem(favStorageKey);
      if (saved) return JSON.parse(saved) as string[];
    } catch {
      // ignore storage errors
    }
    return [];
  });

  // Pickers, Popovers & Drawers
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [selectedGif, setSelectedGif] = useState<string | null>(null);
  const [showBgPicker, setShowBgPicker] = useState(false);
  const [bgScope, setBgScope] = useState<'conversation' | 'personal'>('conversation');
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [wallpaper, setWallpaper] = useState<string>('transparent');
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenSearch]);

  const toggleFavourite = (convId: string) => {
    setFavIds((prev) => {
      const next = prev.includes(convId)
        ? prev.filter((id) => id !== convId)
        : [convId, ...prev];
      try {
        window.localStorage.setItem(favStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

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


  const resolveConvPeer = useCallback(
    (summary: ConversationSummary): UserProfile | null => {
      const c = summary.conversation;
      if (c.kind !== 'direct' && c.kind !== 'dm') return null;
      if (c.id === activeId && peerMember) return peerMember;
      if (c.dm_pair_key) {
        const byPair = users.find(
          (u) => u.id !== currentUser.id && c.dm_pair_key?.includes(u.id)
        );
        if (byPair) return byPair;
      }
      if (c.title) {
        const byTitle = users.find(
          (u) => u.id !== currentUser.id && u.display_name === c.title
        );
        if (byTitle) return byTitle;
      }
      if (c.created_by && c.created_by !== currentUser.id) {
        return userNameMap.get(c.created_by) || null;
      }
      return null;
    },
    [activeId, peerMember, users, currentUser.id, userNameMap]
  );

  const convDisplayTitle = useCallback(
    (summary: ConversationSummary): string => {
      const c = summary.conversation;
      if (c.title?.trim()) return c.title;
      const peer = resolveConvPeer(summary);
      if (peer?.display_name) return peer.display_name;
      if (c.kind === 'direct' || c.kind === 'dm') return 'Direct Message';
      if (c.kind === 'meeting') return 'Meeting Chat';
      return 'Studio Group';
    },
    [resolveConvPeer]
  );

  const sortedConversations = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    return [...conversations]
      .sort(
        (a, b) =>
          new Date(b.conversation.updated_at || b.conversation.created_at).getTime() -
          new Date(a.conversation.updated_at || a.conversation.created_at).getTime()
      )
      .filter((summary) => {
        if (!q) return true;
        const title = convDisplayTitle(summary).toLowerCase();
        const peer = resolveConvPeer(summary);
        return (
          title.includes(q) ||
          (peer?.email || '').toLowerCase().includes(q) ||
          summary.conversation.kind.toLowerCase().includes(q)
        );
      });
  }, [conversations, sidebarQuery, convDisplayTitle, resolveConvPeer]);

  const favouriteConvs = useMemo(
    () => sortedConversations.filter((s) => favIds.includes(s.conversation.id)),
    [sortedConversations, favIds]
  );

  const regularConvs = useMemo(
    () => sortedConversations.filter((s) => s.conversation.kind !== 'meeting'),
    [sortedConversations]
  );

  const meetingConvs = useMemo(
    () => sortedConversations.filter((s) => s.conversation.kind === 'meeting'),
    [sortedConversations]
  );

  const latestActivePreview = useMemo(() => {
    if (messages.length === 0) return null;
    const last = messages[messages.length - 1];
    return last.body || (last.attachments?.length ? 'Shared an attachment' : 'New message');
  }, [messages]);

  const handleDeleteConversation = async () => {
    if (!activeId) return;
    try {
      await conversationsApi.remove(activeId);
      setActivePanel('none');
      onConversationsChanged();
      setMobilePane('list');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to delete this conversation'
      );
    }
  };

  const renderSidebarRow = (
    summary: ConversationSummary,
    keyPrefix: string,
    isMeetingBadge = false
  ) => {
    const c = summary.conversation;
    const isActive = c.id === activeId;
    const isFav = favIds.includes(c.id);
    const title = convDisplayTitle(summary);
    const peer = resolveConvPeer(summary);
    const peerPresence = peer ? String(presenceMap[peer.id] || 'offline') : 'offline';
    const isPeerOnline = peer ? peerPresence !== 'offline' : false;
    const timeLabel = formatSidebarTime(c.updated_at || c.created_at);
    const snippet =
      isActive && latestActivePreview
        ? latestActivePreview
        : c.kind === 'meeting'
          ? 'Meeting thread • Call & notes'
          : peer?.email
            ? peer.email
            : c.kind === 'group'
              ? 'Studio group conversation'
              : 'Direct studio conversation';

    return (
      <div
        key={`${keyPrefix}-${c.id}`}
        role="button"
        tabIndex={0}
        onClick={() => {
          onSelectConversation(c.id);
          setMobilePane('thread');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectConversation(c.id);
            setMobilePane('thread');
          }
        }}
        className={`km-chat-row group ${isActive ? 'active' : ''}`}
      >
        {isMeetingBadge ? (
          <div
            className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center"
            style={{ backgroundColor: 'var(--odin-yellow)', color: 'var(--odin-ink)' }}
          >
            <Users size={16} />
          </div>
        ) : (
          <Avatar
            name={title}
            avatarUrl={peer?.avatar_url}
            size={36}
            online={isPeerOnline}
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className="font-headline font-semibold text-[13px] truncate"
              style={{ color: 'var(--km-on-surface)' }}
            >
              {title}
            </span>
            <span className="text-[11px] km-muted shrink-0">{timeLabel}</span>
          </div>
          <div className="flex items-center justify-between gap-1.5 mt-0.5">
            <span className="text-[11.5px] km-muted truncate">{snippet}</span>
            <div className="flex items-center gap-1 shrink-0">
              {summary.unread_count > 0 && (
                <span
                  className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded-full"
                  style={{
                    backgroundColor: 'var(--odin-yellow)',
                    color: 'var(--odin-ink)',
                  }}
                >
                  {summary.unread_count}
                </span>
              )}
              <button
                type="button"
                aria-label={isFav ? `Remove ${title} from favourites` : `Add ${title} to favourites`}
                title={isFav ? 'Remove from Favourites' : 'Add to Favourites'}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFavourite(c.id);
                }}
                className={`p-0.5 rounded transition-opacity ${
                  isFav ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                }`}
                style={{
                  color: isFav ? 'var(--odin-yellow)' : 'var(--km-on-surface-variant)',
                }}
              >
                <Star size={12} fill={isFav ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const activeConvSummary = conversations.find((s) => s.conversation.id === activeId);
  const isGroup = activeConv?.kind === 'group';
  const isMeetingChat = activeConv?.kind === 'meeting';
  const activePeerPresence = peerMember
    ? String(presenceMap[peerMember.id] || 'available')
    : null;
  const activeIsFav = Boolean(activeId && favIds.includes(activeId));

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
        onGoHome={onBack}
      />

      {/* Centered Global Search Pill */}
      <div className="km-global-search-wrap">
        <div className="km-global-search-pill">
          <span
            className="material-symbols-outlined text-[18px] km-muted shrink-0"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={sidebarQuery}
            onChange={(e) => setSidebarQuery(e.target.value)}
            placeholder="Search people, meetings, or shared content..."
            aria-label="Search chats, teammates, or open global search"
            className="km-global-search-input"
          />
          {sidebarQuery ? (
            <button
              type="button"
              onClick={() => setSidebarQuery('')}
              aria-label="Clear filter"
              className="km-muted hover:opacity-80"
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

      {/* Rounded Studio Frame */}
      <div className="km-studio-frame">
        <FlyoutRadialRail
          activeSection="chat"
          onSelectSection={(sec) => {
            if (sec === 'home') onBack();
            else onNavigateSection(sec);
          }}
        />

        <div className="km-chat-body" data-mobile-pane={mobilePane}>
          {/* Left Chats List Sidebar */}
          <aside className="km-chats-sidebar" aria-label="Conversations list">
            <div className="km-chats-sidebar-head">
              <div className="flex items-center gap-2">
                <h1
                  className="font-headline font-semibold text-[16px] m-0"
                  style={{ color: 'var(--km-on-surface)' }}
                >
                  Chats
                </h1>
                <span
                  className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--odin-yellow)',
                    color: 'var(--odin-ink)',
                  }}
                >
                  {sortedConversations.length}
                </span>
              </div>

              <div className="relative flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowDmPicker((v) => !v)}
                  title="Start direct message"
                  aria-label="Start direct message"
                  className="km-icon-btn-sm"
                >
                  <Plus size={14} />
                </button>
                <button
                  type="button"
                  onClick={onNewGroup}
                  title="Create new group"
                  aria-label="Create new group"
                  className="km-icon-btn-sm"
                >
                  <Users size={14} />
                </button>

                {showDmPicker && (
                  <div className="km-popover absolute right-0 top-9 w-60 rounded-xl p-2 shadow-xl z-30">
                    <div className="flex items-center justify-between px-2 py-1 mb-1 border-b border-[var(--km-outline-variant)]">
                      <span className="font-label text-[11px] font-semibold km-muted">
                        Message teammate
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowDmPicker(false)}
                        className="km-muted hover:opacity-80"
                      >
                        <X size={12} />
                      </button>
                    </div>
                    <div className="max-h-52 overflow-y-auto flex flex-col gap-0.5">
                      {users
                        .filter((u) => u.id !== currentUser.id)
                        .map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              setShowDmPicker(false);
                              setMobilePane('thread');
                              onSelectPerson(u.id);
                            }}
                            className="flex items-center gap-2 w-full text-left px-2 py-1.5 rounded-lg hover:bg-[var(--km-surface-container)]"
                          >
                            <Avatar
                              name={u.display_name}
                              avatarUrl={u.avatar_url}
                              size={24}
                              online={presenceMap[u.id] !== 'offline'}
                            />
                            <span className="text-[12.5px] font-medium truncate">
                              {u.display_name}
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="km-chats-list-scroll">
              {/* ☆ FAVOURITES */}
              {favouriteConvs.length > 0 && (
                <div className="mb-2">
                  <div className="km-chat-group-label">
                    <span className="flex items-center gap-1">
                      <Star size={11} />
                      <span>Favourites</span>
                    </span>
                    <span>{favouriteConvs.length}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {favouriteConvs.map((s) =>
                      renderSidebarRow(s, 'fav', s.conversation.kind === 'meeting')
                    )}
                  </div>
                </div>
              )}

              {/* CHATS (NEW TO OLD) */}
              <div className="mb-2">
                <div className="km-chat-group-label">
                  <span>Chats (New to Old)</span>
                  <span>{regularConvs.length}</span>
                </div>
                {regularConvs.length === 0 ? (
                  <div className="px-2 py-2 text-[12px] km-muted">
                    No direct or group chats yet.
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {regularConvs.map((s) => renderSidebarRow(s, 'chat', false))}
                  </div>
                )}
              </div>

              {/* MEETING CHATS */}
              <div>
                <div className="km-chat-group-label">
                  <span className="flex items-center gap-1">
                    <Users size={11} />
                    <span>Meeting Chats</span>
                  </span>
                  <span>{meetingConvs.length}</span>
                </div>
                {meetingConvs.length === 0 ? (
                  <div className="px-2 py-2 text-[12px] km-muted">
                    No meeting threads yet.
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {meetingConvs.map((s) => renderSidebarRow(s, 'mtg', true))}
                  </div>
                )}
              </div>
            </div>
          </aside>

          {/* Right Active Conversation Thread */}
          <main className="km-chat-main" aria-label="Active conversation">
            {/* Conversation Top Bar */}
            <div className="km-chat-conv-head flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobilePane('list')}
                  className="km-mobile-back-chats km-pill-secondary text-[12px]"
                  style={{ padding: '4px 10px' }}
                >
                  <ArrowLeft size={13} />
                  <span>Chats</span>
                </button>

                {activeId ? (
                  <>
                    {isMeetingChat ? (
                      <div
                        className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center"
                        style={{
                          backgroundColor: 'var(--odin-yellow)',
                          color: 'var(--odin-ink)',
                        }}
                      >
                        <Users size={18} />
                      </div>
                    ) : (
                      <Avatar
                        name={headerTitle}
                        avatarUrl={peerMember?.avatar_url}
                        size={40}
                        online={Boolean(
                          peerMember && presenceMap[peerMember.id] !== 'offline'
                        )}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2
                          className="font-headline font-semibold text-[15px] truncate m-0"
                          style={{ color: 'var(--km-on-surface)' }}
                        >
                          {headerTitle}
                        </h2>
                        {peerMember && presenceMap[peerMember.id] !== 'offline' && (
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: '#15803D' }}
                            title={activePeerPresence || 'available'}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => activeId && toggleFavourite(activeId)}
                          title={activeIsFav ? 'Remove from Favourites' : 'Star conversation'}
                          aria-label={activeIsFav ? 'Unstar conversation' : 'Star conversation'}
                          className="p-0.5 rounded km-muted hover:opacity-90"
                          style={{
                            color: activeIsFav ? 'var(--odin-yellow)' : undefined,
                          }}
                        >
                          <Star size={13} fill={activeIsFav ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                      <div className="text-[12px] km-muted truncate">
                        {typingUsers.length > 0
                          ? `${typingUsers.join(', ')} typing…`
                          : peerMember
                            ? `${(activePeerPresence || 'available').replace(/^./, (ch) =>
                                ch.toUpperCase()
                              )} • ${peerMember.email}`
                            : isMeetingChat
                              ? `Meeting Chat • ${members.length || 1} participant${
                                  members.length === 1 ? '' : 's'
                                }`
                              : `Group Chat • ${members.length || 1} member${
                                  members.length === 1 ? '' : 's'
                                }`}
                      </div>
                    </div>
                  </>
                ) : (
                  <div>
                    <h2
                      className="font-headline font-semibold text-[15px] m-0"
                      style={{ color: 'var(--km-on-surface)' }}
                    >
                      Select a conversation
                    </h2>
                    <div className="text-[12px] km-muted">
                      Choose a teammate, group, or meeting chat from the left list
                    </div>
                  </div>
                )}
              </div>

              {/* Right Call Actions + Preserved Extra Chat Controls */}
              {activeId && (
                <div className="flex items-center gap-1.5 flex-wrap relative">
                  <button
                    type="button"
                    className="km-round-action-btn"
                    title="Start Audio Call"
                    aria-label="Start Audio Call"
                    onClick={() =>
                      peerMember
                        ? onStartDirectCall(peerMember, 'audio', activeId)
                        : onStartGroupCall(activeId, 'audio')
                    }
                  >
                    <Phone size={16} />
                  </button>

                  <button
                    type="button"
                    className="km-round-action-btn primary"
                    title="Start Video Call"
                    aria-label="Start Video Call"
                    onClick={() =>
                      peerMember
                        ? onStartDirectCall(peerMember, 'video', activeId)
                        : onStartGroupCall(activeId, 'video')
                    }
                  >
                    <Video size={16} />
                  </button>

                  <button
                    type="button"
                    className="km-round-action-btn"
                    title="Start Screen Share Call"
                    aria-label="Start Screen Share Call"
                    onClick={() =>
                      peerMember
                        ? onStartDirectCall(peerMember, 'screen', activeId)
                        : onStartGroupCall(activeId, 'screen')
                    }
                  >
                    <MonitorUp size={16} />
                  </button>

                  <div className="w-px h-5 mx-1 bg-[var(--km-outline-variant)]" />

                  <button
                    type="button"
                    className="km-icon-btn-sm"
                    title="Search messages in chat"
                    aria-label="Search messages in chat"
                    onClick={() =>
                      setActivePanel((p) => (p === 'search' ? 'none' : 'search'))
                    }
                  >
                    <Search size={14} />
                  </button>

                  <button
                    type="button"
                    className="km-icon-btn-sm relative"
                    title="Pinned messages"
                    aria-label="Pinned messages"
                    onClick={() => setActivePanel((p) => (p === 'pins' ? 'none' : 'pins'))}
                  >
                    <Pin size={14} />
                    {pins.length > 0 && (
                      <span
                        className="absolute -top-1 -right-1 text-[9px] font-mono font-bold px-1 rounded-full"
                        style={{
                          backgroundColor: 'var(--odin-yellow)',
                          color: 'var(--odin-ink)',
                        }}
                      >
                        {pins.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    className="km-icon-btn-sm relative"
                    title="Scheduled messages"
                    aria-label="Scheduled messages"
                    onClick={() =>
                      setActivePanel((p) => (p === 'scheduled' ? 'none' : 'scheduled'))
                    }
                  >
                    <CalendarClock size={14} />
                    {scheduledList.length > 0 && (
                      <span
                        className="absolute -top-1 -right-1 text-[9px] font-mono font-bold px-1 rounded-full"
                        style={{
                          backgroundColor: 'var(--odin-yellow)',
                          color: 'var(--odin-ink)',
                        }}
                      >
                        {scheduledList.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    className="km-icon-btn-sm"
                    title="Schedule a meeting"
                    aria-label="Schedule a meeting"
                    onClick={onScheduleMeeting}
                  >
                    <CalendarPlus size={14} />
                  </button>

                  <button
                    type="button"
                    className="km-icon-btn-sm"
                    title="Chat settings, members & delete chat"
                    aria-label="Chat settings, members and delete chat"
                    onClick={() =>
                      setActivePanel((p) => (p === 'group' ? 'none' : 'group'))
                    }
                  >
                    <Settings size={14} />
                  </button>

                  <button
                    type="button"
                    className="km-icon-btn-sm"
                    title="Change chat wallpaper"
                    aria-label="Change chat wallpaper"
                    onClick={() => setShowBgPicker((v) => !v)}
                  >
                    <Palette size={14} />
                  </button>

                  {showBgPicker && (
                    <div className="km-popover absolute right-0 top-11 z-30 w-60 rounded-xl p-3 shadow-xl grid gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold">Wallpaper</span>
                        <select
                          value={bgScope}
                          onChange={(e) =>
                            setBgScope(e.target.value as 'conversation' | 'personal')
                          }
                          className="km-input text-[11px] rounded-md px-1.5 py-0.5"
                        >
                          <option value="conversation">Shared</option>
                          <option value="personal">Personal only</option>
                        </select>
                      </div>
                      {WALLPAPER_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            void handleWallpaperSelect(preset.spec, preset.css)
                          }
                          className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[var(--km-surface-container)] text-left text-[12.5px]"
                        >
                          <span
                            className="w-4 h-4 rounded border border-[var(--km-outline-variant)]"
                            style={{
                              background:
                                preset.css === 'transparent' ? '#FFFFFF' : preset.css,
                            }}
                          />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                      <div className="flex gap-1">
                        <input
                          type="url"
                          value={customImageUrl}
                          onChange={(e) => setCustomImageUrl(e.target.value)}
                          placeholder="https:// image URL"
                          className="km-input flex-1 text-[11.5px] px-2 py-1 rounded-lg"
                        />
                        <button
                          type="button"
                          className="km-pill-primary text-[11px]"
                          style={{ padding: '4px 9px' }}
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
              )}
            </div>

            {/* Sub-panels for Search / Pins / Scheduled / Chat & Group Settings (incl. Delete Chat) */}
            {activePanel === 'search' && (
              <div className="px-4 py-2.5 border-b border-[var(--km-outline-variant)] bg-[var(--km-surface-container-low)] grid gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => void handleSearchInChat(e.target.value)}
                    placeholder="Search in this conversation..."
                    className="km-input flex-1 rounded-lg px-3 py-1.5 text-[12.5px]"
                  />
                  <button
                    type="button"
                    className="km-icon-btn-sm"
                    onClick={() => setActivePanel('none')}
                  >
                    <X size={13} />
                  </button>
                </div>
                {searchResults.length > 0 && (
                  <div className="grid gap-1 max-h-32 overflow-y-auto">
                    {searchResults.map((hit) => (
                      <div
                        key={hit.id}
                        className="text-[12px] px-2.5 py-1.5 rounded-lg bg-[var(--km-surface-container-lowest)] border border-[var(--km-outline-variant)]"
                      >
                        <strong>
                          {userNameMap.get(hit.sender_id)?.display_name || 'User'}:
                        </strong>{' '}
                        {hit.body}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activePanel === 'pins' && (
              <div className="px-4 py-2.5 border-b border-[var(--km-outline-variant)] bg-[var(--km-surface-container-low)] grid gap-2">
                <div className="flex items-center justify-between">
                  <strong className="text-[12.5px]">
                    Pinned Messages ({pins.length})
                  </strong>
                  <button
                    type="button"
                    className="km-icon-btn-sm"
                    onClick={() => setActivePanel('none')}
                  >
                    <X size={12} />
                  </button>
                </div>
                {pins.length === 0 ? (
                  <div className="text-[12px] km-muted">No pinned messages yet.</div>
                ) : (
                  pins.map((p) => (
                    <div
                      key={p.message_id}
                      className="flex items-center justify-between gap-2 text-[12px] bg-[var(--km-surface-container-lowest)] border border-[var(--km-outline-variant)] px-2.5 py-1.5 rounded-lg"
                    >
                      <span className="truncate">{p.body}</span>
                      <button
                        type="button"
                        className="km-pill-secondary text-[11px]"
                        style={{ padding: '2px 8px' }}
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
              <div className="px-4 py-2.5 border-b border-[var(--km-outline-variant)] bg-[var(--km-surface-container-low)] grid gap-2">
                <div className="flex items-center justify-between">
                  <strong className="text-[12.5px]">
                    Scheduled Messages ({scheduledList.length})
                  </strong>
                  <button
                    type="button"
                    className="km-icon-btn-sm"
                    onClick={() => setActivePanel('none')}
                  >
                    <X size={12} />
                  </button>
                </div>
                {scheduledList.length === 0 ? (
                  <div className="text-[12px] km-muted">No scheduled messages.</div>
                ) : (
                  scheduledList.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 text-[12px] bg-[var(--km-surface-container-lowest)] border border-[var(--km-outline-variant)] px-2.5 py-1.5 rounded-lg"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{s.body}</div>
                        <div className="text-[11px] km-muted">
                          {s.status} • {new Date(s.scheduled_for).toLocaleString()}
                        </div>
                      </div>
                      {s.status === 'pending' && (
                        <button
                          type="button"
                          className="km-pill-secondary text-[11px]"
                          style={{ padding: '2px 8px', color: '#BA1A1A' }}
                          onClick={() =>
                            void conversationsApi
                              .cancelScheduledMessage(s.id)
                              .then(() =>
                                setScheduledList((prev) =>
                                  prev.filter((item) => item.id !== s.id)
                                )
                              )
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
              <div className="px-4 py-3 border-b border-[var(--km-outline-variant)] bg-[var(--km-surface-container-low)] grid gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[12.5px]">
                    {isGroup || isMeetingChat
                      ? `Chat Settings & Members (${members.length})`
                      : `Conversation Options`}
                  </strong>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="km-pill-secondary text-[11.5px]"
                      style={{ color: '#BA1A1A', padding: '3px 10px' }}
                      onClick={() => void handleDeleteConversation()}
                    >
                      <Trash2 size={12} />
                      <span>Delete Chat</span>
                    </button>
                    <button
                      type="button"
                      className="km-icon-btn-sm"
                      onClick={() => setActivePanel('none')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>

                {(isGroup || isMeetingChat) && (
                  <>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={renameTitle}
                        onChange={(e) => setRenameTitle(e.target.value)}
                        placeholder="Group title"
                        className="km-input flex-1 rounded-lg px-2.5 py-1 text-[12px]"
                      />
                      <button
                        type="button"
                        className="km-pill-secondary text-[11.5px]"
                        onClick={() =>
                          void conversationsApi
                            .update(activeId, renameTitle.trim())
                            .then(() => onConversationsChanged())
                        }
                      >
                        Rename
                      </button>
                    </div>

                    <div className="flex gap-1.5">
                      <select
                        value={addMemberId}
                        onChange={(e) => setAddMemberId(e.target.value)}
                        className="km-input flex-1 rounded-lg px-2.5 py-1 text-[12px]"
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
                        className="km-pill-primary text-[11.5px]"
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
                        <UserPlus size={12} />
                        <span>Add</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {members.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1 text-[11.5px] bg-[var(--km-surface-container-lowest)] px-2.5 py-0.5 rounded-full border border-[var(--km-outline-variant)]"
                        >
                          {m.display_name} ({m.role})
                          {m.user_id !== currentUser.id && (
                            <button
                              type="button"
                              onClick={() =>
                                void conversationsApi
                                  .removeMember(activeId, m.user_id)
                                  .then(() =>
                                    setMembers((prev) =>
                                      prev.filter((x) => x.user_id !== m.user_id)
                                    )
                                  )
                              }
                              style={{ color: '#BA1A1A' }}
                              aria-label={`Remove ${m.display_name}`}
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Messages Timeline */}
            <div
              className="flex-1 px-6 py-4 overflow-y-auto flex flex-col gap-3"
              style={{
                background: wallpaper && wallpaper !== 'transparent' ? wallpaper : undefined,
              }}
            >
              {error && (
                <div className="error-banner" role="alert">
                  <span>{error}</span>
                  <button type="button" onClick={() => setError(null)}>
                    <X size={14} />
                  </button>
                </div>
              )}

              {loadingMsgs ? (
                <div className="m-auto text-[13px] km-muted">Loading conversation…</div>
              ) : !activeConvSummary ? (
                <div className="m-auto text-center px-6 py-5 rounded-2xl border border-dashed border-[var(--km-outline-variant)] text-[13px] km-muted">
                  Select a chat on the left or click <strong>+</strong> to message a teammate.
                </div>
              ) : messages.length === 0 ? (
                <div className="m-auto px-5 py-3 rounded-2xl bg-[var(--km-surface-container)] text-[13px] km-muted">
                  No messages yet — say hello to start the thread!
                </div>
              ) : (
                messages.map((m, idx) => {
                  const isMine = m.sender_id === currentUser.id;
                  const sender = userNameMap.get(m.sender_id);
                  const senderName = isMine ? 'You' : sender?.display_name || 'Teammate';
                  const gifUrl =
                    typeof m.metadata?.gif_url === 'string'
                      ? m.metadata.gif_url
                      : undefined;
                  const msgUrl = extractFirstUrl(m.body);
                  const preview = msgUrl ? linkPreviews[msgUrl] : undefined;
                  const replyTarget = m.reply_to_id
                    ? messages.find((cand) => cand.id === m.reply_to_id)
                    : null;
                  const isPinned = pins.some((p) => p.message_id === m.id);

                  const currentDay = new Date(m.created_at).toDateString();
                  const prevDay =
                    idx > 0
                      ? new Date(messages[idx - 1].created_at).toDateString()
                      : null;
                  const showDayDivider = idx === 0 || currentDay !== prevDay;

                  const reactionGroups = new Map<
                    string,
                    { emoji: string; count: number; mine: boolean }
                  >();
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
                    <React.Fragment key={m.id}>
                      {showDayDivider && (
                        <div className="flex justify-center my-1">
                          <span className="text-[11px] font-medium px-3 py-0.5 rounded-full bg-[var(--km-surface-container)] border border-[var(--km-outline-variant)] km-muted">
                            {formatDayDivider(m.created_at)}
                          </span>
                        </div>
                      )}

                      <div
                        className={`flex flex-col gap-1 group ${
                          isMine ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-[11.5px] km-muted">
                          <span className="font-semibold">{senderName}</span>
                          <span>
                            {new Date(m.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            })}
                            {m.edited_at ? ' (edited)' : ''}
                            {isPinned ? ' • Pinned' : ''}
                          </span>
                        </div>

                        <div
                          className={`flex items-end gap-2 max-w-[78%] ${
                            isMine ? 'flex-row-reverse' : 'flex-row'
                          }`}
                        >
                          <div
                            className={isMine ? 'km-msg-bubble-out' : 'km-msg-bubble-in'}
                          >
                            {replyTarget && (
                              <div className="text-[11px] px-2 py-1 mb-1.5 rounded bg-black/10 border-l-2 border-[var(--odin-yellow)]">
                                Replying to:{' '}
                                <em>{replyTarget.body.slice(0, 60) || 'Attachment'}</em>
                              </div>
                            )}

                            {editingMsgId === m.id ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={editDraft}
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  className="km-input rounded-lg px-2 py-1 text-[13px]"
                                />
                                <button
                                  type="button"
                                  className="km-pill-primary text-[11px]"
                                  style={{ padding: '4px 10px' }}
                                  onClick={() => void handleSaveEdit(m.id)}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  className="km-pill-secondary text-[11px]"
                                  style={{ padding: '4px 8px' }}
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
                                    alt="GIF"
                                    className="max-w-[220px] rounded-xl block mb-1.5"
                                  />
                                )}
                                {m.body && !(gifUrl && m.body === 'GIF') && (
                                  <span>{m.body}</span>
                                )}

                                {m.metadata &&
                                  typeof m.metadata === 'object' &&
                                  m.metadata.event === 'call_started' &&
                                  typeof m.metadata.meeting_id === 'string' && (
                                    <div className="mt-2">
                                      <button
                                        type="button"
                                        className="km-pill-primary text-[12px]"
                                        style={{ padding: '5px 12px' }}
                                        onClick={() =>
                                          onJoinCallMeeting(
                                            m.metadata.meeting_id as string,
                                            m.metadata.call_type === 'audio'
                                              ? 'audio'
                                              : 'video'
                                          )
                                        }
                                      >
                                        {m.metadata.call_type === 'audio' ? (
                                          <Phone size={12} />
                                        ) : (
                                          <Video size={12} />
                                        )}
                                        <span>
                                          Join{' '}
                                          {m.metadata.call_type === 'audio'
                                            ? 'Audio'
                                            : 'Video'}{' '}
                                          Call
                                        </span>
                                      </button>
                                    </div>
                                  )}

                                {m.attachments && m.attachments.length > 0 && (
                                  <div className="grid gap-1.5 mt-1">
                                    {m.attachments.map((att) => (
                                      <button
                                        key={att.id}
                                        type="button"
                                        className="km-attachment-card"
                                        onClick={() =>
                                          void handleDownloadAttachment(
                                            att.id,
                                            att.file_name
                                          )
                                        }
                                      >
                                        <span className="flex items-center gap-2 min-w-0">
                                          <FileText
                                            size={15}
                                            style={{ color: 'var(--odin-yellow)' }}
                                          />
                                          <span
                                            className="text-[12.5px] font-medium truncate"
                                            style={{ color: 'var(--km-on-surface)' }}
                                          >
                                            {att.file_name}
                                          </span>
                                        </span>
                                        <span
                                          className="text-[12px] font-semibold shrink-0"
                                          style={{ color: 'var(--km-on-surface-variant)' }}
                                        >
                                          Open
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {preview && (
                                  <a
                                    href={preview.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block mt-2 px-3 py-2 rounded-xl border border-[var(--km-outline-variant)] bg-[var(--km-surface-container-lowest)] no-underline text-inherit"
                                  >
                                    {preview.title && (
                                      <div className="text-[12.5px] font-semibold">
                                        {preview.title}
                                      </div>
                                    )}
                                    {preview.description && (
                                      <div className="text-[11.5px] km-muted mt-0.5">
                                        {preview.description.slice(0, 120)}
                                      </div>
                                    )}
                                  </a>
                                )}
                              </>
                            )}
                          </div>

                          {/* Message Hover Actions */}
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <button
                              type="button"
                              title="Add Reaction"
                              onClick={() =>
                                setReactPickerMsgId((id) => (id === m.id ? null : m.id))
                              }
                              className="km-icon-btn-sm"
                              style={{ width: 24, height: 24 }}
                            >
                              <Smile size={12} />
                            </button>
                            <button
                              type="button"
                              title="Reply"
                              onClick={() => setReplyTo(m)}
                              className="km-icon-btn-sm"
                              style={{ width: 24, height: 24 }}
                            >
                              <Reply size={12} />
                            </button>
                            <button
                              type="button"
                              title={isPinned ? 'Unpin' : 'Pin'}
                              onClick={() => void handlePinToggle(m.id)}
                              className="km-icon-btn-sm"
                              style={{ width: 24, height: 24 }}
                            >
                              <Pin size={12} />
                            </button>
                            {isMine && (
                              <>
                                <button
                                  type="button"
                                  title="Edit"
                                  onClick={() => {
                                    setEditingMsgId(m.id);
                                    setEditDraft(m.body);
                                  }}
                                  className="km-icon-btn-sm"
                                  style={{ width: 24, height: 24 }}
                                >
                                  <Edit3 size={12} />
                                </button>
                                <button
                                  type="button"
                                  title="Delete"
                                  onClick={() => void handleDeleteMessage(m.id)}
                                  className="km-icon-btn-sm"
                                  style={{ width: 24, height: 24, color: '#BA1A1A' }}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {reactPickerMsgId === m.id && (
                          <div className="km-popover flex gap-1.5 px-2.5 py-1 rounded-full shadow-md">
                            {QUICK_EMOJIS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                className="text-[15px] hover:scale-125 transition-transform"
                                onClick={() => {
                                  const existing = reactionGroups.get(em);
                                  void handleToggleReaction(
                                    m.id,
                                    em,
                                    Boolean(existing?.mine)
                                  );
                                  setReactPickerMsgId(null);
                                }}
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        )}

                        {reactionGroups.size > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {Array.from(reactionGroups.values()).map((rg) => (
                              <button
                                key={rg.emoji}
                                type="button"
                                onClick={() =>
                                  void handleToggleReaction(m.id, rg.emoji, rg.mine)
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] border"
                                style={{
                                  borderColor: rg.mine
                                    ? 'var(--odin-yellow)'
                                    : 'var(--km-outline-variant)',
                                  backgroundColor: rg.mine
                                    ? 'rgba(209, 176, 90, 0.2)'
                                    : 'var(--km-surface-container-lowest)',
                                }}
                              >
                                <span>{rg.emoji}</span>
                                <span>{rg.count}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Active Reply / Attachment / GIF / Schedule Banner */}
            {(replyTo || pendingAttachments.length > 0 || selectedGif || showSchedule) && (
              <div className="px-4 py-2 border-t border-[var(--km-outline-variant)] bg-[var(--km-surface-container-low)] flex flex-wrap items-center gap-2 text-[12px]">
                {replyTo && (
                  <span className="inline-flex items-center gap-1 bg-[var(--km-surface-container-lowest)] px-2.5 py-0.5 rounded-full border border-[var(--km-outline-variant)]">
                    <Reply size={12} /> {replyTo.body.slice(0, 40)}
                    <button type="button" onClick={() => setReplyTo(null)}>
                      <X size={11} />
                    </button>
                  </span>
                )}
                {pendingAttachments.map((att) => (
                  <span
                    key={att.id}
                    className="inline-flex items-center gap-1 bg-[var(--km-surface-container-lowest)] px-2.5 py-0.5 rounded-full border border-[var(--km-outline-variant)]"
                  >
                    <Check size={12} /> {att.name}
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((p) => p.filter((x) => x.id !== att.id))
                      }
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                {selectedGif && (
                  <span className="inline-flex items-center gap-1 bg-[var(--km-surface-container-lowest)] px-2.5 py-0.5 rounded-full border border-[var(--km-outline-variant)]">
                    <ImageIcon size={12} /> GIF selected
                    <button type="button" onClick={() => setSelectedGif(null)}>
                      <X size={11} />
                    </button>
                  </span>
                )}
                {showSchedule && (
                  <div className="flex items-center gap-1.5">
                    <Clock size={13} />
                    <input
                      type="datetime-local"
                      value={scheduleAt}
                      onChange={(e) => setScheduleAt(e.target.value)}
                      className="km-input text-[12px] px-2 py-0.5 rounded-md"
                    />
                    <button type="button" onClick={() => setShowSchedule(false)}>
                      <X size={12} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Emoji / GIF Popovers */}
            {showEmojiPicker && (
              <div className="px-4 py-2 border-t border-[var(--km-outline-variant)] bg-[var(--km-surface-container-lowest)] flex flex-wrap gap-2">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    className="text-[19px] hover:scale-125 transition-transform"
                    onClick={() => {
                      setDraft((d) => `${d}${em}`);
                      setShowEmojiPicker(false);
                    }}
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {showGifPicker && (
              <div className="px-4 py-2.5 border-t border-[var(--km-outline-variant)] bg-[var(--km-surface-container-lowest)] flex flex-wrap gap-2.5">
                {STUDIO_GIFS.map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    onClick={() => {
                      setSelectedGif(g.url);
                      setShowGifPicker(false);
                    }}
                    className="rounded-xl overflow-hidden border border-[var(--km-outline-variant)] w-22"
                  >
                    <img src={g.url} alt={g.label} className="w-full h-14 object-cover block" />
                    <div className="text-[10.5px] py-0.5 text-center">{g.label}</div>
                  </button>
                ))}
              </div>
            )}

            {/* Bottom Composer Bar */}
            <form
              onSubmit={(e) => void handleSend(e)}
              className="flex items-center gap-2 px-4 py-3 border-t border-[var(--km-outline-variant)] bg-[var(--km-surface-container-lowest)]"
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => void handleFileSelect(e)}
              />

              <button
                type="button"
                className="km-round-action-btn"
                style={{ width: 34, height: 34 }}
                title="Attach file"
                disabled={uploading || !activeId}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip size={15} />
              </button>

              <button
                type="button"
                className="km-round-action-btn"
                style={{ width: 34, height: 34 }}
                title="Emoji picker"
                disabled={!activeId}
                onClick={() => {
                  setShowEmojiPicker((v) => !v);
                  setShowGifPicker(false);
                }}
              >
                <Smile size={15} />
              </button>

              <button
                type="button"
                className="km-round-action-btn font-mono text-[10px] font-bold"
                style={{ width: 34, height: 34 }}
                title="Add GIF"
                disabled={!activeId}
                onClick={() => {
                  setShowGifPicker((v) => !v);
                  setShowEmojiPicker(false);
                }}
              >
                GIF
              </button>

              <button
                type="button"
                className="km-round-action-btn"
                style={{ width: 34, height: 34 }}
                title="Schedule message"
                disabled={!activeId}
                onClick={() => setShowSchedule((v) => !v)}
              >
                <Clock size={14} />
              </button>

              <input
                type="text"
                disabled={!activeId}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                placeholder={
                  activeId
                    ? `Write a message to ${headerTitle}...`
                    : 'Select a chat to start messaging...'
                }
                className="km-input flex-1 rounded-full px-4 py-2 text-[13.5px]"
              />

              <button
                type="submit"
                disabled={!activeId || sending || uploading}
                className="km-pill-primary"
                style={{ padding: '8px 18px', fontWeight: 600 }}
              >
                <span>{showSchedule && scheduleAt ? 'Schedule' : 'Send'}</span>
                <Send size={14} />
              </button>
            </form>
          </main>
        </div>
      </div>
    </div>
  );
};

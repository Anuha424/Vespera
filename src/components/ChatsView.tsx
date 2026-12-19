import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Plus,
  Hash,
  Lock,
  UserPlus,
  ArrowLeft,
  Search,
  Pin,
  Star,
  FolderPlus,
  Folder,
  Reply,
  X,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  Trash2,
  Users,
  Check,
  Menu,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatRoom,
  FriendSummary,
  PresenceStatus,
  PublicUser,
} from '../types/vespera';
import { Avatar, getStatusTextClass } from './Avatar';
import { useI18n } from '../lib/i18n';

interface ChatsViewProps {
  currentUser: PublicUser;
  friends: FriendSummary[];
  chats: ChatRoom[];
  activeChatId: string;
  messages: ChatMessage[];
  onlineCount: number;
  presenceMap: Record<string, { status: PresenceStatus; lastSeen: number }>;
  openGroupCreatorSignal?: number;
  onOpenMenu?: () => void;
  onSelectChat: (chatId: string) => void;
  onSendMessage: (
    chatId: string,
    text: string,
    replyTo?: ChatMessage | null
  ) => Promise<void>;
  onReactMessage: (chatId: string, messageId: string, emoji: string) => Promise<void>;
  onCreateChat: (payload: {
    kind?: 'dm' | 'group' | 'channel';
    peerHandle?: string;
    peerUid?: string;
    title?: string;
    memberUids?: string[];
    memberHandles?: string[];
  }) => Promise<string | null>;
  onAddGroupMember: (
    chatId: string,
    payload: { uid?: string; handle?: string }
  ) => Promise<void>;
  onTogglePin: (chatId: string) => Promise<void>;
  onToggleFavorite: (chatId: string) => Promise<void>;
  onCreateFolder: (name: string) => Promise<void>;
  onToggleChatInFolder: (folderId: string, chatId: string) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
}

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '👀', '✅'];

export function ChatsView({
  currentUser,
  friends,
  chats,
  activeChatId,
  messages,
  onlineCount,
  presenceMap,
  openGroupCreatorSignal,
  onOpenMenu,
  onSelectChat,
  onSendMessage,
  onReactMessage,
  onCreateChat,
  onAddGroupMember,
  onTogglePin,
  onToggleFavorite,
  onCreateFolder,
  onToggleChatInFolder,
  onDeleteFolder,
}: ChatsViewProps) {
  const { language, t, formatStatus } = useI18n();
  const [activeFolder, setActiveFolder] = useState<string>('all');
  const [chatSearch, setChatSearch] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [newMode, setNewMode] = useState<'dm' | 'group' | 'channel'>('dm');
  const [newInput, setNewInput] = useState('');
  const [groupHandlesInput, setGroupHandlesInput] = useState('');
  const [selectedFriendUids, setSelectedFriendUids] = useState<string[]>([]);
  const [newError, setNewError] = useState('');

  const [showMembersDrawer, setShowMembersDrawer] = useState(false);
  const [inviteHandleInput, setInviteHandleInput] = useState('');
  const [inviteError, setInviteError] = useState('');

  const [showFolderForm, setShowFolderForm] = useState(false);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [menuChatId, setMenuChatId] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [activeMessageMenu, setActiveMessageMenu] = useState<string | null>(null);

  const [showMsgSearch, setShowMsgSearch] = useState(false);
  const [msgSearchQuery, setMsgSearchQuery] = useState('');
  const [matchCursor, setMatchCursor] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const inputRef = useRef<HTMLInputElement | null>(null);

  const locale = language === 'en' ? 'en-US' : 'ru-RU';

  function formatClock(ts: number): string {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  }

  function formatDayLabel(ts: number): string {
    const d = new Date(ts);
    const now = new Date();
    const sameDay =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    if (sameDay) return t('today');
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (
      d.getDate() === yesterday.getDate() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getFullYear() === yesterday.getFullYear()
    ) {
      return t('yesterday');
    }
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
    }).format(d);
  }

  function resolveUserStatus(uid: string, fallback?: PresenceStatus): PresenceStatus {
    return presenceMap[uid]?.status || fallback || 'offline';
  }

  const pinnedSet = useMemo(
    () => new Set(currentUser.pinnedChatIds || []),
    [currentUser.pinnedChatIds]
  );
  const favSet = useMemo(
    () => new Set(currentUser.favoriteChatIds || []),
    [currentUser.favoriteChatIds]
  );

  const folderTabs = useMemo(() => {
    const custom = (currentUser.folders || []).map((f) => ({
      id: f.id,
      label: f.name,
      isCustom: true,
      count: chats.filter((c) => f.chatIds.includes(c.id)).length,
    }));
    return [
      { id: 'all', label: t('folderAll'), isCustom: false, count: chats.length },
      {
        id: 'private',
        label: t('folderPrivate'),
        isCustom: false,
        count: chats.filter((c) => c.kind === 'dm').length,
      },
      {
        id: 'groups',
        label: t('folderGroups'),
        isCustom: false,
        count: chats.filter((c) => c.kind === 'group').length,
      },
      {
        id: 'public',
        label: t('folderChannels'),
        isCustom: false,
        count: chats.filter((c) => c.kind === 'channel' || c.visibility === 'public').length,
      },
      {
        id: 'favorites',
        label: t('folderFavorites'),
        isCustom: false,
        count: chats.filter((c) => favSet.has(c.id)).length,
      },
      ...custom,
    ];
  }, [chats, currentUser.folders, favSet, t]);

  const filteredChats = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    const customFolder = (currentUser.folders || []).find((f) => f.id === activeFolder);

    return chats
      .filter((room) => {
        if (activeFolder === 'private' && room.kind !== 'dm') return false;
        if (activeFolder === 'groups' && room.kind !== 'group') return false;
        if (activeFolder === 'public' && room.kind !== 'channel' && room.visibility !== 'public')
          return false;
        if (activeFolder === 'favorites' && !favSet.has(room.id)) return false;
        if (customFolder && !customFolder.chatIds.includes(room.id)) return false;
        if (q) {
          const hitTitle = room.title.toLowerCase().includes(q);
          const hitPreview = (room.lastMessageText || '').toLowerCase().includes(q);
          if (!hitTitle && !hitPreview) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPinned = pinnedSet.has(a.id) ? 1 : 0;
        const bPinned = pinnedSet.has(b.id) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        const aTime = a.lastMessageAt || a.createdAt;
        const bTime = b.lastMessageAt || b.createdAt;
        return bTime - aTime;
      });
  }, [chats, activeFolder, chatSearch, currentUser.folders, favSet, pinnedSet]);

  const activeRoom = chats.find((c) => c.id === activeChatId) || filteredChats[0] || chats[0];

  const getDirectPeer = (room: ChatRoom) => {
    if (room.kind !== 'dm' || !room.memberProfiles || room.memberProfiles.length === 0) {
      return null;
    }
    return room.memberProfiles.find((m) => m.uid !== currentUser.uid) || room.memberProfiles[0];
  };
  const activePeer = activeRoom ? getDirectPeer(activeRoom) : null;
  const activePeerStatus = activePeer
    ? resolveUserStatus(activePeer.uid, activePeer.status)
    : undefined;

  const matchedMsgIds = useMemo(() => {
    const q = msgSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return messages
      .filter(
        (m) =>
          m.text.toLowerCase().includes(q) ||
          m.senderName.toLowerCase().includes(q)
      )
      .map((m) => m.id);
  }, [messages, msgSearchQuery]);

  useEffect(() => {
    setReplyingTo(null);
    setShowMsgSearch(false);
    setMsgSearchQuery('');
    setActiveMessageMenu(null);
    setShowMembersDrawer(false);
    setInviteHandleInput('');
    setInviteError('');
  }, [activeChatId]);

  useEffect(() => {
    if (openGroupCreatorSignal && openGroupCreatorSignal > 0) {
      setShowNewForm(true);
      setShowFolderForm(false);
      setNewMode('group');
      setMobileShowThread(false);
    }
  }, [openGroupCreatorSignal]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length, activeChatId]);

  function scrollToMessage(id: string) {
    const node = messageRefs.current[id];
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(id);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === id ? null : prev));
    }, 1600);
  }

  useEffect(() => {
    if (matchedMsgIds.length > 0) {
      const targetIdx = Math.min(matchCursor, matchedMsgIds.length - 1);
      scrollToMessage(matchedMsgIds[targetIdx]);
    }
  }, [matchCursor, matchedMsgIds]);

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 180);
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom) return;
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onSendMessage(activeRoom.id, text, replyingTo);
      setDraft('');
      setReplyingTo(null);
    } finally {
      setSending(false);
    }
  }

  function toggleFriendSelection(uid: string) {
    setSelectedFriendUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setNewError('');
    const val = newInput.trim();
    if (!val) {
      setNewError(
        newMode === 'dm'
          ? t('errDmHandle')
          : newMode === 'group'
          ? t('errGroupName')
          : t('errChannelName')
      );
      return;
    }
    try {
      let createdId: string | null = null;
      if (newMode === 'group') {
        const extraHandles = groupHandlesInput
          .split(',')
          .map((s) => s.trim().replace(/^@/, ''))
          .filter(Boolean);
        createdId = await onCreateChat({
          kind: 'group',
          title: val,
          memberUids: selectedFriendUids,
          memberHandles: extraHandles,
        });
      } else if (newMode === 'dm') {
        createdId = await onCreateChat({ kind: 'dm', peerHandle: val });
      } else {
        createdId = await onCreateChat({ kind: 'channel', title: val });
      }

      if (createdId) {
        onSelectChat(createdId);
        setNewInput('');
        setGroupHandlesInput('');
        setSelectedFriendUids([]);
        setShowNewForm(false);
        setMobileShowThread(true);
        if (newMode === 'group') setActiveFolder('groups');
      }
    } catch (err) {
      setNewError(err instanceof Error ? err.message : t('authFailErr'));
    }
  }

  async function handleInviteByHandle(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom) return;
    const clean = inviteHandleInput.trim().replace(/^@/, '');
    if (!clean) return;
    setInviteError('');
    try {
      await onAddGroupMember(activeRoom.id, { handle: clean });
      setInviteHandleInput('');
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : t('authFailErr'));
    }
  }

  async function handleCreateFolderSubmit(e: React.FormEvent) {
    e.preventDefault();
    const name = folderNameInput.trim();
    if (!name) return;
    await onCreateFolder(name);
    setFolderNameInput('');
    setShowFolderForm(false);
  }

  const activeCustomFolder = (currentUser.folders || []).find((f) => f.id === activeFolder);

  return (
    <div className="h-full w-full flex overflow-hidden glass-shell border-t lg:border-t-0 lg:border-l border-slate-900/10 dark:border-white/10">
      {/* Classic Telegram Left Conversation Column */}
      <div
        className={`w-full lg:w-[340px] xl:w-[360px] shrink-0 border-r border-slate-900/10 dark:border-white/10 flex flex-col min-h-0 bg-white/35 dark:bg-black/18 ${
          mobileShowThread ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Top Search & Actions Bar */}
        <div className="px-3 pt-3 pb-2 space-y-2.5 border-b border-slate-900/8 dark:border-white/8">
          <div className="flex items-center gap-2">
            {onOpenMenu && (
              <button
                type="button"
                onClick={onOpenMenu}
                aria-label={t('menu')}
                className="lg:hidden min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}

            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder={t('searchChatsPlaceholder')}
                className="w-full pl-9 pr-3 py-2 rounded-full text-xs sm:text-[13px] placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setShowFolderForm((v) => !v);
                setShowNewForm(false);
              }}
              title={t('createFolderTitle')}
              aria-label={t('createFolderTitle')}
              className="min-h-[38px] min-w-[38px] rounded-full bg-slate-900/5 dark:bg-white/6 hover:bg-slate-900/10 dark:hover:bg-white/12 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <FolderPlus className="w-4 h-4 text-teal-600 dark:text-teal-300" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowNewForm((v) => !v);
                setShowFolderForm(false);
                setNewError('');
              }}
              title={t('newChat')}
              aria-label={t('newChat')}
              className="min-h-[38px] min-w-[38px] rounded-full bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Horizontal Telegram Folder Tabs (clean underline active indicator) */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar -mx-1 px-1">
            {folderTabs.map((tab) => {
              const isActive = activeFolder === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFolder(tab.id)}
                  className={`relative px-2.5 py-2 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-sky-700 dark:text-cyan-300 font-semibold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.isCustom && <Folder className="w-3 h-3 text-teal-600 dark:text-teal-300" />}
                  <span>{tab.label}</span>
                  <span className="text-[11px] opacity-65 font-mono-tabular">
                    {tab.count}
                  </span>
                  {isActive && (
                    <span className="absolute left-2 right-2 bottom-0 h-[2.5px] rounded-full bg-sky-600 dark:bg-cyan-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Inline New Folder Form */}
        {showFolderForm && (
          <form
            onSubmit={handleCreateFolderSubmit}
            className="p-3 border-b border-slate-900/10 dark:border-white/10 bg-white/50 dark:bg-black/30 flex items-center gap-2"
          >
            <input
              type="text"
              value={folderNameInput}
              onChange={(e) => setFolderNameInput(e.target.value)}
              placeholder={t('folderPlaceholder')}
              maxLength={24}
              className="flex-1 px-3 py-2 rounded-xl text-xs placeholder:text-slate-400 glass-input"
              autoFocus
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-teal-600 dark:bg-teal-400 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              {t('create')}
            </button>
          </form>
        )}

        {/* Inline New Chat / Group / Channel Form */}
        {showNewForm && (
          <form
            onSubmit={handleCreate}
            className="p-3 border-b border-slate-900/10 dark:border-white/10 space-y-2.5 bg-white/55 dark:bg-black/35"
          >
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/6 dark:bg-black/40">
              {(['dm', 'group', 'channel'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setNewMode(m);
                    setNewError('');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    newMode === m
                      ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {m === 'dm' ? t('tabDm') : m === 'group' ? t('tabGroup') : t('tabChannel')}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newInput}
                onChange={(e) => setNewInput(e.target.value)}
                placeholder={
                  newMode === 'dm'
                    ? t('dmPlaceholder')
                    : newMode === 'group'
                    ? t('groupPlaceholder')
                    : t('channelPlaceholder')
                }
                className="flex-1 px-3 py-2 rounded-xl text-xs placeholder:text-slate-400 glass-input"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
              >
                {t('create')}
              </button>
            </div>

            {newMode === 'group' && (
              <div className="space-y-2 pt-1">
                {friends.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('membersFromFriends')} ({selectedFriendUids.length}):
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {friends.map((f) => {
                        const checked = selectedFriendUids.includes(f.uid);
                        return (
                          <button
                            key={f.uid}
                            type="button"
                            onClick={() => toggleFriendSelection(f.uid)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] flex items-center gap-1 transition-colors cursor-pointer ${
                              checked
                                ? 'bg-sky-500/15 dark:bg-cyan-400/20 border-sky-600/45 dark:border-cyan-400/50 text-sky-800 dark:text-cyan-200'
                                : 'bg-slate-900/5 dark:bg-white/5 border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                            <span>{f.displayName}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={groupHandlesInput}
                  onChange={(e) => setGroupHandlesInput(e.target.value)}
                  placeholder={t('extraHandlesPlaceholder')}
                  className="w-full px-3 py-2 rounded-xl text-xs placeholder:text-slate-400 glass-input"
                />
              </div>
            )}

            {newError && <p className="text-xs text-red-600 dark:text-red-300">{newError}</p>}
          </form>
        )}

        {/* Active custom folder bar */}
        {activeCustomFolder && (
          <div className="px-4 py-2 bg-slate-900/4 dark:bg-white/4 border-b border-slate-900/8 dark:border-white/8 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span className="truncate">
              {t('folderBarPrefix')}: «{activeCustomFolder.name}»
            </span>
            <button
              type="button"
              onClick={() => {
                void onDeleteFolder(activeCustomFolder.id);
                setActiveFolder('all');
              }}
              className="text-red-600 dark:text-red-300 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('delete')}</span>
            </button>
          </div>
        )}

        {/* Dense Telegram Conversation List (64px rows) */}
        <div className="flex-1 overflow-y-auto px-1.5 py-1.5 space-y-0.5">
          {filteredChats.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900 dark:text-white">{t('folderEmptyTitle')}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('folderEmptyDesc')}
              </p>
            </div>
          ) : (
            filteredChats.map((room) => {
              const active = room.id === activeRoom?.id;
              const isPinned = pinnedSet.has(room.id);
              const isFav = favSet.has(room.id);
              const menuOpen = menuChatId === room.id;
              const peer = getDirectPeer(room);
              const peerStatus = peer
                ? resolveUserStatus(peer.uid, peer.status)
                : undefined;

              return (
                <div key={room.id} className="relative">
                  <div
                    className={`w-full min-h-[64px] px-2.5 py-2 rounded-2xl flex items-center gap-2.5 transition-colors ${
                      active
                        ? 'bg-sky-600/14 dark:bg-cyan-400/16'
                        : 'hover:bg-slate-900/5 dark:hover:bg-white/6'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChat(room.id);
                        setMobileShowThread(true);
                        setMenuChatId(null);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                    >
                      {peer ? (
                        <Avatar
                          src={peer.avatarUrl}
                          name={peer.displayName}
                          color={peer.avatarColor}
                          status={peerStatus}
                          size="md"
                        />
                      ) : (
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                            active
                              ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950'
                              : 'bg-slate-900/8 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {room.kind === 'group' ? (
                            <Users className="w-5 h-5" />
                          ) : room.visibility === 'private' ? (
                            <Lock className="w-4 h-4" />
                          ) : (
                            <Hash className="w-5 h-5" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {room.title}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular shrink-0">
                            {formatClock(room.lastMessageAt || room.createdAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {room.lastMessageText
                              ? `${room.lastMessageAuthor}: ${room.lastMessageText}`
                              : room.kind === 'group'
                              ? `${t('groupSubtitle')} · ${room.memberIds.length} ${t('membersShort')}`
                              : room.visibility === 'private'
                              ? t('dmSubtitle')
                              : t('noMessagesShort')}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            {isPinned && <Pin className="w-3 h-3 text-sky-600 dark:text-cyan-300" />}
                            {isFav && <Star className="w-3 h-3 text-amber-500 fill-amber-500" />}
                          </div>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMenuChatId(menuOpen ? null : room.id)}
                      aria-label={t('chatActions')}
                      className="min-h-[34px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/6 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quick Folder/Pin Popover */}
                  {menuOpen && (
                    <div className="mx-2 my-1 p-2.5 rounded-2xl glass-panel-elevated space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void onTogglePin(room.id);
                            setMenuChatId(null);
                          }}
                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900/6 dark:bg-white/8 hover:bg-slate-900/12 dark:hover:bg-white/14 text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Pin className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-300" />
                          <span>{isPinned ? t('unpin') : t('pin')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onToggleFavorite(room.id);
                            setMenuChatId(null);
                          }}
                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900/6 dark:bg-white/8 hover:bg-slate-900/12 dark:hover:bg-white/14 text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5 text-amber-500" />
                          <span>{isFav ? t('unfavorite') : t('favorite')}</span>
                        </button>
                      </div>

                      {(currentUser.folders || []).length > 0 && (
                        <div className="pt-1 border-t border-slate-900/10 dark:border-white/10 space-y-1">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
                            {t('foldersLabel')}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {currentUser.folders.map((fld) => {
                              const inside = fld.chatIds.includes(room.id);
                              return (
                                <button
                                  key={fld.id}
                                  type="button"
                                  onClick={() => void onToggleChatInFolder(fld.id, room.id)}
                                  className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                                    inside
                                      ? 'bg-sky-500/15 dark:bg-cyan-400/20 border-sky-600/45 dark:border-cyan-400/50 text-sky-800 dark:text-cyan-200'
                                      : 'bg-slate-900/4 dark:bg-white/5 border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {inside ? `✓ ${fld.name}` : `+ ${fld.name}`}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Classic Telegram Right Conversation Thread Pane */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-0 relative ${
          mobileShowThread ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {activeRoom ? (
          <>
            {/* Thread Header */}
            <div className="px-4 sm:px-5 py-2.5 border-b border-slate-900/10 dark:border-white/10 bg-white/40 dark:bg-black/18 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  aria-label={t('backToChats')}
                  className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                {activePeer ? (
                  <Avatar
                    src={activePeer.avatarUrl}
                    name={activePeer.displayName}
                    color={activePeer.avatarColor}
                    status={activePeerStatus}
                    size="sm"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-sky-600/15 dark:bg-cyan-400/20 text-sky-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
                    {activeRoom.kind === 'group' ? (
                      <Users className="w-4 h-4" />
                    ) : activeRoom.visibility === 'private' ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <Hash className="w-4 h-4" />
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate leading-tight">
                    {activeRoom.title}
                  </h3>
                  <p className="text-xs truncate mt-0.5">
                    {activePeer && activePeerStatus ? (
                      <span className={`font-medium ${getStatusTextClass(activePeerStatus)}`}>
                        {formatStatus(activePeerStatus)}
                      </span>
                    ) : activeRoom.kind === 'group' ? (
                      <span className="text-slate-500 dark:text-slate-400">
                        {t('groupSubtitle')} · {activeRoom.memberIds.length} {t('membersShort')}
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">
                        {t('publicChannelLabel')} · {t('onlineCount')}: {Math.max(1, onlineCount)}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {activeRoom.kind === 'group' && (
                  <button
                    type="button"
                    onClick={() => setShowMembersDrawer((v) => !v)}
                    title={t('membersTitle')}
                    className={`min-h-[38px] px-2.5 flex items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                      showMembersDrawer
                        ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                        : 'text-slate-500 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/10'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span className="hidden sm:inline font-mono-tabular">
                      {activeRoom.memberIds.length}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onTogglePin(activeRoom.id)}
                  title={pinnedSet.has(activeRoom.id) ? t('unpin') : t('pin')}
                  className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                    pinnedSet.has(activeRoom.id)
                      ? 'bg-sky-500/15 dark:bg-cyan-400/20 text-sky-700 dark:text-cyan-300'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-900/6 dark:hover:bg-white/10'
                  }`}
                >
                  <Pin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void onToggleFavorite(activeRoom.id)}
                  title={favSet.has(activeRoom.id) ? t('unfavorite') : t('favorite')}
                  className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                    favSet.has(activeRoom.id)
                      ? 'bg-amber-400/20 text-amber-600 dark:text-amber-300'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-900/6 dark:hover:bg-white/10'
                  }`}
                >
                  <Star className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMsgSearch((v) => !v);
                    setMsgSearchQuery('');
                    setMatchCursor(0);
                  }}
                  title={t('searchInChat')}
                  className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                    showMsgSearch
                      ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950'
                      : 'text-slate-500 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/10'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Group Members & Invite Drawer */}
            {showMembersDrawer && activeRoom.kind === 'group' && (
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-black/30 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {t('membersTitle')} ({activeRoom.memberIds.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMembersDrawer(false)}
                    className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(activeRoom.memberProfiles || []).map((m) => {
                    const st = resolveUserStatus(m.uid, m.status);
                    return (
                      <div
                        key={m.uid}
                        className="px-2.5 py-1 rounded-xl bg-white/70 dark:bg-white/6 border border-slate-900/10 dark:border-white/10 text-xs text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
                      >
                        <Avatar
                          src={m.avatarUrl}
                          name={m.displayName}
                          color={m.avatarColor}
                          status={st}
                          size="xs"
                        />
                        <span>{m.displayName}</span>
                        <span className={`text-[11px] font-medium ${getStatusTextClass(st)}`}>
                          {formatStatus(st)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {friends.filter((f) => !activeRoom.memberIds.includes(f.uid)).length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('addFriendToGroup')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {friends
                        .filter((f) => !activeRoom.memberIds.includes(f.uid))
                        .map((f) => (
                          <button
                            key={f.uid}
                            type="button"
                            onClick={() =>
                              void onAddGroupMember(activeRoom.id, { uid: f.uid })
                            }
                            className="px-2.5 py-1 rounded-lg bg-teal-500/15 dark:bg-teal-400/15 hover:bg-teal-500/25 border border-teal-600/30 dark:border-teal-400/35 text-teal-800 dark:text-teal-200 text-[11px] cursor-pointer"
                          >
                            + {f.displayName}
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleInviteByHandle} className="flex gap-2">
                  <input
                    type="text"
                    value={inviteHandleInput}
                    onChange={(e) => setInviteHandleInput(e.target.value)}
                    placeholder={t('inviteByHandle')}
                    className="flex-1 px-3 py-1.5 rounded-xl text-xs placeholder:text-slate-400 glass-input"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
                  >
                    {t('invite')}
                  </button>
                </form>
                {inviteError && <p className="text-xs text-red-600 dark:text-red-300">{inviteError}</p>}
              </div>
            )}

            {/* In-Chat Search Bar */}
            {showMsgSearch && (
              <div className="px-4 py-2 border-b border-slate-900/10 dark:border-white/10 bg-white/50 dark:bg-black/30 flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={msgSearchQuery}
                  onChange={(e) => {
                    setMsgSearchQuery(e.target.value);
                    setMatchCursor(0);
                  }}
                  placeholder={t('searchInChat')}
                  autoFocus
                  className="flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                />
                {msgSearchQuery && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular whitespace-nowrap">
                    {matchedMsgIds.length > 0
                      ? `${Math.min(matchCursor + 1, matchedMsgIds.length)}/${matchedMsgIds.length}`
                      : '0'}
                  </span>
                )}
                {matchedMsgIds.length > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setMatchCursor((c) => (c - 1 + matchedMsgIds.length) % matchedMsgIds.length)
                      }
                      className="p-1.5 rounded-lg bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchCursor((c) => (c + 1) % matchedMsgIds.length)}
                      className="p-1.5 rounded-lg bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowMsgSearch(false);
                    setMsgSearchQuery('');
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Message Stream */}
            <div
              ref={scrollContainerRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto px-3 sm:px-6 py-4"
            >
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
                  <UserPlus className="w-8 h-8 text-slate-400 dark:text-slate-500" />
                  <p className="text-sm font-medium text-slate-900 dark:text-white">{t('emptyThreadTitle')}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                    {t('emptyThreadDesc')}
                  </p>
                </div>
              ) : (
                <div className="max-w-4xl mx-auto space-y-1.5">
                  {messages.map((msg, idx) => {
                    const prev = idx > 0 ? messages[idx - 1] : null;
                    const showDaySeparator =
                      !prev || formatDayLabel(prev.createdAt) !== formatDayLabel(msg.createdAt);
                    const groupedWithPrev =
                      Boolean(prev) &&
                      !showDaySeparator &&
                      prev!.senderId === msg.senderId &&
                      msg.createdAt - prev!.createdAt < 3 * 60 * 1000;

                    const mine = msg.senderId === currentUser.uid;
                    const isHighlighted = highlightedMsgId === msg.id;
                    const isSearchHit =
                      msgSearchQuery.trim() !== '' && matchedMsgIds.includes(msg.id);
                    const reactionEntries = Object.entries(msg.reactions || {}).filter(
                      ([, users]) => users.length > 0
                    );

                    return (
                      <React.Fragment key={msg.id}>
                        {showDaySeparator && (
                          <div className="flex justify-center py-2.5">
                            <span className="text-[11px] text-slate-600 dark:text-slate-300 font-medium px-3 py-1 rounded-full bg-white/65 dark:bg-black/35 border border-slate-900/8 dark:border-white/10 backdrop-blur-md">
                              {formatDayLabel(msg.createdAt)}
                            </span>
                          </div>
                        )}

                        <div
                          ref={(el) => {
                            messageRefs.current[msg.id] = el;
                          }}
                          className={`group flex flex-col animate-vespera-msg ${mine ? 'items-end' : 'items-start'} ${
                            groupedWithPrev ? 'mt-0.5' : 'mt-2'
                          }`}
                        >
                          <div className="relative max-w-[85%] sm:max-w-[70%]">
                            {/* Quick Action Toolbar */}
                            <div
                              className={`flex items-center gap-1 mb-1 transition-opacity ${
                                activeMessageMenu === msg.id
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto'
                              } ${mine ? 'justify-end' : 'justify-start'}`}
                            >
                              <div className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full glass-panel-elevated pointer-events-auto">
                                {QUICK_EMOJIS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => {
                                      void onReactMessage(activeRoom.id, msg.id, emoji);
                                      setActiveMessageMenu(null);
                                    }}
                                    className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-slate-900/8 dark:hover:bg-white/10 text-xs transition-transform hover:scale-110 cursor-pointer"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                                <span className="w-px h-3.5 bg-slate-900/12 dark:bg-white/12 mx-0.5" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyingTo(msg);
                                    setActiveMessageMenu(null);
                                    inputRef.current?.focus();
                                  }}
                                  title={t('reply')}
                                  className="px-2 py-1 rounded-full hover:bg-slate-900/8 dark:hover:bg-white/10 text-[11px] font-medium text-sky-700 dark:text-cyan-300 flex items-center gap-1 cursor-pointer"
                                >
                                  <Reply className="w-3 h-3" />
                                  <span>{t('reply')}</span>
                                </button>
                              </div>
                            </div>

                            {/* Asymmetric Telegram Message Bubble */}
                            <div
                              onClick={() =>
                                setActiveMessageMenu((cur) => (cur === msg.id ? null : msg.id))
                              }
                              className={`px-3.5 py-2 transition-all cursor-pointer shadow-sm ${
                                mine
                                  ? 'bubble-outgoing rounded-2xl rounded-br-sm'
                                  : 'bubble-incoming rounded-2xl rounded-bl-sm'
                              } ${
                                isHighlighted
                                  ? 'ring-2 ring-sky-600 dark:ring-cyan-400'
                                  : isSearchHit
                                  ? 'ring-1 ring-amber-400'
                                  : ''
                              }`}
                            >
                              {!groupedWithPrev && (
                                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                                  {!mine && (
                                    <Avatar
                                      src={msg.senderAvatarUrl}
                                      name={msg.senderName}
                                      color={msg.senderAvatarColor}
                                      size="xs"
                                    />
                                  )}
                                  <span
                                    className={`font-semibold ${
                                      mine
                                        ? 'text-sky-800 dark:text-cyan-200'
                                        : 'text-slate-900 dark:text-slate-100'
                                    }`}
                                  >
                                    {mine ? t('you') : msg.senderName}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono-tabular">
                                    {formatClock(msg.createdAt)}
                                  </span>
                                </div>
                              )}

                              {/* Quoted Reply Preview */}
                              {msg.replyToId && msg.replyToText && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    scrollToMessage(msg.replyToId!);
                                  }}
                                  className="w-full text-left mb-1.5 px-2.5 py-1 rounded-lg bg-slate-900/6 dark:bg-black/28 border border-slate-900/10 dark:border-white/10 hover:border-sky-600/40 dark:hover:border-cyan-400/40 transition-colors cursor-pointer"
                                >
                                  <div className="text-[11px] font-semibold text-sky-700 dark:text-cyan-300 truncate">
                                    {msg.replyToAuthor}
                                  </div>
                                  <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                                    {msg.replyToText}
                                  </div>
                                </button>
                              )}

                              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                                {msg.text}
                              </p>

                              {groupedWithPrev && (
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-tabular text-right mt-0.5">
                                  {formatClock(msg.createdAt)}
                                </div>
                              )}
                            </div>

                            {/* Reactions Row */}
                            {reactionEntries.length > 0 && (
                              <div
                                className={`flex flex-wrap gap-1.5 mt-1 ${
                                  mine ? 'justify-end' : 'justify-start'
                                }`}
                              >
                                {reactionEntries.map(([emoji, userIds]) => {
                                  const iReacted = userIds.includes(currentUser.uid);
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() =>
                                        void onReactMessage(activeRoom.id, msg.id, emoji)
                                      }
                                      className={`px-2 py-0.5 rounded-full text-xs border flex items-center gap-1 transition-colors cursor-pointer ${
                                        iReacted
                                          ? 'bg-sky-500/15 dark:bg-cyan-400/20 border-sky-600/45 dark:border-cyan-400/50 text-sky-800 dark:text-cyan-200'
                                          : 'bg-white/65 dark:bg-white/8 border-slate-900/10 dark:border-white/12 text-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      <span>{emoji}</span>
                                      <span className="font-mono-tabular text-[11px]">
                                        {userIds.length}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>

            {showScrollBottom && (
              <button
                type="button"
                onClick={() =>
                  scrollContainerRef.current?.scrollTo({
                    top: scrollContainerRef.current.scrollHeight,
                    behavior: 'smooth',
                  })
                }
                aria-label={t('scrollDown')}
                className="absolute right-5 bottom-22 w-10 h-10 rounded-full glass-panel-elevated flex items-center justify-center text-sky-700 dark:text-cyan-300 cursor-pointer"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            )}

            {/* Docked Telegram Composer */}
            <div className="border-t border-slate-900/10 dark:border-white/10 bg-white/45 dark:bg-black/22">
              <div className="max-w-4xl mx-auto">
                {replyingTo && (
                  <div className="px-4 pt-2.5 pb-1 flex items-center justify-between gap-3">
                    <div className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-sky-50/80 dark:bg-white/6 border border-sky-500/25 dark:border-white/10">
                      <div className="text-[11px] font-semibold text-sky-700 dark:text-cyan-300 flex items-center gap-1.5">
                        <Reply className="w-3 h-3" />
                        <span>
                          {t('replyTo')} {replyingTo.senderName}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                        {replyingTo.text}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      aria-label={t('cancelReply')}
                      className="p-2 rounded-full text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <form onSubmit={handleSend} className="p-3 sm:p-3.5 flex items-center gap-2.5">
                  <input
                    ref={inputRef}
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={t('msgPlaceholder')}
                    maxLength={2000}
                    className="flex-1 px-4 py-2.5 rounded-full text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    aria-label={t('send')}
                    className="liquid-btn min-h-[42px] min-w-[42px] sm:px-4 rounded-full bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 disabled:opacity-50 text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_6px_18px_-6px_rgba(2,132,199,0.5)] dark:shadow-[0_6px_22px_-6px_rgba(34,211,238,0.55)]"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">{t('send')}</span>
                  </button>
                </form>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400">
            {t('selectChatPrompt')}
          </div>
        )}
      </div>
    </div>
  );
}

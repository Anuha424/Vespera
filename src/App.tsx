/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  MessageSquare,
  Users,
  User as UserIcon,
  Terminal,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  Languages,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  ActiveTab,
  AppLanguage,
  AppTheme,
  ChatMessage,
  ChatRoom,
  ConnectionStatus,
  FriendRequestRecord,
  FriendSummary,
  GlassStyle,
  PostRecord,
  PresenceMode,
  PresenceStatus,
  PublicUser,
} from './types/vespera';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { FeedView } from './components/FeedView';
import { ChatsView } from './components/ChatsView';
import { FriendsView } from './components/FriendsView';
import { ProfileView } from './components/ProfileView';
import { DesktopKitView } from './components/DesktopKitView';
import { Avatar, getStatusColorClass, getStatusTextClass } from './components/Avatar';
import { PWAInstallButton } from './components/PWAInstallButton';
import { I18nProvider, useI18n } from './lib/i18n';
import {
  clearAllDeviceCache,
  clearSessionKey,
  loadEncryptedDeviceCache,
  saveEncryptedDeviceCache,
} from './lib/cryptoVault';
import {
  connectFirebaseGoogle,
  disconnectFirebase,
  ensurePublicChatFirestore,
  publishPostToFirestore,
  sendChatMessageFirestore,
  subscribeChatMessagesFirestore,
  subscribeFirebaseAuth,
  subscribePublicPostsFirestore,
  syncFoldersToFirestore,
  syncFriendRecordFirestore,
  syncGroupChatFirestore,
  syncProfileToFirestore,
  testFirestoreConnection,
  toggleMessageReactionFirestore,
  togglePostLikeInFirestore,
} from './lib/firebase';

const DARK_BACKDROP_IMAGE = '/src/assets/images/vespera_glass_backdrop_1797527607998.jpg';
const LIGHT_BACKDROP_IMAGE = '/src/assets/images/vespera_light_backdrop_1797703404093.jpg';
const IDLE_TIMEOUT_MS = 2 * 60 * 1000;

function readInitialTheme(): AppTheme {
  try {
    const saved = localStorage.getItem('vespera_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

function readInitialLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem('vespera_lang');
    if (saved === 'ru' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'ru';
}

function readInitialGlass(): GlassStyle {
  try {
    const saved = localStorage.getItem('vespera_glass');
    if (saved === 'liquid' || saved === 'frosted' || saved === 'clear') return saved;
  } catch {
    // ignore storage errors
  }
  return 'liquid';
}

interface ShellProps {
  token: string | null;
  currentUser: PublicUser | null;
  theme: AppTheme;
  glassStyle: GlassStyle;
  activeTab: ActiveTab;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  setActiveTab: (tab: ActiveTab) => void;
  onSelectGlassPreview: (style: GlassStyle) => void;
  onChangeGlassStyle: (style: GlassStyle) => void;
  onChangeTheme: (theme: AppTheme) => void;
  onChangeLanguage: (lang: AppLanguage) => void;
  onChangePresenceMode: (mode: PresenceMode) => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
  posts: PostRecord[];
  postsLoading: boolean;
  chats: ChatRoom[];
  activeChatId: string;
  setActiveChatId: (id: string) => void;
  messagesByChat: Record<string, ChatMessage[]>;
  friends: FriendSummary[];
  incomingRequests: FriendRequestRecord[];
  outgoingRequests: FriendRequestRecord[];
  openGroupCreatorSignal: number;
  setOpenGroupCreatorSignal: React.Dispatch<React.SetStateAction<number>>;
  onlineCount: number;
  presenceMap: Record<string, { status: PresenceStatus; lastSeen: number }>;
  effectiveStatus: PresenceStatus;
  presenceMode: PresenceMode;
  connectionStatus: ConnectionStatus;
  firebaseUser: FirebaseUser | null;
  handleCreatePost: (content: string, topic: string) => Promise<void>;
  handleToggleLike: (postId: string) => Promise<void>;
  handleDeletePost: (postId: string) => Promise<void>;
  handleSendMessage: (chatId: string, text: string, replyTo?: ChatMessage | null) => Promise<void>;
  handleReactMessage: (chatId: string, messageId: string, emoji: string) => Promise<void>;
  handleCreateChat: (payload: {
    kind?: 'dm' | 'group' | 'channel';
    peerHandle?: string;
    peerUid?: string;
    title?: string;
    memberUids?: string[];
    memberHandles?: string[];
  }) => Promise<string | null>;
  handleAddGroupMember: (chatId: string, payload: { uid?: string; handle?: string }) => Promise<void>;
  handleTogglePin: (chatId: string) => Promise<void>;
  handleToggleFavorite: (chatId: string) => Promise<void>;
  handleCreateFolder: (name: string) => Promise<void>;
  handleToggleChatInFolder: (folderId: string, chatId: string) => Promise<void>;
  handleDeleteFolder: (folderId: string) => Promise<void>;
  handleSearchUsers: (q: string) => Promise<FriendSummary[]>;
  handleSendFriendRequest: (payload: { handle?: string; uid?: string }) => Promise<void>;
  handleRespondFriendRequest: (requestId: string, action: 'accept' | 'decline') => Promise<void>;
  handleRemoveFriend: (friendUid: string) => Promise<void>;
  handleStartDirectChat: (friend: FriendSummary) => Promise<void>;
  handleUpdateProfile: (patch: Partial<PublicUser>) => Promise<void>;
  handleConnectFirebase: () => Promise<void>;
  handleDisconnectFirebase: () => Promise<void>;
  handleDeleteAccount: () => Promise<void>;
  handleLogout: () => void;
}

function VesperaShell(props: ShellProps) {
  const { language, t, formatStatus, formatPresenceMode } = useI18n();
  const {
    token,
    currentUser,
    theme,
    glassStyle,
    activeTab,
    drawerOpen,
    setDrawerOpen,
    setActiveTab,
    onSelectGlassPreview,
    onChangeGlassStyle,
    onChangeTheme,
    onChangeLanguage,
    onChangePresenceMode,
    onAuthenticated,
    posts,
    postsLoading,
    chats,
    activeChatId,
    setActiveChatId,
    messagesByChat,
    friends,
    incomingRequests,
    outgoingRequests,
    openGroupCreatorSignal,
    setOpenGroupCreatorSignal,
    onlineCount,
    presenceMap,
    effectiveStatus,
    presenceMode,
    connectionStatus,
    firebaseUser,
  } = props;

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'chats', label: t('navChats'), icon: MessageSquare },
    { id: 'feed', label: t('navFeed'), icon: LayoutGrid },
    { id: 'friends', label: t('navFriends'), icon: Users },
    { id: 'profile', label: t('navProfile'), icon: UserIcon },
    { id: 'desktop', label: t('navDesktop'), icon: Terminal },
  ];

  const backdropSrc = theme === 'light' ? LIGHT_BACKDROP_IMAGE : DARK_BACKDROP_IMAGE;

  const glassModes: { id: GlassStyle; label: string }[] = [
    { id: 'liquid', label: t('glassLiquidShort') },
    { id: 'frosted', label: t('glassFrostedShort') },
    { id: 'clear', label: t('glassClearShort') },
  ];

  const activeTabTitle =
    navItems.find((item) => item.id === activeTab)?.label || t('appName');

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#ECF4FA] dark:bg-[#0B0E11] text-slate-900 dark:text-slate-100 relative">
      {/* Ambient Theme-Aware Glass Backdrop */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <img
          src={backdropSrc}
          alt=""
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover scale-105 transition-opacity duration-300 ${
            theme === 'light' ? 'opacity-70' : 'opacity-42'
          }`}
        />
        {theme === 'light' ? (
          <>
            <div className="animate-caustic-1 absolute -top-24 -left-24 w-[460px] h-[460px] rounded-full bg-sky-300/35 blur-[110px]" />
            <div className="animate-caustic-2 absolute bottom-[-10%] right-[-5%] w-[520px] h-[520px] rounded-full bg-cyan-200/40 blur-[120px]" />
            <div className="absolute inset-0 bg-gradient-to-b from-white/25 via-[#ECF4FA]/30 to-[#E2EEF7]/60" />
          </>
        ) : (
          <>
            <div className="animate-caustic-1 absolute -top-24 -left-24 w-[460px] h-[460px] rounded-full bg-cyan-500/20 blur-[120px]" />
            <div className="animate-caustic-2 absolute bottom-[-10%] right-[-5%] w-[520px] h-[520px] rounded-full bg-teal-400/16 blur-[140px]" />
            <div className="absolute inset-0 bg-gradient-to-b from-[#0B0E11]/45 via-[#0B0E11]/68 to-[#0B0E11]" />
          </>
        )}
      </div>

      {!token || !currentUser ? (
        <div className="relative z-10 h-full overflow-y-auto">
          <AuthGate
            theme={theme}
            glassStyle={glassStyle}
            onToggleTheme={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
            onSelectGlassPreview={onSelectGlassPreview}
            onAuthenticated={onAuthenticated}
          />
        </div>
      ) : (
        <div className="relative z-10 h-full w-full flex flex-col lg:flex-row overflow-hidden">
          {/* Classic Telegram Desktop Narrow Left Rail (72px) */}
          <aside className="hidden lg:flex w-[74px] shrink-0 flex-col items-center justify-between py-3 px-1.5 glass-shell border-r border-slate-900/10 dark:border-white/10">
            <div className="flex flex-col items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label={t('menu')}
                title={t('menu')}
                className="w-11 h-11 rounded-2xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="w-7 h-px bg-slate-900/10 dark:bg-white/10 my-1" />

              <nav className="flex flex-col items-center gap-1.5 w-full">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const showBadge = item.id === 'friends' && incomingRequests.length > 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      title={item.label}
                      className={`liquid-btn w-full py-2 px-1 rounded-2xl flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors cursor-pointer relative ${
                        active
                          ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold shadow-[0_6px_18px_-6px_rgba(2,132,199,0.5)] dark:shadow-[0_6px_20px_-6px_rgba(34,211,238,0.55)]'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-900/6 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span className="truncate max-w-full">{item.label}</span>
                      {showBadge && (
                        <span
                          className={`absolute top-1 right-1.5 text-[10px] font-mono-tabular font-bold px-1 rounded-full ${
                            active
                              ? 'bg-white/25 text-white dark:bg-slate-950/25 dark:text-slate-950'
                              : 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950'
                          }`}
                        >
                          {incomingRequests.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex flex-col items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => onChangeLanguage(language === 'ru' ? 'en' : 'ru')}
                title={t('languageLabel')}
                className="w-10 h-8 rounded-xl bg-slate-900/5 dark:bg-white/6 hover:bg-slate-900/10 dark:hover:bg-white/12 text-[11px] font-bold uppercase text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {language}
              </button>

              <button
                type="button"
                onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
                title={theme === 'dark' ? t('themeLight') : t('themeDark')}
                aria-label={theme === 'dark' ? t('themeLight') : t('themeDark')}
                className="w-10 h-10 rounded-2xl bg-slate-900/5 dark:bg-white/6 hover:bg-slate-900/10 dark:hover:bg-white/12 flex items-center justify-center cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-300" />
                ) : (
                  <Moon className="w-4 h-4 text-sky-600" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                title={`${currentUser.displayName} · ${formatStatus(effectiveStatus)}`}
                className="p-1 rounded-full hover:bg-slate-900/8 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Avatar
                  src={currentUser.avatarUrl}
                  name={currentUser.displayName}
                  color={currentUser.avatarColor}
                  status={effectiveStatus}
                  size="sm"
                />
              </button>
            </div>
          </aside>

          {/* Mobile Compact Header (hidden on chats where ChatsView renders its own Telegram search+burger bar) */}
          {activeTab !== 'chats' && (
            <header className="lg:hidden shrink-0 glass-shell border-b border-slate-900/10 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label={t('menu')}
                  className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/8 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <span className="text-base font-bold text-slate-900 dark:text-white font-display block leading-tight truncate">
                    {activeTabTitle}
                  </span>
                  <span className={`text-[11px] font-medium block truncate ${getStatusTextClass(effectiveStatus)}`}>
                    {formatStatus(effectiveStatus)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <PWAInstallButton compact />
                <button
                  type="button"
                  onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
                  aria-label={theme === 'dark' ? t('themeLight') : t('themeDark')}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full bg-slate-900/5 dark:bg-white/6 cursor-pointer"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-300" />
                  ) : (
                    <Moon className="w-4 h-4 text-sky-600" />
                  )}
                </button>
              </div>
            </header>
          )}

          {/* Main Workspace */}
          <main
            key={activeTab}
            className={`flex-1 min-w-0 min-h-0 ${
              activeTab === 'chats'
                ? 'overflow-hidden pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0'
                : 'overflow-y-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8 animate-vespera-enter'
            }`}
          >
            {activeTab === 'chats' && (
              <ChatsView
                currentUser={currentUser}
                friends={friends}
                chats={chats}
                activeChatId={activeChatId}
                messages={messagesByChat[activeChatId] || []}
                onlineCount={onlineCount}
                presenceMap={presenceMap}
                openGroupCreatorSignal={openGroupCreatorSignal}
                onOpenMenu={() => setDrawerOpen(true)}
                onSelectChat={setActiveChatId}
                onSendMessage={props.handleSendMessage}
                onReactMessage={props.handleReactMessage}
                onCreateChat={props.handleCreateChat}
                onAddGroupMember={props.handleAddGroupMember}
                onTogglePin={props.handleTogglePin}
                onToggleFavorite={props.handleToggleFavorite}
                onCreateFolder={props.handleCreateFolder}
                onToggleChatInFolder={props.handleToggleChatInFolder}
                onDeleteFolder={props.handleDeleteFolder}
              />
            )}

            {activeTab !== 'chats' && (
              <div className="max-w-5xl mx-auto">
                {activeTab === 'feed' && (
                  <FeedView
                    currentUser={currentUser}
                    posts={posts}
                    loading={postsLoading}
                    onCreatePost={props.handleCreatePost}
                    onToggleLike={props.handleToggleLike}
                    onDeletePost={props.handleDeletePost}
                  />
                )}
                {activeTab === 'friends' && (
                  <FriendsView
                    currentUser={currentUser}
                    friends={friends}
                    incomingRequests={incomingRequests}
                    outgoingRequests={outgoingRequests}
                    presenceMap={presenceMap}
                    onSearchUsers={props.handleSearchUsers}
                    onSendFriendRequest={props.handleSendFriendRequest}
                    onRespondFriendRequest={props.handleRespondFriendRequest}
                    onRemoveFriend={props.handleRemoveFriend}
                    onStartDirectChat={props.handleStartDirectChat}
                    onOpenGroupCreator={() => {
                      setOpenGroupCreatorSignal((n) => n + 1);
                      setActiveTab('chats');
                    }}
                  />
                )}
                {activeTab === 'profile' && (
                  <ProfileView
                    currentUser={currentUser}
                    theme={theme}
                    presenceMode={presenceMode}
                    effectiveStatus={effectiveStatus}
                    postsCount={posts.filter((p) => p.authorId === currentUser.uid).length}
                    chatsCount={chats.length}
                    connectionStatus={connectionStatus}
                    firebaseUser={firebaseUser}
                    onChangeTheme={onChangeTheme}
                    onChangeLanguage={onChangeLanguage}
                    onChangePresenceMode={onChangePresenceMode}
                    onUpdateProfile={props.handleUpdateProfile}
                    onConnectFirebase={props.handleConnectFirebase}
                    onDisconnectFirebase={props.handleDisconnectFirebase}
                    onDeleteAccount={props.handleDeleteAccount}
                  />
                )}
                {activeTab === 'desktop' && <DesktopKitView />}
              </div>
            )}
          </main>

          {/* Mobile Bottom Thumb-Zone Navigation */}
          <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 glass-panel-elevated border-t border-slate-900/10 dark:border-white/10 grid grid-cols-5 h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] px-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const showBadge = item.id === 'friends' && incomingRequests.length > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer relative ${
                    active ? 'text-sky-700 dark:text-cyan-300 font-semibold' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate max-w-full">{item.label}</span>
                  {showBadge && (
                    <span className="absolute top-1.5 right-3 text-[10px] font-mono-tabular font-bold text-sky-700 dark:text-cyan-300">
                      {incomingRequests.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Classic Telegram Slide-Over Drawer Menu */}
          {drawerOpen && (
            <div className="fixed inset-0 z-50 flex">
              <div
                onClick={() => setDrawerOpen(false)}
                className="fixed inset-0 bg-slate-950/35 dark:bg-black/60 backdrop-blur-[2px]"
              />
              <aside className="relative w-[300px] max-w-[85vw] h-full glass-panel-elevated border-r border-slate-900/10 dark:border-white/12 flex flex-col overflow-y-auto animate-vespera-enter">
                {/* Account Header */}
                <div className="p-5 pb-4 border-b border-slate-900/10 dark:border-white/10 space-y-3">
                  <div className="flex items-start justify-between">
                    <Avatar
                      src={currentUser.avatarUrl}
                      name={currentUser.displayName}
                      color={currentUser.avatarColor}
                      status={effectiveStatus}
                      size="lg"
                    />
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(false)}
                      aria-label={t('close')}
                      className="p-2 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-900/8 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-bold text-slate-900 dark:text-white font-display truncate">
                      {currentUser.displayName}
                    </div>
                    <div className="text-xs flex items-center gap-1.5 mt-0.5">
                      <span className={`font-semibold ${getStatusTextClass(effectiveStatus)}`}>
                        {formatStatus(effectiveStatus)}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        @{currentUser.handle}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick Status Switcher (Auto / Online / Away / Offline) */}
                <div className="px-4 py-3.5 border-b border-slate-900/10 dark:border-white/10 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider px-1">
                    {t('statusLabel')}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['auto', 'online', 'away', 'offline'] as PresenceMode[]).map((mode) => {
                      const dotStatus: PresenceStatus =
                        mode === 'auto' ? effectiveStatus : mode;
                      const active = presenceMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onChangePresenceMode(mode)}
                          className={`px-2.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 border transition-colors cursor-pointer ${
                            active
                              ? 'bg-sky-500/14 dark:bg-cyan-400/18 border-sky-600/45 dark:border-cyan-400/50 text-sky-900 dark:text-white font-semibold'
                              : 'bg-slate-900/4 dark:bg-white/5 border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full shrink-0 ${getStatusColorClass(dotStatus)}`} />
                          <span className="truncate">{formatPresenceMode(mode)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Theme + Language + Glass Quick Switchers */}
                <div className="px-4 py-3.5 border-b border-slate-900/10 dark:border-white/10 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
                      className="px-3 py-2 rounded-xl bg-slate-900/5 dark:bg-white/6 hover:bg-slate-900/10 dark:hover:bg-white/12 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {theme === 'dark' ? (
                        <Sun className="w-3.5 h-3.5 text-amber-300" />
                      ) : (
                        <Moon className="w-3.5 h-3.5 text-sky-600" />
                      )}
                      <span>{theme === 'dark' ? t('themeShortLight') : t('themeShortDark')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onChangeLanguage(language === 'ru' ? 'en' : 'ru')}
                      className="px-3 py-2 rounded-xl bg-slate-900/5 dark:bg-white/6 hover:bg-slate-900/10 dark:hover:bg-white/12 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Languages className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-300" />
                      <span>{language === 'ru' ? 'English' : 'Русский'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/5 dark:bg-black/30">
                    {glassModes.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onChangeGlassStyle(g.id)}
                        className={`py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                          glassStyle === g.id
                            ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Drawer Navigation Links */}
                <nav className="p-3 space-y-1 flex-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    const showBadge = item.id === 'friends' && incomingRequests.length > 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setDrawerOpen(false);
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-500/14 dark:bg-cyan-400/16 text-sky-800 dark:text-cyan-200 font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="w-4 h-4" />
                          <span>{item.label}</span>
                        </span>
                        {showBadge && (
                          <span className="text-[11px] font-mono-tabular font-bold px-1.5 py-0.5 rounded-full bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950">
                            {incomingRequests.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                {/* Drawer Footer */}
                <div className="p-4 border-t border-slate-900/10 dark:border-white/10 space-y-2.5">
                  <PWAInstallButton />
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      props.handleLogout();
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-medium text-red-600 dark:text-red-300 hover:bg-red-500/10 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t('logoutSession')}</span>
                  </button>
                </div>
              </aside>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [theme, setTheme] = useState<AppTheme>(readInitialTheme);
  const [language, setLanguage] = useState<AppLanguage>(readInitialLanguage);
  const [glassStyle, setGlassStyle] = useState<GlassStyle>(readInitialGlass);
  const [activeTab, setActiveTab] = useState<ActiveTab>('chats');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [activeChatId, setActiveChatId] = useState<string>('general');
  const [messagesByChat, setMessagesByChat] = useState<Record<string, ChatMessage[]>>({});
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestRecord[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestRecord[]>([]);
  const [openGroupCreatorSignal, setOpenGroupCreatorSignal] = useState(0);
  const [onlineCount, setOnlineCount] = useState(1);
  const [presenceMap, setPresenceMap] = useState<
    Record<string, { status: PresenceStatus; lastSeen: number }>
  >({});
  const [myActivity, setMyActivity] = useState<'online' | 'away'>('online');

  const [apiOk, setApiOk] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const activeChatRef = useRef(activeChatId);
  activeChatRef.current = activeChatId;
  const wsRef = useRef<WebSocket | null>(null);

  const presenceMode: PresenceMode = currentUser?.presenceMode || 'auto';
  const effectiveStatus: PresenceStatus = useMemo(() => {
    if (!token) return 'offline';
    if (presenceMode === 'online' || presenceMode === 'away' || presenceMode === 'offline') {
      return presenceMode;
    }
    return wsConnected ? myActivity : 'online';
  }, [token, presenceMode, wsConnected, myActivity]);

  // Apply theme, glass style, and language on <html> & localStorage
  useEffect(() => {
    const activeTheme = theme;
    const html = document.documentElement;
    html.classList.toggle('dark', activeTheme === 'dark');
    html.setAttribute('data-theme', activeTheme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', activeTheme === 'dark' ? '#0B0E11' : '#ECF4FA');
    }
    try {
      localStorage.setItem('vespera_theme', activeTheme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const styleToApply = glassStyle;
    document.documentElement.setAttribute('data-glass', styleToApply);
    try {
      localStorage.setItem('vespera_glass', styleToApply);
    } catch {
      // ignore
    }
  }, [glassStyle]);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem('vespera_lang', language);
    } catch {
      // ignore
    }
  }, [language]);

  // Track user idle & tab visibility for automatic Online / Away status
  useEffect(() => {
    if (!token) return;
    let idleTimer: number | null = null;

    const resetIdle = () => {
      if (document.hidden) return;
      setMyActivity((prev) => (prev === 'online' ? prev : 'online'));
      if (idleTimer) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        setMyActivity('away');
      }, IDLE_TIMEOUT_MS);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (idleTimer) window.clearTimeout(idleTimer);
        setMyActivity('away');
      } else {
        resetIdle();
      }
    };

    resetIdle();
    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'touchstart', 'pointerdown'];
    for (const ev of events) {
      window.addEventListener(ev, resetIdle, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (idleTimer) window.clearTimeout(idleTimer);
      for (const ev of events) {
        window.removeEventListener(ev, resetIdle);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [token]);

  // Push activity state to WS server
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event: 'presence:state', payload: { state: myActivity } }));
    }
  }, [myActivity, wsConnected]);

  useEffect(() => {
    void fetch('/api/health')
      .then((r) => setApiOk(r.ok))
      .catch(() => setApiOk(false));
    void testFirestoreConnection();
    const unsub = subscribeFirebaseAuth((fbUser) => {
      setFirebaseUser(fbUser);
    });
    return unsub;
  }, []);

  const authHeaders = useCallback((): HeadersInit => {
    return token
      ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
      : { 'Content-Type': 'application/json' };
  }, [token]);

  const refreshFriends = useCallback(async () => {
    if (!token) return;
    const res = await fetch('/api/friends', { headers: authHeaders() });
    if (res.ok) {
      const data = (await res.json()) as {
        friends: FriendSummary[];
        incoming: FriendRequestRecord[];
        outgoing: FriendRequestRecord[];
      };
      setFriends(data.friends || []);
      setIncomingRequests(data.incoming || []);
      setOutgoingRequests(data.outgoing || []);
    }
  }, [token, authHeaders]);

  useEffect(() => {
    if (!token || !currentUser) return;
    let cancelled = false;

    async function loadWorkspace() {
      setPostsLoading(true);
      const cachedPosts = await loadEncryptedDeviceCache<PostRecord[]>(
        `posts:${currentUser?.uid}`
      );
      if (!cancelled && cachedPosts && cachedPosts.length > 0) {
        setPosts(cachedPosts);
      }

      try {
        const [postsRes, chatsRes, friendsRes] = await Promise.all([
          fetch('/api/posts', { headers: authHeaders() }),
          fetch('/api/chats', { headers: authHeaders() }),
          fetch('/api/friends', { headers: authHeaders() }),
        ]);
        if (!cancelled && postsRes.ok) {
          const data = (await postsRes.json()) as { posts: PostRecord[] };
          setPosts(data.posts);
          void saveEncryptedDeviceCache(`posts:${currentUser?.uid}`, data.posts);
        }
        if (!cancelled && chatsRes.ok) {
          const data = (await chatsRes.json()) as { chats: ChatRoom[] };
          setChats(data.chats);
          if (data.chats.length > 0 && !data.chats.some((c) => c.id === activeChatRef.current)) {
            setActiveChatId(data.chats[0].id);
          }
        }
        if (!cancelled && friendsRes.ok) {
          const data = (await friendsRes.json()) as {
            friends: FriendSummary[];
            incoming: FriendRequestRecord[];
            outgoing: FriendRequestRecord[];
          };
          setFriends(data.friends || []);
          setIncomingRequests(data.incoming || []);
          setOutgoingRequests(data.outgoing || []);
        }
      } finally {
        if (!cancelled) setPostsLoading(false);
      }
    }

    void loadWorkspace();
    return () => {
      cancelled = true;
    };
  }, [token, currentUser?.uid, authHeaders]);

  useEffect(() => {
    if (!token || !activeChatId || !currentUser) return;
    let cancelled = false;

    async function loadMessages() {
      const cached = await loadEncryptedDeviceCache<ChatMessage[]>(
        `msgs:${currentUser?.uid}:${activeChatId}`
      );
      if (!cancelled && cached) {
        setMessagesByChat((prev) => ({ ...prev, [activeChatId]: cached }));
      }

      const res = await fetch(`/api/chats/${encodeURIComponent(activeChatId)}/messages`, {
        headers: authHeaders(),
      });
      if (!cancelled && res.ok) {
        const data = (await res.json()) as { messages: ChatMessage[] };
        setMessagesByChat((prev) => ({ ...prev, [activeChatId]: data.messages }));
        void saveEncryptedDeviceCache(`msgs:${currentUser?.uid}:${activeChatId}`, data.messages);
      }
    }

    void loadMessages();
    return () => {
      cancelled = true;
    };
  }, [token, activeChatId, currentUser?.uid, authHeaders]);

  useEffect(() => {
    if (!token) {
      setWsConnected(false);
      wsRef.current = null;
      return;
    }
    let closedByUser = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    function connect() {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token || '')}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as { event: string; payload: unknown };
          if (parsed.event === 'presence:update') {
            const p = parsed.payload as {
              online: number;
              statuses?: Record<string, PresenceStatus>;
            };
            setOnlineCount(p.online);
            if (p.statuses) {
              setPresenceMap((prev) => {
                const next = { ...prev };
                for (const [uid, st] of Object.entries(p.statuses || {})) {
                  next[uid] = { status: st, lastSeen: next[uid]?.lastSeen || Date.now() };
                }
                return next;
              });
            }
          } else if (parsed.event === 'presence:status') {
            const p = parsed.payload as {
              uid: string;
              status: PresenceStatus;
              lastSeen: number;
            };
            setPresenceMap((prev) => ({
              ...prev,
              [p.uid]: { status: p.status, lastSeen: p.lastSeen || Date.now() },
            }));
            setFriends((prev) =>
              prev.map((f) =>
                f.uid === p.uid ? { ...f, status: p.status, lastSeen: p.lastSeen } : f
              )
            );
            setChats((prev) =>
              prev.map((room) =>
                room.memberProfiles
                  ? {
                      ...room,
                      memberProfiles: room.memberProfiles.map((m) =>
                        m.uid === p.uid
                          ? { ...m, status: p.status, lastSeen: p.lastSeen }
                          : m
                      ),
                    }
                  : room
              )
            );
          } else if (parsed.event === 'post:created') {
            const post = parsed.payload as PostRecord;
            setPosts((prev) => (prev.some((x) => x.id === post.id) ? prev : [post, ...prev]));
          } else if (parsed.event === 'post:updated') {
            const updated = parsed.payload as PostRecord;
            setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          } else if (parsed.event === 'post:deleted') {
            const { id } = parsed.payload as { id: string };
            setPosts((prev) => prev.filter((p) => p.id !== id));
          } else if (parsed.event === 'chat:created') {
            const room = parsed.payload as ChatRoom;
            setChats((prev) => (prev.some((c) => c.id === room.id) ? prev : [...prev, room]));
          } else if (parsed.event === 'chat:updated') {
            const room = parsed.payload as ChatRoom;
            setChats((prev) =>
              prev.some((c) => c.id === room.id)
                ? prev.map((c) => (c.id === room.id ? room : c))
                : [...prev, room]
            );
          } else if (
            parsed.event === 'friend:request' ||
            parsed.event === 'friend:accepted' ||
            parsed.event === 'friend:declined' ||
            parsed.event === 'friend:removed'
          ) {
            void refreshFriends();
          } else if (parsed.event === 'message:created') {
            const msg = parsed.payload as ChatMessage;
            setMessagesByChat((prev) => {
              const existing = prev[msg.chatId] || [];
              if (existing.some((m) => m.id === msg.id)) return prev;
              return { ...prev, [msg.chatId]: [...existing, msg] };
            });
            setChats((prev) =>
              prev.map((c) =>
                c.id === msg.chatId
                  ? {
                      ...c,
                      lastMessageText: msg.text,
                      lastMessageAuthor: msg.senderName,
                      lastMessageAt: msg.createdAt,
                    }
                  : c
              )
            );
          } else if (parsed.event === 'message:updated') {
            const updatedMsg = parsed.payload as ChatMessage;
            setMessagesByChat((prev) => {
              const existing = prev[updatedMsg.chatId] || [];
              return {
                ...prev,
                [updatedMsg.chatId]: existing.map((m) =>
                  m.id === updatedMsg.id ? updatedMsg : m
                ),
              };
            });
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    }

    connect();
    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
      wsRef.current = null;
    };
  }, [token, refreshFriends]);

  useEffect(() => {
    if (!firebaseUser || !currentUser) return;
    void syncProfileToFirestore(currentUser).catch(() => {});
    if (currentUser.folders.length > 0) {
      void syncFoldersToFirestore(currentUser.folders).catch(() => {});
    }
    const unsubPosts = subscribePublicPostsFirestore((cloudPosts) => {
      if (cloudPosts.length > 0) {
        setPosts((prev) => {
          const merged = new Map<string, PostRecord>();
          for (const p of prev) merged.set(p.id, p);
          for (const p of cloudPosts) merged.set(p.id, p);
          return Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt);
        });
      }
    });
    return unsubPosts;
  }, [firebaseUser, currentUser]);

  useEffect(() => {
    if (!firebaseUser || !activeChatId) return;
    const room = chats.find((c) => c.id === activeChatId);
    if (room?.visibility === 'public') {
      void ensurePublicChatFirestore(room.id, room.title).catch(() => {});
    }
    const unsubMsgs = subscribeChatMessagesFirestore(activeChatId, (cloudMsgs) => {
      if (cloudMsgs.length > 0) {
        setMessagesByChat((prev) => {
          const existing = prev[activeChatId] || [];
          const byId = new Map<string, ChatMessage>();
          for (const m of existing) byId.set(m.id, m);
          for (const m of cloudMsgs) byId.set(m.id, m);
          return {
            ...prev,
            [activeChatId]: Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt),
          };
        });
      }
    });
    return unsubMsgs;
  }, [firebaseUser, activeChatId, chats]);

  async function handleUpdateProfile(patch: Partial<PublicUser>) {
    if (patch.glassStyle) setGlassStyle(patch.glassStyle);
    if (patch.theme) setTheme(patch.theme);
    if (patch.language) setLanguage(patch.language);
    if (!token) return;
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: PublicUser };
      setCurrentUser(data.user);
      if (firebaseUser) {
        void syncProfileToFirestore(data.user).catch(() => {});
      }
    }
  }

  function handleChangeTheme(next: AppTheme) {
    setTheme(next);
    if (token) void handleUpdateProfile({ theme: next });
  }

  function handleChangeLanguage(next: AppLanguage) {
    setLanguage(next);
    if (token) void handleUpdateProfile({ language: next });
  }

  function handleChangeGlassStyle(next: GlassStyle) {
    setGlassStyle(next);
    if (token) void handleUpdateProfile({ glassStyle: next });
  }

  function handleChangePresenceMode(mode: PresenceMode) {
    if (token) void handleUpdateProfile({ presenceMode: mode });
  }

  async function handleCreatePost(content: string, topic: string) {
    if (!currentUser) return;
    const res = await fetch('/api/posts', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ content, topic }),
    });
    if (res.ok) {
      const data = (await res.json()) as { post: PostRecord };
      setPosts((prev) => {
        const next = prev.some((p) => p.id === data.post.id) ? prev : [data.post, ...prev];
        void saveEncryptedDeviceCache(`posts:${currentUser.uid}`, next);
        return next;
      });
    }
    if (firebaseUser) {
      void publishPostToFirestore({
        authorHandle: currentUser.handle,
        authorName: currentUser.displayName,
        content,
        topic,
      }).catch(() => {});
    }
  }

  async function handleToggleLike(postId: string) {
    const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/like`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      const data = (await res.json()) as { post: PostRecord };
      setPosts((prev) => prev.map((p) => (p.id === data.post.id ? data.post : p)));
    } else if (firebaseUser) {
      void togglePostLikeInFirestore(postId).catch(() => {});
    }
  }

  async function handleDeletePost(postId: string) {
    const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    }
  }

  async function handleSendMessage(
    chatId: string,
    text: string,
    replyTo?: ChatMessage | null
  ) {
    if (!currentUser) return;
    const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/messages`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        text,
        encrypted: true,
        replyToId: replyTo?.id,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { message: ChatMessage };
      setMessagesByChat((prev) => {
        const existing = prev[chatId] || [];
        if (existing.some((m) => m.id === data.message.id)) return prev;
        const nextList = [...existing, data.message];
        void saveEncryptedDeviceCache(`msgs:${currentUser.uid}:${chatId}`, nextList);
        return { ...prev, [chatId]: nextList };
      });
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                lastMessageText: data.message.text,
                lastMessageAuthor: data.message.senderName,
                lastMessageAt: data.message.createdAt,
              }
            : c
        )
      );
    }
    if (firebaseUser) {
      void sendChatMessageFirestore(chatId, {
        senderHandle: currentUser.handle,
        senderName: currentUser.displayName,
        text,
        encrypted: true,
        replyToId: replyTo?.id,
        replyToAuthor: replyTo?.senderName,
        replyToText: replyTo?.text.slice(0, 140),
      }).catch(() => {});
    }
  }

  async function handleReactMessage(chatId: string, messageId: string, emoji: string) {
    const res = await fetch(
      `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/react`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ emoji }),
      }
    );
    if (res.ok) {
      const data = (await res.json()) as { message: ChatMessage };
      setMessagesByChat((prev) => ({
        ...prev,
        [chatId]: (prev[chatId] || []).map((m) => (m.id === data.message.id ? data.message : m)),
      }));
      if (firebaseUser && data.message.reactions) {
        void toggleMessageReactionFirestore(chatId, messageId, data.message.reactions);
      }
    }
  }

  async function handleCreateChat(payload: {
    kind?: 'dm' | 'group' | 'channel';
    peerHandle?: string;
    peerUid?: string;
    title?: string;
    memberUids?: string[];
    memberHandles?: string[];
  }) {
    const res = await fetch('/api/chats', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { chat?: ChatRoom; error?: string };
    if (!res.ok || !data.chat) {
      throw new Error(data.error || 'Failed to create chat');
    }
    const created = data.chat;
    setChats((prev) => (prev.some((c) => c.id === created.id) ? prev : [...prev, created]));
    if (firebaseUser && created.kind === 'group') {
      void syncGroupChatFirestore(created.id, created.title, created.memberIds);
    }
    return created.id;
  }

  async function handleAddGroupMember(
    chatId: string,
    payload: { uid?: string; handle?: string }
  ) {
    const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/members`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { chat?: ChatRoom; error?: string };
    if (!res.ok || !data.chat) {
      throw new Error(data.error || 'Failed to add member');
    }
    const updated = data.chat;
    setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    if (firebaseUser) {
      void syncGroupChatFirestore(updated.id, updated.title, updated.memberIds);
    }
  }

  const handleSearchUsers = useCallback(
    async (q: string): Promise<FriendSummary[]> => {
      if (!token) return [];
      const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}`, {
        headers: authHeaders(),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { users?: FriendSummary[] };
      return data.users || [];
    },
    [token, authHeaders]
  );

  async function handleSendFriendRequest(payload: { handle?: string; uid?: string }) {
    const res = await fetch('/api/friends/request', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      error?: string;
      user?: PublicUser;
      friend?: FriendSummary;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to send request');
    }
    if (data.user) setCurrentUser(data.user);
    if (firebaseUser && data.friend) {
      void syncFriendRecordFirestore(
        data.friend.uid,
        data.friend.handle,
        data.friend.displayName
      );
    }
    await refreshFriends();
  }

  async function handleRespondFriendRequest(
    requestId: string,
    action: 'accept' | 'decline'
  ) {
    const res = await fetch('/api/friends/respond', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ requestId, action }),
    });
    const data = (await res.json()) as { error?: string; user?: PublicUser };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to respond');
    }
    if (data.user) setCurrentUser(data.user);
    await refreshFriends();
  }

  async function handleRemoveFriend(friendUid: string) {
    const res = await fetch(`/api/friends/${encodeURIComponent(friendUid)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      const data = (await res.json()) as { user?: PublicUser };
      if (data.user) setCurrentUser(data.user);
      await refreshFriends();
    }
  }

  async function handleStartDirectChat(friend: FriendSummary) {
    const chatId = await handleCreateChat({ kind: 'dm', peerUid: friend.uid });
    if (chatId) {
      setActiveChatId(chatId);
      setActiveTab('chats');
    }
  }

  async function handleTogglePin(chatId: string) {
    const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/pin`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: PublicUser };
      setCurrentUser(data.user);
    }
  }

  async function handleToggleFavorite(chatId: string) {
    const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/favorite`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: PublicUser };
      setCurrentUser(data.user);
    }
  }

  async function handleCreateFolder(name: string) {
    const res = await fetch('/api/folders', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: PublicUser };
      setCurrentUser(data.user);
      if (firebaseUser) {
        void syncFoldersToFirestore(data.user.folders).catch(() => {});
      }
    }
  }

  async function handleToggleChatInFolder(folderId: string, chatId: string) {
    const res = await fetch(`/api/folders/${encodeURIComponent(folderId)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ toggleChatId: chatId }),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: PublicUser };
      setCurrentUser(data.user);
      if (firebaseUser) {
        void syncFoldersToFirestore(data.user.folders).catch(() => {});
      }
    }
  }

  async function handleDeleteFolder(folderId: string) {
    const res = await fetch(`/api/folders/${encodeURIComponent(folderId)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: PublicUser };
      setCurrentUser(data.user);
    }
  }

  function handleLogout() {
    clearSessionKey();
    setToken(null);
    setCurrentUser(null);
    setPosts([]);
    setMessagesByChat({});
    setFriends([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setPresenceMap({});
  }

  async function handleDeleteAccount() {
    if (!token) return;
    const res = await fetch('/api/profile', {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (!res.ok) {
      throw new Error('Failed to delete account');
    }
    await clearAllDeviceCache().catch(() => {});
    if (firebaseUser) {
      await disconnectFirebase().catch(() => {});
    }
    handleLogout();
  }

  const connectionStatus: ConnectionStatus = {
    apiOk,
    wsConnected,
    firebaseConnected: Boolean(firebaseUser),
    firebaseEmail: firebaseUser?.email,
  };

  return (
    <ErrorBoundary>
      <I18nProvider language={language} setLanguage={handleChangeLanguage}>
        <VesperaShell
          token={token}
          currentUser={currentUser}
          theme={theme}
          glassStyle={glassStyle}
          activeTab={activeTab}
          drawerOpen={drawerOpen}
          setDrawerOpen={setDrawerOpen}
          setActiveTab={setActiveTab}
          onSelectGlassPreview={setGlassStyle}
          onChangeGlassStyle={handleChangeGlassStyle}
          onChangeTheme={handleChangeTheme}
          onChangeLanguage={handleChangeLanguage}
          onChangePresenceMode={handleChangePresenceMode}
          onAuthenticated={(newToken, user) => {
            setToken(newToken);
            setCurrentUser(user);
            setGlassStyle(user.glassStyle || 'liquid');
            if (user.theme === 'light' || user.theme === 'dark') {
              setTheme(user.theme);
            }
            if (user.language === 'ru' || user.language === 'en') {
              setLanguage(user.language);
            }
          }}
          posts={posts}
          postsLoading={postsLoading}
          chats={chats}
          activeChatId={activeChatId}
          setActiveChatId={setActiveChatId}
          messagesByChat={messagesByChat}
          friends={friends}
          incomingRequests={incomingRequests}
          outgoingRequests={outgoingRequests}
          openGroupCreatorSignal={openGroupCreatorSignal}
          setOpenGroupCreatorSignal={setOpenGroupCreatorSignal}
          onlineCount={onlineCount}
          presenceMap={presenceMap}
          effectiveStatus={effectiveStatus}
          presenceMode={presenceMode}
          connectionStatus={connectionStatus}
          firebaseUser={firebaseUser}
          handleCreatePost={handleCreatePost}
          handleToggleLike={handleToggleLike}
          handleDeletePost={handleDeletePost}
          handleSendMessage={handleSendMessage}
          handleReactMessage={handleReactMessage}
          handleCreateChat={handleCreateChat}
          handleAddGroupMember={handleAddGroupMember}
          handleTogglePin={handleTogglePin}
          handleToggleFavorite={handleToggleFavorite}
          handleCreateFolder={handleCreateFolder}
          handleToggleChatInFolder={handleToggleChatInFolder}
          handleDeleteFolder={handleDeleteFolder}
          handleSearchUsers={handleSearchUsers}
          handleSendFriendRequest={handleSendFriendRequest}
          handleRespondFriendRequest={handleRespondFriendRequest}
          handleRemoveFriend={handleRemoveFriend}
          handleStartDirectChat={handleStartDirectChat}
          handleUpdateProfile={handleUpdateProfile}
          handleConnectFirebase={async () => {
            await connectFirebaseGoogle();
          }}
          handleDisconnectFirebase={disconnectFirebase}
          handleDeleteAccount={handleDeleteAccount}
          handleLogout={handleLogout}
        />
      </I18nProvider>
    </ErrorBoundary>
  );
}

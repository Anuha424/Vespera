import React, { useEffect, useState } from 'react';
import {
  UserPlus,
  Search,
  Check,
  X,
  MessageSquare,
  UserMinus,
  Users,
  Clock,
  Sparkles,
} from 'lucide-react';
import type {
  FriendRequestRecord,
  FriendSummary,
  PresenceStatus,
  PublicUser,
} from '../types/vespera';
import { Avatar, getStatusTextClass } from './Avatar';
import { useI18n } from '../lib/i18n';

interface FriendsViewProps {
  currentUser: PublicUser;
  friends: FriendSummary[];
  incomingRequests: FriendRequestRecord[];
  outgoingRequests: FriendRequestRecord[];
  presenceMap: Record<string, { status: PresenceStatus; lastSeen: number }>;
  onSearchUsers: (query: string) => Promise<FriendSummary[]>;
  onSendFriendRequest: (payload: { handle?: string; uid?: string }) => Promise<void>;
  onRespondFriendRequest: (requestId: string, action: 'accept' | 'decline') => Promise<void>;
  onRemoveFriend: (friendUid: string) => Promise<void>;
  onStartDirectChat: (friend: FriendSummary) => Promise<void>;
  onOpenGroupCreator: () => void;
}

export function FriendsView({
  friends,
  incomingRequests,
  outgoingRequests,
  presenceMap,
  onSearchUsers,
  onSendFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  onStartDirectChat,
  onOpenGroupCreator,
}: FriendsViewProps) {
  const { t, formatStatus } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryResults, setDirectoryResults] = useState<FriendSummary[]>([]);
  const [searching, setSearching] = useState(false);

  const [directHandle, setDirectHandle] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const users = await onSearchUsers(searchQuery.trim());
        if (!cancelled) {
          setDirectoryResults(users);
        }
      } catch {
        // Keep previous directory list on transient errors
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, onSearchUsers, friends.length]);

  const friendUidSet = new Set(friends.map((f) => f.uid));
  const outgoingUidMap = new Map(outgoingRequests.map((r) => [r.toUid, r]));
  const incomingUidMap = new Map(incomingRequests.map((r) => [r.fromUid, r]));

  function resolveStatus(user: FriendSummary): PresenceStatus {
    return presenceMap[user.uid]?.status || user.status || 'offline';
  }

  async function handleQuickAddByHandle(e: React.FormEvent) {
    e.preventDefault();
    const clean = directHandle.trim().replace(/^@/, '');
    if (!clean) return;
    setFeedback(null);
    setBusyId('quick-add');
    try {
      await onSendFriendRequest({ handle: clean });
      setDirectHandle('');
      setFeedback({ type: 'ok', text: `${t('reqSentOk')} @${clean}` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('authFailErr'),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendToUser(user: FriendSummary) {
    setFeedback(null);
    setBusyId(user.uid);
    try {
      await onSendFriendRequest({ uid: user.uid });
      setFeedback({ type: 'ok', text: `${t('reqSentOk')} @${user.handle}` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('authFailErr'),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRespond(requestId: string, action: 'accept' | 'decline') {
    setFeedback(null);
    setBusyId(requestId);
    try {
      await onRespondFriendRequest(requestId, action);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('authFailErr'),
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Quick Group Shortcut */}
      <div className="glass-panel rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white font-display tracking-tight">
            {t('friendsTitle')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {t('friendsSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right hidden sm:block">
            <div className="text-xs text-slate-500 dark:text-slate-400">{t('friendsCountLabel')}</div>
            <div className="text-xl font-bold text-slate-900 dark:text-white font-mono-tabular">
              {friends.length}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenGroupCreator}
            className="liquid-btn min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 text-sm font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-[0_8px_24px_-6px_rgba(2,132,199,0.45)] dark:shadow-[0_8px_24px_-6px_rgba(34,211,238,0.55)]"
          >
            <Users className="w-4 h-4" />
            <span>{t('createGroup')}</span>
          </button>
        </div>
      </div>

      {/* Quick Add by @handle */}
      <form
        onSubmit={handleQuickAddByHandle}
        className="glass-panel rounded-3xl p-5 sm:p-6 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
            {t('addByHandleTitle')}
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t('addByHandleHint')}</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={directHandle}
            onChange={(e) => setDirectHandle(e.target.value)}
            placeholder={t('addByHandlePlaceholder')}
            className="flex-1 px-4 py-2.5 rounded-xl text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input"
          />
          <button
            type="submit"
            disabled={!directHandle.trim() || busyId === 'quick-add'}
            className="liquid-btn min-h-[44px] px-5 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-400 dark:hover:bg-teal-300 disabled:opacity-50 text-white dark:text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t('sendRequest')}</span>
          </button>
        </div>

        {feedback && (
          <p
            className={`text-xs ${
              feedback.type === 'ok'
                ? 'text-teal-700 dark:text-teal-300'
                : 'text-red-600 dark:text-red-300'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </form>

      {/* Incoming & Outgoing Friend Requests */}
      {(incomingRequests.length > 0 || outgoingRequests.length > 0) && (
        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
              {t('requestsTitle')}
            </h2>
            <span className="text-xs text-sky-700 dark:text-cyan-300 font-mono-tabular">
              {t('incomingLabel')}: {incomingRequests.length} · {t('outgoingLabel')}: {outgoingRequests.length}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {incomingRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-2xl bg-sky-50/70 dark:bg-white/5 border border-sky-500/30 dark:border-cyan-400/25 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    src={req.fromAvatarUrl}
                    name={req.fromName}
                    color={req.fromColor}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {req.fromName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      @{req.fromHandle} · {t('wantsToAdd')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleRespond(req.id, 'accept')}
                    aria-label={t('accept')}
                    className="min-h-[38px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t('accept')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleRespond(req.id, 'decline')}
                    aria-label={t('decline')}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-900/6 dark:bg-white/8 hover:bg-red-500/18 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}

            {outgoingRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-2xl bg-slate-900/4 dark:bg-white/4 border border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {req.toName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    @{req.toHandle} · {t('outgoingStatus')}
                  </div>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{t('waiting')}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Split: My Friends & User Search Directory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Friends List */}
        <section className="lg:col-span-6 glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
              {t('myFriendsTitle')}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              {friends.length}
            </span>
          </div>

          {friends.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Sparkles className="w-7 h-7 text-sky-600/70 dark:text-cyan-300/70 mx-auto" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">{t('friendsEmptyTitle')}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                {t('friendsEmptyDesc')}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {friends.map((friend) => {
                const status = resolveStatus(friend);
                return (
                  <div
                    key={friend.uid}
                    className="p-3.5 rounded-2xl bg-white/55 dark:bg-white/5 border border-slate-900/8 dark:border-white/10 flex items-center justify-between gap-3 hover:border-sky-500/30 dark:hover:border-white/20 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={friend.avatarUrl}
                        name={friend.displayName}
                        color={friend.avatarColor}
                        status={status}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {friend.displayName}
                        </div>
                        <div className="text-xs truncate flex items-center gap-1.5">
                          <span className={`font-medium ${getStatusTextClass(status)}`}>
                            {formatStatus(status)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500 dark:text-slate-400 truncate">
                            @{friend.handle}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onStartDirectChat(friend)}
                        className="min-h-[36px] px-3 rounded-xl bg-sky-500/12 dark:bg-cyan-400/18 hover:bg-sky-500/22 dark:hover:bg-cyan-400/30 border border-sky-600/30 dark:border-cyan-400/35 text-sky-700 dark:text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{t('writeMsg')}</span>
                      </button>

                      {confirmRemoveUid === friend.uid ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void onRemoveFriend(friend.uid);
                              setConfirmRemoveUid(null);
                            }}
                            className="min-h-[36px] px-2.5 rounded-xl bg-red-500/20 text-red-700 dark:text-red-200 text-xs font-medium cursor-pointer"
                          >
                            {t('delete')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveUid(null)}
                            className="min-h-[36px] px-2 rounded-xl bg-slate-900/8 dark:bg-white/8 text-slate-700 dark:text-slate-300 text-xs cursor-pointer"
                          >
                            {t('noBtn')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveUid(friend.uid)}
                          title={t('removeFriend')}
                          aria-label={t('removeFriend')}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* People Discovery Directory */}
        <section className="lg:col-span-6 glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
              {t('peopleSearchTitle')}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              {searching ? t('searching') : `${t('foundCount')}: ${directoryResults.length}`}
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('peopleSearchPlaceholder')}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input"
            />
          </div>

          {directoryResults.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {searchQuery ? t('peopleEmptySearch') : t('peopleEmptyAll')}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {directoryResults.map((person) => {
                const isFriend = friendUidSet.has(person.uid);
                const outgoing = outgoingUidMap.get(person.uid);
                const incoming = incomingUidMap.get(person.uid);
                const status = resolveStatus(person);

                return (
                  <div
                    key={person.uid}
                    className="p-3.5 rounded-2xl bg-white/55 dark:bg-white/5 border border-slate-900/8 dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={person.avatarUrl}
                        name={person.displayName}
                        color={person.avatarColor}
                        status={status}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {person.displayName}
                        </div>
                        <div className="text-xs truncate flex items-center gap-1.5">
                          <span className={`font-medium ${getStatusTextClass(status)}`}>
                            {formatStatus(status)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500 dark:text-slate-400 truncate">
                            @{person.handle}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isFriend ? (
                        <button
                          type="button"
                          onClick={() => void onStartDirectChat(person)}
                          className="min-h-[36px] px-3 rounded-xl bg-slate-900/6 dark:bg-white/8 hover:bg-slate-900/12 dark:hover:bg-white/14 text-slate-800 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-300" />
                          <span>{t('openChat')}</span>
                        </button>
                      ) : incoming ? (
                        <button
                          type="button"
                          disabled={busyId === incoming.id}
                          onClick={() => void handleRespond(incoming.id, 'accept')}
                          className="min-h-[36px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('accept')}</span>
                        </button>
                      ) : outgoing ? (
                        <span className="text-xs text-slate-500 dark:text-slate-400 px-2.5 py-1.5 inline-block">
                          {t('requestSent')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === person.uid}
                          onClick={() => void handleSendToUser(person)}
                          className="min-h-[36px] px-3 rounded-xl bg-teal-500/15 dark:bg-teal-400/20 hover:bg-teal-500/25 dark:hover:bg-teal-400/35 border border-teal-600/30 dark:border-teal-400/40 text-teal-700 dark:text-teal-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{t('addFriendBtn')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

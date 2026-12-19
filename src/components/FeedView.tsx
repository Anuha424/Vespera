import React, { useMemo, useState } from 'react';
import { Heart, Send, Trash2, Search } from 'lucide-react';
import type { PostRecord, PublicUser } from '../types/vespera';
import { Avatar } from './Avatar';
import { useI18n } from '../lib/i18n';

interface FeedViewProps {
  currentUser: PublicUser;
  posts: PostRecord[];
  loading: boolean;
  onCreatePost: (content: string, topic: string) => Promise<void>;
  onToggleLike: (postId: string) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
}

const TOPIC_KEYS = [
  { id: 'Общее', key: 'topicGeneral' as const },
  { id: 'Дизайн', key: 'topicDesign' as const },
  { id: 'Go и .exe', key: 'topicGo' as const },
  { id: 'Безопасность', key: 'topicSecurity' as const },
];

export function FeedView({
  currentUser,
  posts,
  loading,
  onCreatePost,
  onToggleLike,
  onDeletePost,
}: FeedViewProps) {
  const { language, t } = useI18n();
  const [content, setContent] = useState('');
  const [topic, setTopic] = useState('Общее');
  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [submitting, setSubmitting] = useState(false);

  function formatTime(ts: number): string {
    return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ru-RU', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  }

  function translateTopic(rawTopic?: string): string {
    const found = TOPIC_KEYS.find((x) => x.id === rawTopic);
    return found ? t(found.key) : rawTopic || t('topicGeneral');
  }

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      const matchesTopic = topicFilter === 'all' || (p.topic || 'Общее') === topicFilter;
      const matchesQuery =
        !q ||
        p.content.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        p.authorHandle.toLowerCase().includes(q);
      return matchesTopic && matchesQuery;
    });
  }, [posts, search, topicFilter]);

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onCreatePost(trimmed, topic);
      setContent('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {t('feedTitle')}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t('feedSubtitle')}
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('feedSearchPlaceholder')}
            className="w-full pl-10 pr-3.5 py-2 rounded-xl text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input"
          />
        </div>
      </div>

      {/* Composer */}
      <form onSubmit={handlePublish} className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-start gap-3.5">
          <Avatar
            src={currentUser.avatarUrl}
            name={currentUser.displayName}
            color={currentUser.avatarColor}
            size="md"
          />
          <div className="flex-1 space-y-3">
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('feedComposerPlaceholder')}
              rows={3}
              maxLength={2000}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input resize-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {TOPIC_KEYS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTopic(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      topic === item.id
                        ? 'bg-sky-500/15 dark:bg-cyan-400/20 text-sky-700 dark:text-cyan-300 border border-sky-600/35 dark:border-cyan-400/40'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 bg-slate-900/5 dark:bg-white/5 border border-transparent'
                    }`}
                  >
                    {t(item.key)}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 ml-auto">
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {content.length}/2000
                </span>
                <button
                  type="submit"
                  disabled={!content.trim() || submitting}
                  className="liquid-btn px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 disabled:opacity-50 text-white dark:text-slate-950 font-semibold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-[0_6px_20px_-6px_rgba(2,132,199,0.45)] dark:shadow-[0_6px_22px_-6px_rgba(34,211,238,0.55)]"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? t('feedPublishing') : t('feedPublish')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Topic Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setTopicFilter('all')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            topicFilter === 'all'
              ? 'bg-sky-600/12 dark:bg-white/15 text-sky-800 dark:text-white'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {t('topicAll')}
        </button>
        {TOPIC_KEYS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTopicFilter(item.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              topicFilter === item.id
                ? 'bg-sky-600/12 dark:bg-white/15 text-sky-800 dark:text-white'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(item.key)}
          </button>
        ))}
      </div>

      {/* Feed List */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((s) => (
            <div key={s} className="glass-panel rounded-2xl p-5 h-32 animate-pulse" />
          ))}
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="glass-panel rounded-2xl p-10 text-center space-y-2">
          <p className="text-base font-medium text-slate-900 dark:text-white">{t('feedEmptyTitle')}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('feedEmptyDesc')}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const isLiked = post.likedBy.includes(currentUser.uid);
            const isMine = post.authorId === currentUser.uid;
            return (
              <article
                key={post.id}
                className="glass-panel rounded-2xl p-5 space-y-3.5 animate-vespera-enter"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={post.authorAvatarUrl}
                      name={post.authorName}
                      color={post.authorAvatarColor || '#22D3EE'}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {post.authorName}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="truncate">@{post.authorHandle}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular whitespace-nowrap">
                          {formatTime(post.createdAt)}
                        </span>
                        {post.topic && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-700 dark:text-cyan-300/90 whitespace-nowrap">
                              {translateTopic(post.topic)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {isMine && (
                    <button
                      type="button"
                      onClick={() => onDeletePost(post.id)}
                      aria-label={t('feedDeletePost')}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <p className="text-sm sm:text-[15px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                  {post.content}
                </p>

                <div className="pt-1 flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onToggleLike(post.id)}
                    className={`liquid-btn flex items-center gap-1.5 text-xs font-medium py-1.5 px-2.5 rounded-lg cursor-pointer ${
                      isLiked
                        ? 'text-sky-700 dark:text-cyan-300 bg-sky-500/15 dark:bg-cyan-400/18'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/8'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isLiked ? 'fill-sky-600 dark:fill-cyan-300' : ''}`} />
                    <span className="font-mono-tabular">{post.likedBy.length}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

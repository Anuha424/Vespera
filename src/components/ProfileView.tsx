import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  Trash2,
  Save,
  HardDrive,
  Cloud,
  ShieldCheck,
  Check,
  Sparkles,
  User as UserIcon,
  Wifi,
  Camera,
  AlertTriangle,
  Sun,
  Moon,
  Languages,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  AppLanguage,
  AppTheme,
  ConnectionStatus,
  GlassStyle,
  PresenceMode,
  PresenceStatus,
  PublicUser,
  StorageStats,
} from '../types/vespera';
import {
  clearAllDeviceCache,
  deleteVideoBannerBlob,
  getDeviceStorageStats,
  hasActiveVaultKey,
  loadVideoBannerBlob,
  saveVideoBannerBlob,
} from '../lib/cryptoVault';
import { compressAvatarImage } from '../lib/avatarUtils';
import { Avatar, getStatusColorClass, getStatusTextClass } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';
import { useI18n } from '../lib/i18n';

interface ProfileViewProps {
  currentUser: PublicUser;
  theme: AppTheme;
  presenceMode: PresenceMode;
  effectiveStatus: PresenceStatus;
  postsCount: number;
  chatsCount: number;
  connectionStatus: ConnectionStatus;
  firebaseUser: FirebaseUser | null;
  onChangeTheme: (theme: AppTheme) => void;
  onChangeLanguage: (lang: AppLanguage) => void;
  onChangePresenceMode: (mode: PresenceMode) => void;
  onUpdateProfile: (patch: Partial<PublicUser>) => Promise<void>;
  onConnectFirebase: () => Promise<void>;
  onDisconnectFirebase: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

type ProfileSection = 'appearance' | 'storage' | 'connections';

const DEFAULT_BANNER_IMG = '/src/assets/images/vespera_banner_cover_1797527608544.jpg';

const AVATAR_SWATCHES = ['#22D3EE', '#0EA5E9', '#2DD4BF', '#818CF8', '#34D399', '#A78BFA'];

export function ProfileView({
  currentUser,
  theme,
  presenceMode,
  effectiveStatus,
  postsCount,
  chatsCount,
  connectionStatus,
  firebaseUser,
  onChangeTheme,
  onChangeLanguage,
  onChangePresenceMode,
  onUpdateProfile,
  onConnectFirebase,
  onDisconnectFirebase,
  onDeleteAccount,
}: ProfileViewProps) {
  const { language, t, formatStatus, formatPresenceMode } = useI18n();
  const [section, setSection] = useState<ProfileSection>('appearance');
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [bio, setBio] = useState(currentUser.bio);
  const [avatarColor, setAvatarColor] = useState(currentUser.avatarColor || '#22D3EE');
  const [glassStyle, setGlassStyle] = useState<GlassStyle>(currentUser.glassStyle);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [stats, setStats] = useState<StorageStats>({ videoBytes: 0, cacheBytes: 0, totalBytes: 0 });
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [bannerError, setBannerError] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [fbLoading, setFbLoading] = useState(false);
  const [fbError, setFbError] = useState('');
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  function formatBytes(bytes: number): string {
    if (language === 'en') {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
  }

  const glassModes: { id: GlassStyle; title: string; subtitle: string; sample: string }[] = [
    {
      id: 'liquid',
      title: t('glassLiquid'),
      subtitle: t('glassLiquidDesc'),
      sample:
        'bg-gradient-to-br from-sky-200/75 via-white/70 to-sky-100/80 dark:from-cyan-400/22 dark:via-slate-800/60 dark:to-slate-950/75 border-white/80 dark:border-cyan-300/35',
    },
    {
      id: 'frosted',
      title: t('glassFrosted'),
      subtitle: t('glassFrostedDesc'),
      sample:
        'bg-white/90 dark:bg-slate-800/80 border-slate-900/12 dark:border-white/15 backdrop-blur-xl',
    },
    {
      id: 'clear',
      title: t('glassClear'),
      subtitle: t('glassClearDesc'),
      sample:
        'bg-white/35 dark:bg-slate-900/35 border-white/70 dark:border-white/25 backdrop-blur-sm',
    },
  ];

  const presenceChoices: { mode: PresenceMode; dotStatus: PresenceStatus; desc: string }[] = [
    { mode: 'auto', dotStatus: effectiveStatus, desc: t('statusAutoDesc') },
    { mode: 'online', dotStatus: 'online', desc: t('statusOnlineDesc') },
    { mode: 'away', dotStatus: 'away', desc: t('statusAwayDesc') },
    { mode: 'offline', dotStatus: 'offline', desc: t('statusOfflineManualDesc') },
  ];

  useEffect(() => {
    setDisplayName(currentUser.displayName);
    setBio(currentUser.bio);
    setAvatarColor(currentUser.avatarColor || '#22D3EE');
    setGlassStyle(currentUser.glassStyle);
  }, [currentUser]);

  useEffect(() => {
    let activeUrl: string | null = null;
    let mounted = true;
    async function loadMedia() {
      const blob = await loadVideoBannerBlob(currentUser.uid);
      if (mounted && blob) {
        activeUrl = URL.createObjectURL(blob);
        setVideoUrl(activeUrl);
      } else if (mounted) {
        setVideoUrl(null);
      }
      const nextStats = await getDeviceStorageStats(currentUser.uid);
      if (mounted) setStats(nextStats);
    }
    void loadMedia();
    return () => {
      mounted = false;
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [currentUser.uid, currentUser.hasVideoBanner]);

  async function handleVideoChange(e: React.ChangeEvent<HTMLInputElement>) {
    setBannerError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setBannerError(language === 'en' ? 'Choose an MP4 or WebM video.' : 'Выберите видеофайл формата MP4 или WebM.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setBannerError(
        language === 'en'
          ? 'Video banner must be under 25 MB.'
          : 'Для быстрой загрузки видео-баннер не должен превышать 25 МБ.'
      );
      return;
    }
    await saveVideoBannerBlob(currentUser.uid, file);
    await onUpdateProfile({ hasVideoBanner: true });
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setStats(await getDeviceStorageStats(currentUser.uid));
  }

  async function handleRemoveVideo() {
    await deleteVideoBannerBlob(currentUser.uid);
    await onUpdateProfile({ hasVideoBanner: false });
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setStats(await getDeviceStorageStats(currentUser.uid));
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    setAvatarError('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarBusy(true);
    try {
      const compressed = await compressAvatarImage(file);
      await onUpdateProfile({ avatarUrl: compressed });
      setSavedNotice(t('avatarUpdated'));
      setTimeout(() => setSavedNotice(''), 2500);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : t('authFailErr'));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    setAvatarError('');
    setAvatarBusy(true);
    try {
      await onUpdateProfile({ avatarUrl: '' });
      setSavedNotice(t('avatarRemoved'));
      setTimeout(() => setSavedNotice(''), 2500);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    try {
      await onUpdateProfile({
        displayName: displayName.trim() || currentUser.handle,
        bio: bio.trim(),
        avatarColor,
        glassStyle,
      });
      setSavedNotice(t('profileUpdated'));
      setTimeout(() => setSavedNotice(''), 2500);
    } finally {
      setSaving(false);
    }
  }

  async function handlePurgeCache() {
    await clearAllDeviceCache();
    await onUpdateProfile({ hasVideoBanner: false });
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setStats(await getDeviceStorageStats(currentUser.uid));
    setSavedNotice(t('cacheCleared'));
    setTimeout(() => setSavedNotice(''), 2500);
  }

  async function handleFirebaseToggle() {
    setFbError('');
    setFbLoading(true);
    try {
      if (firebaseUser) {
        await onDisconnectFirebase();
      } else {
        await onConnectFirebase();
      }
    } catch (err) {
      setFbError(err instanceof Error ? err.message : t('authFailErr'));
    } finally {
      setFbLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Hero Card with Video Banner + Statistics Strip */}
      <div className="glass-panel rounded-3xl overflow-hidden">
        <div className="relative h-52 sm:h-60 w-full bg-slate-200 dark:bg-[#0E1318] overflow-hidden">
          {videoUrl ? (
            <video
              src={videoUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              src={DEFAULT_BANNER_IMG}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-85"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#ECF4FA] via-[#ECF4FA]/35 dark:from-[#0B0E11] dark:via-[#0B0E11]/45 to-transparent" />

          <div className="absolute top-4 right-4 flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm"
              onChange={handleVideoChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-white/80 dark:bg-black/65 hover:bg-white dark:hover:bg-black/85 border border-slate-900/12 dark:border-white/15 backdrop-blur-md text-xs font-medium text-slate-900 dark:text-white flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-300" />
              <span>{videoUrl ? t('replaceVideo') : t('uploadVideo')}</span>
            </button>
            {videoUrl && (
              <button
                type="button"
                onClick={handleRemoveVideo}
                aria-label={t('removeVideo')}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/80 dark:bg-black/65 hover:bg-red-500/20 border border-slate-900/12 dark:border-white/15 backdrop-blur-md text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-6 pb-6 -mt-12 relative flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="flex items-end gap-4">
            <div className="relative shrink-0">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarChange}
                className="hidden"
              />
              <Avatar
                src={currentUser.avatarUrl}
                name={displayName || currentUser.handle}
                color={avatarColor}
                status={effectiveStatus}
                size="xl"
                className="border-4 border-[#ECF4FA] dark:border-[#0B0E11] shadow-xl"
              />
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => avatarInputRef.current?.click()}
                title={t('uploadPhoto')}
                aria-label={t('uploadPhoto')}
                className="absolute -bottom-1 right-0 min-h-[32px] min-w-[32px] rounded-full bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 disabled:opacity-60 text-white dark:text-slate-950 border-2 border-[#ECF4FA] dark:border-[#0B0E11] flex items-center justify-center shadow-lg cursor-pointer transition-transform active:scale-95"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="pb-1 space-y-1 min-w-0">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white font-display leading-tight truncate">
                {displayName || currentUser.handle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 break-words flex flex-wrap items-center gap-1.5">
                <span className={`font-semibold ${getStatusTextClass(effectiveStatus)}`}>
                  {formatStatus(effectiveStatus)}
                </span>
                <span className="text-slate-400">·</span>
                <span>@{currentUser.handle}</span>
                {bio ? (
                  <>
                    <span className="text-slate-400">·</span>
                    <span>{bio}</span>
                  </>
                ) : null}
              </p>
            </div>
          </div>

          {/* Unboxed Statistics Strip */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-300 pb-1">
            <div>
              <span className="text-slate-500 dark:text-slate-400">{t('statPosts')} </span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                {postsCount}
              </span>
            </div>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <div>
              <span className="text-slate-500 dark:text-slate-400">{t('statChats')} </span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                {chatsCount}
              </span>
            </div>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <div>
              <span className="text-slate-500 dark:text-slate-400">{t('statOnDevice')} </span>
              <span className="font-mono-tabular font-semibold text-sky-700 dark:text-cyan-300">
                {formatBytes(stats.totalBytes)}
              </span>
            </div>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <div>
              <span className="text-slate-500 dark:text-slate-400">{t('statCloud')} </span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {connectionStatus.firebaseConnected ? t('cloudSynced') : t('cloudLocal')}
              </span>
            </div>
          </div>
        </div>

        {(bannerError || avatarError) && (
          <div className="mx-6 mb-5 p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-700 dark:text-red-200">
            {avatarError || bannerError}
          </div>
        )}
      </div>

      {/* Tabbed Settings Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tabs Navigation */}
        <div className="lg:col-span-4 glass-panel rounded-3xl p-3 flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSection('appearance')}
            className={`px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap shrink-0 cursor-pointer text-left ${
              section === 'appearance'
                ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{t('profileTabAppearance')}</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('storage')}
            className={`px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap shrink-0 cursor-pointer text-left ${
              section === 'storage'
                ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <HardDrive className="w-4 h-4 shrink-0" />
            <span>{t('profileTabStorage')}</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('connections')}
            className={`px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap shrink-0 cursor-pointer text-left ${
              section === 'connections'
                ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wifi className="w-4 h-4 shrink-0" />
            <span>{t('profileTabConnections')}</span>
          </button>
        </div>

        {/* Active Panel */}
        <div key={section} className="lg:col-span-8 glass-panel rounded-3xl p-6 animate-vespera-enter">
          {section === 'appearance' && (
            <form onSubmit={handleSaveProfile} className="space-y-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <UserIcon className="w-5 h-5 text-sky-600 dark:text-cyan-300" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                    {t('appearanceHeading')}
                  </h3>
                </div>
                {savedNotice && (
                  <span className="text-xs text-sky-700 dark:text-cyan-300 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    {savedNotice}
                  </span>
                )}
              </div>

              {/* Presence Status Picker (Auto + Online + Away + Offline) */}
              <div className="space-y-2.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('statusLabel')}
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {presenceChoices.map((choice) => {
                    const active = presenceMode === choice.mode;
                    return (
                      <button
                        key={choice.mode}
                        type="button"
                        onClick={() => onChangePresenceMode(choice.mode)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-sky-500/12 dark:bg-cyan-400/16 border-sky-600/50 dark:border-cyan-400/60 ring-1 ring-sky-600/35 dark:ring-cyan-400/40'
                            : 'bg-white/55 dark:bg-white/4 border-slate-900/10 dark:border-white/10 hover:bg-white/80 dark:hover:bg-white/8'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${getStatusColorClass(choice.dotStatus)}`} />
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {formatPresenceMode(choice.mode)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                          {choice.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Theme & Language Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('themePickerLabel')}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onChangeTheme('light')}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                        theme === 'light'
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white/55 dark:bg-white/5 border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Sun className="w-4 h-4" />
                      <span>{t('themeShortLight')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeTheme('dark')}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                        theme === 'dark'
                          ? 'bg-cyan-400 text-slate-950 border-cyan-400'
                          : 'bg-white/55 dark:bg-white/5 border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Moon className="w-4 h-4" />
                      <span>{t('themeShortDark')}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('languageLabel')}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['ru', 'en'] as AppLanguage[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => onChangeLanguage(lang)}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                          language === lang
                            ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 border-sky-600 dark:border-cyan-400'
                            : 'bg-white/55 dark:bg-white/5 border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Languages className="w-4 h-4" />
                        <span>{lang === 'ru' ? 'Русский' : 'English'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Glass Style Picker */}
              <div className="space-y-2.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('glassPickerLabel')}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {glassModes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setGlassStyle(m.id);
                        void onUpdateProfile({ glassStyle: m.id });
                      }}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        m.sample
                      } ${
                        glassStyle === m.id
                          ? 'ring-2 ring-sky-600 dark:ring-cyan-400 border-sky-600/60 dark:border-cyan-400/70'
                          : 'opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {m.title}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-snug">
                        {m.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Avatar Management Row */}
              <div className="p-4 rounded-2xl bg-white/55 dark:bg-black/25 border border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar
                    src={currentUser.avatarUrl}
                    name={displayName || currentUser.handle}
                    color={avatarColor}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {t('profilePhoto')}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {t('profilePhotoHint')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => avatarInputRef.current?.click()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-sky-500/14 dark:bg-cyan-400/18 hover:bg-sky-500/24 dark:hover:bg-cyan-400/30 border border-sky-600/30 dark:border-cyan-400/35 text-xs font-semibold text-sky-800 dark:text-cyan-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {avatarBusy
                        ? t('compressing')
                        : currentUser.avatarUrl
                        ? t('replacePhoto')
                        : t('uploadPhoto')}
                    </span>
                  </button>
                  {currentUser.avatarUrl && (
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => void handleRemoveAvatar()}
                      className="min-h-[38px] px-3 rounded-xl bg-slate-900/6 dark:bg-white/8 hover:bg-red-500/15 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-200 cursor-pointer"
                    >
                      {t('delete')}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('displayNameLabel')}
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={64}
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm glass-input"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('avatarColorLabel')}
                  </span>
                  <div className="flex items-center gap-2.5 pt-1">
                    {AVATAR_SWATCHES.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setAvatarColor(color)}
                        aria-label={color}
                        className={`w-8 h-8 rounded-full transition-transform cursor-pointer ${
                          avatarColor === color
                            ? 'ring-2 ring-slate-900 dark:ring-white scale-110'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prof-bio" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('bioLabel')}
                </label>
                <textarea
                  id="prof-bio"
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder={t('bioPlaceholder')}
                  maxLength={280}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 disabled:opacity-50 text-white dark:text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? t('saving') : t('saveChanges')}</span>
              </button>
            </form>
          )}

          {section === 'storage' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <HardDrive className="w-5 h-5 text-sky-600 dark:text-cyan-300" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                    {t('storageHeading')}
                  </h3>
                </div>
                {savedNotice && (
                  <span className="text-xs text-sky-700 dark:text-cyan-300">{savedNotice}</span>
                )}
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('storageDesc')}
              </p>

              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between py-2.5 border-b border-slate-900/10 dark:border-white/10">
                  <span className="text-slate-600 dark:text-slate-300">{t('storageBannerRow')}</span>
                  <span className="font-mono-tabular text-slate-900 dark:text-white">
                    {formatBytes(stats.videoBytes)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 border-b border-slate-900/10 dark:border-white/10">
                  <span className="text-slate-600 dark:text-slate-300">{t('storageCacheRow')}</span>
                  <span className="font-mono-tabular text-slate-900 dark:text-white">
                    {formatBytes(stats.cacheBytes)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="font-semibold text-slate-900 dark:text-white">{t('storageTotalRow')}</span>
                  <span className="font-mono-tabular font-semibold text-sky-700 dark:text-cyan-300">
                    {formatBytes(stats.totalBytes)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  <span>{videoUrl ? t('updateBannerBtn') : t('pickVideoBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePurgeCache}
                  className="px-4 py-2.5 rounded-xl bg-slate-900/6 dark:bg-white/8 hover:bg-red-500/18 border border-slate-900/10 dark:border-white/12 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  {t('clearCacheBtn')}
                </button>
              </div>
            </div>
          )}

          {section === 'connections' && (
            <div className="space-y-5">
              <div className="flex items-center gap-2.5">
                <Cloud className="w-5 h-5 text-teal-600 dark:text-teal-300" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                  {t('connectionsHeading')}
                </h3>
              </div>

              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between py-2.5 border-b border-slate-900/10 dark:border-white/10">
                  <span className="text-slate-600 dark:text-slate-300">{t('connServerRow')}</span>
                  <span className="text-xs font-medium text-sky-700 dark:text-cyan-300">
                    {connectionStatus.apiOk ? t('connServerOk') : t('connChecking')}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 border-b border-slate-900/10 dark:border-white/10">
                  <span className="text-slate-600 dark:text-slate-300">{t('connWsRow')}</span>
                  <span className="text-xs font-medium text-sky-700 dark:text-cyan-300">
                    {connectionStatus.wsConnected ? t('connWsOk') : t('connWsWait')}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 border-b border-slate-900/10 dark:border-white/10">
                  <span className="text-slate-600 dark:text-slate-300">{t('connVaultRow')}</span>
                  <span className="text-xs font-medium text-sky-700 dark:text-cyan-300">
                    {hasActiveVaultKey() ? t('connVaultOk') : t('connVaultWait')}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-600 dark:text-slate-300">{t('connFirebaseRow')}</span>
                  <span className="text-xs font-medium text-slate-900 dark:text-white">
                    {connectionStatus.firebaseConnected
                      ? connectionStatus.firebaseEmail || t('cloudSynced')
                      : t('connFirebaseReady')}
                  </span>
                </div>
              </div>

              {fbError && (
                <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-700 dark:text-red-200">
                  {fbError}
                </div>
              )}

              <div className="p-4 rounded-2xl bg-white/55 dark:bg-black/30 border border-slate-900/10 dark:border-white/10 space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t('firebaseDesc')}
                </p>
                <button
                  type="button"
                  onClick={handleFirebaseToggle}
                  disabled={fbLoading}
                  className="px-4 py-2.5 rounded-xl bg-sky-500/15 dark:bg-cyan-400/20 hover:bg-sky-500/25 dark:hover:bg-cyan-400/30 border border-sky-600/35 dark:border-cyan-400/45 text-xs font-semibold text-sky-800 dark:text-cyan-200 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {fbLoading
                      ? t('connecting')
                      : firebaseUser
                      ? t('disconnectFirebase')
                      : t('connectFirebase')}
                  </span>
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-white/55 dark:bg-black/30 border border-slate-900/10 dark:border-white/10 space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {t('pwaSectionTitle')}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t('pwaSectionDesc')}
                </p>
                <PWAInstallButton />
              </div>

              <div className="p-4 rounded-2xl bg-red-500/8 border border-red-500/25 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-200">
                  <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-300" />
                  <span>{t('deleteProfileTitle')}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t('deleteProfileDesc')}
                </p>
                {confirmDeleteAccount ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingAccount}
                      onClick={async () => {
                        setDeletingAccount(true);
                        try {
                          await onDeleteAccount();
                        } finally {
                          setDeletingAccount(false);
                        }
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {deletingAccount ? t('deleting') : t('deleteProfileConfirm')}
                    </button>
                    <button
                      type="button"
                      disabled={deletingAccount}
                      onClick={() => setConfirmDeleteAccount(false)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-slate-900/8 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccount(true)}
                    className="min-h-[40px] px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-700 dark:text-red-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('deleteProfileBtn')}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

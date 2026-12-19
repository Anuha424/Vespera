import React, { useState } from 'react';
import { Lock, ShieldCheck, Eye, EyeOff, ArrowRight, Sun, Moon } from 'lucide-react';
import type { AppLanguage, AppTheme, GlassStyle, PublicUser } from '../types/vespera';
import { deriveSessionKey } from '../lib/cryptoVault';
import { useI18n } from '../lib/i18n';

interface AuthGateProps {
  theme: AppTheme;
  glassStyle: GlassStyle;
  onToggleTheme: () => void;
  onSelectGlassPreview: (style: GlassStyle) => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
}

export function AuthGate({
  theme,
  glassStyle,
  onToggleTheme,
  onSelectGlassPreview,
  onAuthenticated,
}: AuthGateProps) {
  const { language, setLanguage, t } = useI18n();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const glassOptions: {
    id: GlassStyle;
    title: string;
    desc: string;
    previewClass: string;
  }[] = [
    {
      id: 'liquid',
      title: t('glassLiquid'),
      desc: t('glassLiquidDesc'),
      previewClass:
        'bg-gradient-to-br from-sky-200/75 via-white/70 to-sky-100/80 dark:from-cyan-300/25 dark:via-slate-800/55 dark:to-slate-950/75 border-white/80 dark:border-white/25 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1.5px_0_rgba(255,255,255,0.34)]',
    },
    {
      id: 'frosted',
      title: t('glassFrosted'),
      desc: t('glassFrostedDesc'),
      previewClass:
        'bg-white/88 dark:bg-slate-800/80 border-slate-900/10 dark:border-white/15 backdrop-blur-xl',
    },
    {
      id: 'clear',
      title: t('glassClear'),
      desc: t('glassClearDesc'),
      previewClass:
        'bg-white/35 dark:bg-slate-900/35 border-white/70 dark:border-white/25 backdrop-blur-sm',
    },
  ];

  function evaluatePasswordStrength(pwd: string): { label: string; score: number } {
    if (!pwd) return { label: t('pwdMin'), score: 0 };
    let score = 1;
    if (pwd.length >= 8) score++;
    if (/[A-Z]/.test(pwd) && /[0-9]/.test(pwd)) score++;
    if (pwd.length >= 12 || /[^a-zA-Z0-9]/.test(pwd)) score++;
    if (score <= 1) return { label: t('pwdBasic'), score: 1 };
    if (score === 2) return { label: t('pwdGood'), score: 2 };
    if (score === 3) return { label: t('pwdStrong'), score: 3 };
    return { label: t('pwdMax'), score: 4 };
  }

  const strength = evaluatePasswordStrength(password);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const cleanHandle = handle.trim().replace(/^@/, '');
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanHandle)) {
      setError(t('authHandleErr'));
      return;
    }
    if (password.length < 6) {
      setError(t('authPwdErr'));
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        mode === 'register'
          ? {
              handle: cleanHandle,
              displayName: displayName.trim() || cleanHandle,
              password,
              glassStyle,
              theme,
              language,
            }
          : { handle: cleanHandle, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { token?: string; user?: PublicUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || t('authFailErr'));
        setLoading(false);
        return;
      }

      await deriveSessionKey(password, data.user.handle);
      onAuthenticated(data.token, data.user);
    } catch {
      setError(t('authConnErr'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center px-4 py-8 overflow-hidden">
      {/* Top-right compact theme & RU/EN controls */}
      <div className="w-full max-w-5xl flex items-center justify-end gap-2 mb-4 relative z-20">
        <div className="inline-flex items-center p-1 rounded-xl glass-panel gap-1">
          {(['ru', 'en'] as AppLanguage[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLanguage(lang)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold uppercase transition-colors cursor-pointer ${
                language === lang
                  ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? t('themeLight') : t('themeDark')}
          title={theme === 'dark' ? t('themeLight') : t('themeDark')}
          className="h-9 px-3 rounded-xl glass-panel flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-cyan-300 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-sky-600" />}
          <span className="hidden sm:inline">
            {theme === 'dark' ? t('themeShortLight') : t('themeShortDark')}
          </span>
        </button>
      </div>

      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch relative z-10 animate-vespera-enter">
        {/* Left editorial showcase */}
        <div className="lg:col-span-6 glass-panel rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-8 relative overflow-hidden">
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-display">
                {t('appName')}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                AES-256 · Go .exe
              </span>
            </div>

            <div className="space-y-3 pt-2">
              <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white leading-tight tracking-tight">
                {t('authTagline')}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
                {t('authSubtitle')}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-300">
              <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{t('authSecurityTitle')}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
                  {t('authSecurityDesc')}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-300">
              <Lock className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{t('authLightTitle')}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
                  {t('authLightDesc')}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right auth & glass style selection */}
        <div className="lg:col-span-6 glass-panel-elevated rounded-3xl p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/6 dark:bg-black/35 border border-slate-900/10 dark:border-white/10 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'register'
                  ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t('authRegisterTab')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'login'
                  ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t('authLoginTab')}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="auth-handle" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('authHandleLabel')}
              </label>
              <input
                id="auth-handle"
                type="text"
                autoComplete="username"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder={t('authHandlePlaceholder')}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input"
                required
              />
            </div>

            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-display" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('authDisplayLabel')}
                </label>
                <input
                  id="auth-display"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t('authDisplayPlaceholder')}
                  maxLength={64}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('authPasswordLabel')}
                </label>
                {mode === 'register' && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {strength.label}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('authPasswordPlaceholder')}
                  className="w-full px-3.5 py-2.5 pr-11 rounded-xl text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 glass-input"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t('authHidePassword') : t('authShowPassword')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {mode === 'register' && (
                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {[1, 2, 3, 4].map((lvl) => (
                    <div
                      key={lvl}
                      className={`h-1 rounded-full transition-colors ${
                        strength.score >= lvl ? 'bg-sky-600 dark:bg-cyan-400' : 'bg-slate-900/10 dark:bg-white/10'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {mode === 'register' && (
              <div className="space-y-2 pt-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('authGlassPick')}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {glassOptions.map((opt) => {
                    const active = glassStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSelectGlassPreview(opt.id)}
                        className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                          opt.previewClass
                        } ${
                          active
                            ? 'ring-2 ring-sky-600 dark:ring-cyan-400 border-sky-600/60 dark:border-cyan-400/70'
                            : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {opt.title}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug mt-1">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-700 dark:text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="liquid-btn w-full mt-2 py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 disabled:opacity-60 text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-[0_8px_24px_-8px_rgba(2,132,199,0.5)] dark:shadow-[0_8px_28px_-8px_rgba(34,211,238,0.65)]"
            >
              <span>
                {loading
                  ? t('authLoadingBtn')
                  : mode === 'register'
                  ? t('authCreateBtn')
                  : t('authLoginBtn')}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

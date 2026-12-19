import React, { useEffect, useState } from 'react';
import { Download, Terminal, Server, Copy, Check, Users } from 'lucide-react';
import { useI18n } from '../lib/i18n';

const FILE_LABELS: { name: string; ru: string; en: string }[] = [
  { name: 'main.go', ru: 'Go сервер (main.go)', en: 'Go server (main.go)' },
  { name: 'go.mod', ru: 'Зависимости (go.mod)', en: 'Modules (go.mod)' },
  { name: 'build-exe.bat', ru: 'Сборка .exe (Windows)', en: 'Build .exe (Windows)' },
  { name: 'build-exe.sh', ru: 'Сборка .exe (Linux/macOS)', en: 'Build .exe (Linux/macOS)' },
  { name: 'Dockerfile', ru: 'Docker для Koyeb', en: 'Dockerfile for Koyeb' },
  { name: 'koyeb.yaml', ru: 'Конфиг Koyeb', en: 'Koyeb config' },
];

export function DesktopKitView() {
  const { language, t } = useI18n();
  const [files, setFiles] = useState<Record<string, string>>({});
  const [activeFile, setActiveFile] = useState('main.go');
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    fetch('/api/go-kit')
      .then((r) => r.json())
      .then((data: { files?: Record<string, string> }) => {
        if (data.files) setFiles(data.files);
      })
      .catch(() => {});
  }, []);

  function downloadFile(filename: string, content: string) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function downloadAllFiles() {
    for (const [name, content] of Object.entries(files)) {
      downloadFile(name, content);
    }
  }

  async function copyCurrent() {
    const text = files[activeFile] || '';
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function copyAppUrl() {
    await navigator.clipboard.writeText(window.location.origin);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      {/* Quick Start with Friends */}
      <div className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-sky-600 dark:text-cyan-300" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
              {t('goQuickStartTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={copyAppUrl}
            className="liquid-btn px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{linkCopied ? t('linkCopied') : t('copyFriendsLink')}</span>
          </button>
        </div>

        <ol className="text-sm text-slate-600 dark:text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
          <li>{t('goStep1')}</li>
          <li>{t('goStep2')}</li>
          <li>{t('goStep3')}</li>
        </ol>
      </div>

      {/* Build .exe + Deploy Koyeb */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-5 h-5 text-sky-600 dark:text-cyan-300" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
              {t('goBuildTitle')}
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {language === 'en'
              ? 'Install Node.js 20+ and Go 1.23+, place the kit files in go-server/, then run build-exe.bat. The server embeds the UI into a single ~12–15 MB Vespera.exe listening on port 3000.'
              : 'Установите Node.js 20+ и Go 1.23+, поместите файлы в папку go-server/ и запустите build-exe.bat. Интерфейс вошьётся внутрь Vespera.exe (~12–15 МБ) на порту 3000.'}
          </p>
          <div className="p-3.5 rounded-2xl bg-slate-900 text-slate-100 border border-slate-800 dark:bg-black/50 dark:border-white/10 font-mono-tabular text-xs space-y-1 overflow-x-auto">
            <div>npm run build</div>
            <div>xcopy /e /i /y dist go-server\dist</div>
            <div>cd go-server &amp;&amp; set CGO_ENABLED=0 &amp;&amp; set GOOS=windows &amp;&amp; set GOARCH=amd64</div>
            <div className="text-cyan-300">go build -ldflags="-s -w" -o ..\Vespera.exe .</div>
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Server className="w-5 h-5 text-teal-600 dark:text-teal-300" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
              {t('goKoyebTitle')}
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {language === 'en'
              ? 'Deploy on Koyeb Free tier (512 MB RAM, HTTPS, WebSocket) via Dockerfile path go-server/Dockerfile. Set VESPERA_SESSION_SECRET and port 3000.'
              : 'Разверните на бесплатном тарифе Koyeb (512 МБ RAM, HTTPS, WebSocket) через Dockerfile по пути go-server/Dockerfile. Укажите переменную VESPERA_SESSION_SECRET и порт 3000.'}
          </p>
          {Object.keys(files).length > 0 && (
            <button
              type="button"
              onClick={downloadAllFiles}
              className="liquid-btn px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 font-semibold text-xs flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{t('goDownloadAll')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Go Kit Source Viewer */}
      <div className="glass-panel rounded-3xl overflow-hidden">
        <div className="p-4 border-b border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {FILE_LABELS.map((f) => (
              <button
                key={f.name}
                type="button"
                onClick={() => setActiveFile(f.name)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFile === f.name
                    ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10'
                }`}
              >
                {language === 'en' ? f.en : f.ru}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={copyCurrent}
              className="px-3 py-1.5 rounded-lg bg-slate-900/8 dark:bg-white/10 hover:bg-slate-900/14 dark:hover:bg-white/15 text-xs text-slate-900 dark:text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t('copied') : t('copy')}</span>
            </button>
            {files[activeFile] && (
              <button
                type="button"
                onClick={() => downloadFile(activeFile, files[activeFile])}
                className="px-3 py-1.5 rounded-lg bg-sky-500/15 dark:bg-cyan-400/20 hover:bg-sky-500/25 dark:hover:bg-cyan-400/30 border border-sky-600/35 dark:border-cyan-400/40 text-xs text-sky-800 dark:text-cyan-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('goDownloadOne')} {activeFile}</span>
              </button>
            )}
          </div>
        </div>

        <pre className="p-5 text-xs font-mono-tabular text-slate-100 bg-[#0F172A] dark:bg-black/45 overflow-x-auto max-h-[420px] leading-relaxed">
          {files[activeFile] || t('goLoading')}
        </pre>
      </div>
    </div>
  );
}

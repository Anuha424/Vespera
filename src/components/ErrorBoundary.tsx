import React from 'react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Произошла непредвиденная ошибка интерфейса.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0E11] text-slate-100 flex items-center justify-center p-6">
          <div className="glass-panel max-w-md w-full rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white font-display">
              Сбой отображения интерфейса
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Не удалось обработать данные сессии. Обновите страницу, чтобы восстановить работу.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 font-semibold text-sm hover:bg-cyan-300 transition-colors cursor-pointer"
            >
              Перезагрузить Vespera
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

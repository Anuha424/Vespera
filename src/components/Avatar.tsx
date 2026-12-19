import React, { useState } from 'react';
import type { PresenceStatus } from '../types/vespera';

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface AvatarProps {
  src?: string | null;
  name: string;
  color?: string;
  size?: AvatarSize;
  status?: PresenceStatus;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'w-6 h-6 rounded-full text-[10px]',
  sm: 'w-9 h-9 rounded-full text-xs',
  md: 'w-11 h-11 rounded-full text-sm',
  lg: 'w-12 h-12 rounded-full text-sm',
  xl: 'w-22 h-22 rounded-full text-2xl',
};

const BADGE_SIZES: Record<AvatarSize, string> = {
  xs: 'w-2 h-2 right-0 bottom-0 border',
  sm: 'w-2.5 h-2.5 right-0 bottom-0 border-2',
  md: 'w-3 h-3 right-0 bottom-0 border-2',
  lg: 'w-3.5 h-3.5 right-0 bottom-0 border-2',
  xl: 'w-5 h-5 right-1 bottom-1 border-[3px]',
};

export function getStatusColorClass(status?: PresenceStatus): string {
  if (status === 'online') return 'bg-emerald-500';
  if (status === 'away') return 'bg-amber-500';
  return 'bg-slate-400 dark:bg-slate-500';
}

export function getStatusTextClass(status?: PresenceStatus): string {
  if (status === 'online') return 'text-emerald-600 dark:text-emerald-400';
  if (status === 'away') return 'text-amber-600 dark:text-amber-400';
  return 'text-slate-500 dark:text-slate-400';
}

export function Avatar({
  src,
  name,
  color = '#22D3EE',
  size = 'md',
  status,
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = (name || 'VS').trim().slice(0, 2).toUpperCase() || 'VS';
  const showImage = Boolean(
    src && !failed && (src.startsWith('data:image/') || src.startsWith('https://'))
  );

  const core = showImage ? (
    <img
      src={src!}
      alt={name}
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} object-cover shrink-0 bg-slate-200 dark:bg-slate-900 select-none ${className}`}
    />
  ) : (
    <div
      className={`${SIZE_CLASSES[size]} flex items-center justify-center font-bold text-slate-950 shrink-0 select-none ${className}`}
      style={{ backgroundColor: color || '#22D3EE' }}
    >
      {initials}
    </div>
  );

  if (!status) {
    return core;
  }

  return (
    <div className="relative inline-flex shrink-0">
      {core}
      <span
        aria-hidden="true"
        className={`absolute rounded-full border-white dark:border-[#0B0E11] ${BADGE_SIZES[size]} ${getStatusColorClass(status)}`}
      />
    </div>
  );
}

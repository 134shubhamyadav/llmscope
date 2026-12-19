import React from 'react';
import { Info, AlertTriangle, ShieldCheck, AlertOctagon } from 'lucide-react';

export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-1">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-[#F3F4F8] leading-snug">
            {title}
          </h2>
          {meta && <div className="text-xs font-mono text-[#9BA3B5]">{meta}</div>}
        </div>
        {description && (
          <p className="text-[13px] text-[#9BA3B5] leading-relaxed max-w-3xl">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Panel({
  children,
  className = '',
  padded = false,
}: {
  children: React.ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section
      className={`bg-[#11131B] border border-white/[0.08] rounded-[10px] ${
        padded ? 'p-5' : 'overflow-hidden'
      } ${className}`}
    >
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  description,
  right,
  className = '',
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`px-5 py-3.5 border-b border-white/[0.075] bg-[#0D0F16]/80 flex flex-wrap items-center justify-between gap-3 ${className}`}
    >
      <div className="min-w-0">
        <h3 className="text-[13px] font-semibold text-[#F3F4F8] tracking-[-0.01em]">{title}</h3>
        {description && <p className="text-xs text-[#9BA3B5] mt-0.5">{description}</p>}
      </div>
      {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
    </div>
  );
}

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

const NOTICE_STYLES: Record<NoticeTone, { bg: string; iconColor: string; Icon: typeof Info }> = {
  info: {
    bg: 'bg-[#11131B] border-white/[0.08] text-[#C8CFDE]',
    iconColor: 'text-[#38BDF8]',
    Icon: Info,
  },
  success: {
    bg: 'bg-[#0C1914] border-[#22C55E]/25 text-[#D1FAE5]',
    iconColor: 'text-[#22C55E]',
    Icon: ShieldCheck,
  },
  warning: {
    bg: 'bg-[#19150C] border-[#F59E0B]/25 text-[#FDE68A]',
    iconColor: 'text-[#F59E0B]',
    Icon: AlertTriangle,
  },
  danger: {
    bg: 'bg-[#1A0E12] border-[#EF4444]/35 text-[#FECACA]',
    iconColor: 'text-[#EF4444]',
    Icon: AlertOctagon,
  },
};

export function NoticeBanner({
  tone = 'info',
  title,
  children,
  actions,
}: {
  tone?: NoticeTone;
  title?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const style = NOTICE_STYLES[tone];
  const Icon = style.Icon;

  return (
    <div
      className={`border rounded-[9px] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs ${style.bg}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.iconColor}`} aria-hidden="true" />
        <div className="space-y-0.5 min-w-0 leading-relaxed">
          {title && <div className="font-semibold text-[#F3F4F8]">{title}</div>}
          <div className="text-[#C4CBD9]">{children}</div>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center flex flex-col items-center justify-center gap-3">
      {Icon && (
        <div className="w-10 h-10 rounded-[9px] bg-[#171A24] border border-white/[0.08] flex items-center justify-center text-[#9BA3B5]">
          <Icon className="w-4 h-4" />
        </div>
      )}
      <div className="space-y-1 max-w-md">
        <div className="text-sm font-medium text-[#F3F4F8]">{title}</div>
        {description && <p className="text-xs text-[#9BA3B5] leading-relaxed">{description}</p>}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-[8px] bg-white/[0.045] animate-pulse ${className}`}
    />
  );
}

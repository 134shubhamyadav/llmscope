import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'warning' | 'success';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  iconOnly?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#7C6FF7] hover:bg-[#6B5CE7] text-white border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]',
  secondary:
    'bg-[#171A24] hover:bg-[#1E2230] text-[#E6E9F2] border border-white/[0.09] hover:border-white/[0.15]',
  ghost:
    'bg-transparent hover:bg-white/[0.05] text-[#9BA3B5] hover:text-[#F3F4F8] border border-transparent',
  danger:
    'bg-[#EF4444]/15 hover:bg-[#EF4444]/25 text-[#FCA5A5] border border-[#EF4444]/30',
  warning:
    'bg-[#F59E0B] hover:bg-[#D97706] text-[#090A0F] font-semibold border border-[#F59E0B]/40',
  success:
    'bg-[#22C55E] hover:bg-[#16A34A] text-[#090A0F] font-semibold border border-[#22C55E]/40',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] gap-1.5 rounded-[6px]',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-[6px]',
  md: 'h-9 px-3.5 text-xs gap-2 rounded-[7px]',
};

const ICON_ONLY_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 w-7 p-0 rounded-[6px]',
  sm: 'h-8 w-8 p-0 rounded-[6px]',
  md: 'h-9 w-9 p-0 rounded-[7px]',
};

export function Button({
  variant = 'secondary',
  size = 'sm',
  loading = false,
  iconOnly = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 ease-out active:scale-[0.985] disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap shrink-0 select-none ${
        VARIANT_CLASSES[variant]
      } ${iconOnly ? ICON_ONLY_CLASSES[size] : SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

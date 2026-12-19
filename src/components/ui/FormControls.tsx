import React from 'react';
import { motion } from 'motion/react';
import { Search, X } from 'lucide-react';
import { SPRING_INDICATOR } from './tokens';

const BASE_FIELD =
  'bg-[#0B0D13] border border-white/[0.09] hover:border-white/[0.15] focus:border-[#7C6FF7] focus:outline-none rounded-[7px] text-[#F3F4F8] placeholder:text-[#687185] transition-colors duration-150';

export function Input({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`h-9 px-3 text-xs ${BASE_FIELD} ${className}`} {...props} />;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search
        className="w-3.5 h-3.5 text-[#687185] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full h-8 pl-8 pr-7 text-xs ${BASE_FIELD}`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#687185] hover:text-[#F3F4F8] p-0.5 rounded"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

export function Select({
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`h-8 px-2.5 text-xs ${BASE_FIELD} ${className}`} {...props}>
      {children}
    </select>
  );
}

export function Textarea({
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`p-3 text-xs leading-relaxed ${BASE_FIELD} ${className}`} {...props} />;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className = '',
  size = 'sm',
}: {
  options: Array<{ value: T; label: React.ReactNode }>;
  value: T;
  onChange: (val: T) => void;
  layoutId: string;
  className?: string;
  size?: 'xs' | 'sm';
}) {
  return (
    <div
      role="tablist"
      className={`inline-flex items-center p-0.5 bg-[#0B0D13] border border-white/[0.08] rounded-[7px] ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 font-medium transition-colors whitespace-nowrap shrink-0 ${
              size === 'xs' ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
            } ${active ? 'text-[#F3F4F8]' : 'text-[#9BA3B5] hover:text-[#E2E6F0]'}`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_INDICATOR}
                className="absolute inset-0 -z-10 bg-[#1B1F2E] border border-white/[0.08] rounded-[5px]"
              />
            )}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
  layoutId,
}: {
  tabs: Array<{
    id: T;
    label: string;
    icon?: React.ComponentType<{ className?: string }>;
    alert?: boolean;
  }>;
  value: T;
  onChange: (id: T) => void;
  layoutId: string;
}) {
  return (
    <div
      role="tablist"
      className="flex items-center gap-1 border-b border-white/[0.08] overflow-x-auto no-scrollbar"
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`relative px-3.5 py-2.5 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              active ? 'text-[#F3F4F8]' : 'text-[#9BA3B5] hover:text-[#E2E6F0]'
            }`}
          >
            {Icon && (
              <Icon
                className={`w-3.5 h-3.5 ${active ? 'text-[#7C6FF7]' : 'text-[#687185]'}`}
              />
            )}
            <span>{tab.label}</span>
            {tab.alert && (
              <span className="font-mono text-[11px] font-bold text-[#EF4444]">!</span>
            )}
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_INDICATOR}
                className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#7C6FF7]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

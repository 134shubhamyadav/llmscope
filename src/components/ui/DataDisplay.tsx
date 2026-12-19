import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

export function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  itemLabel = 'items',
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  itemLabel?: string;
  onPageChange: (page: number) => void;
}) {
  if (totalItems <= pageSize) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);

  return (
    <div className="px-4 py-2.5 bg-[#0D0F16] border-t border-white/[0.075] flex flex-wrap items-center justify-between gap-3 text-xs text-[#9BA3B5]">
      <span className="font-mono tabular-nums">
        Showing {start}–{end} of {totalItems} {itemLabel}
      </span>
      <div className="flex items-center gap-2">
        <Button
          size="xs"
          variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </Button>
        <span className="font-mono tabular-nums text-[#E2E6F0] px-1">
          {page} / {totalPages}
        </span>
        <Button
          size="xs"
          variant="secondary"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 font-mono text-[10px] font-medium text-[#9BA3B5] bg-[#171A24] border border-white/[0.1] rounded-[4px]">
      {children}
    </kbd>
  );
}

import React, { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../lib/utils';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  enableSlashShortcut?: boolean;
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search by project or ID...',
  enableSlashShortcut = true,
  className,
}: SearchInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!enableSlashShortcut) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      e.preventDefault();
      inputRef.current?.focus();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enableSlashShortcut]);

  return (
    <div className={cn('relative w-full', className)}>
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#85858D]"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="flex h-10 w-full rounded-[8px] border border-[#292929] bg-[#111111] pl-10 pr-10 text-sm text-[#FAFAFA] placeholder:text-[#85858D] transition-colors duration-150 hover:border-[#404040] focus-visible:outline-none focus-visible:border-[#3B82F6] focus-visible:ring-2 focus-visible:ring-[#3B82F6]/25"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          title="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : (
        enableSlashShortcut && (
          <kbd
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-5 min-w-[20px] items-center justify-center rounded-[5px] border border-[#292929] bg-[#171717] px-1.5 font-mono text-[11px] text-[#85858D]"
          >
            /
          </kbd>
        )
      )}
    </div>
  );
}

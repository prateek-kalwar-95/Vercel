import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../lib/utils';

export interface FilterOption<T extends string> {
  value: T;
  label: string;
}

interface FilterDropdownProps<T extends string> {
  value: T;
  options: FilterOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function FilterDropdown<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
}: FilterDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={cn('relative inline-block', className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-10 w-full items-center justify-between gap-3 rounded-[8px] border border-[#292929] bg-[#111111] px-3.5 text-[13px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:border-[#404040] hover:bg-[#171717] focus-visible:outline-none focus-visible:border-[#3B82F6] focus-visible:ring-2 focus-visible:ring-[#3B82F6]/25 whitespace-nowrap"
      >
        <span>{selected?.label}</span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 text-[#85858D] transition-transform duration-150 shrink-0',
            open && 'rotate-180'
          )}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute right-0 z-40 mt-1.5 min-w-[170px] w-full rounded-[8px] border border-[#292929] bg-[#171717] py-1 shadow-xl"
        >
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 px-3 py-2 text-[13px] text-left transition-colors duration-150',
                  isSelected
                    ? 'text-[#FAFAFA] bg-[#1C1C1C]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#1C1C1C]'
                )}
              >
                <span>{option.label}</span>
                {isSelected && <Check className="h-3.5 w-3.5 text-[#FAFAFA] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

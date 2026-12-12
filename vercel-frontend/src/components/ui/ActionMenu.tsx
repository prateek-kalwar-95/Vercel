import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ActionMenuItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: 'default' | 'danger';
  disabled?: boolean;
  dividerBefore?: boolean;
}

interface ActionMenuProps {
  items: ActionMenuItem[];
  align?: 'left' | 'right';
  triggerLabel?: string;
  buttonVariant?: 'ghost' | 'outline';
}

export function ActionMenu({
  items,
  align = 'right',
  triggerLabel = 'More actions',
  buttonVariant = 'ghost',
}: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div
      ref={containerRef}
      className="relative inline-block text-left"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-label={triggerLabel}
        title={triggerLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={cn(
          'inline-flex items-center justify-center rounded-[8px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]',
          buttonVariant === 'outline'
            ? 'h-9 w-9 border border-[#292929] bg-[#111111] text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#1C1C1C] hover:border-[#404040]'
            : 'h-8 w-8 text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C]'
        )}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            'absolute z-40 mt-1.5 w-52 rounded-[8px] border border-[#292929] bg-[#171717] py-1 shadow-xl focus:outline-none',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {items.map((item, idx) => (
            <React.Fragment key={item.label}>
              {item.dividerBefore && idx > 0 && (
                <div className="my-1 border-t border-[#292929]" role="separator" />
              )}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2.5 px-3 py-2 text-[13px] transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none text-left',
                  item.variant === 'danger'
                    ? 'text-[#F87171] hover:bg-[#F87171]/10'
                    : 'text-[#FAFAFA] hover:bg-[#1C1C1C]'
                )}
              >
                <span>{item.label}</span>
                {item.icon && (
                  <span
                    className={cn(
                      'shrink-0',
                      item.variant === 'danger' ? 'text-[#F87171]' : 'text-[#A1A1AA]'
                    )}
                  >
                    {item.icon}
                  </span>
                )}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

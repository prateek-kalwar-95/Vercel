import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', isLoading, children, disabled, ...props }, ref) => {
    const variants = {
      primary:
        'bg-[#FAFAFA] text-[#0A0A0A] hover:bg-[#E4E4E7] border border-transparent',
      secondary:
        'bg-[#171717] text-[#FAFAFA] hover:bg-[#1C1C1C] border border-[#292929] hover:border-[#404040]',
      ghost:
        'bg-transparent text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#1C1C1C]',
      outline:
        'bg-[#111111] border border-[#292929] text-[#FAFAFA] hover:bg-[#1C1C1C] hover:border-[#404040]',
      danger:
        'bg-[#F87171]/10 text-[#F87171] border border-[#F87171]/30 hover:bg-[#F87171]/20',
    };

    const sizes = {
      sm: 'h-8 px-3 text-[13px]',
      md: 'h-9 px-3.5 text-[13px]',
      lg: 'h-10 px-4 text-sm',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(
          'inline-flex items-center justify-center rounded-[8px] font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0A0A] disabled:pointer-events-none disabled:opacity-45 select-none',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {isLoading && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin shrink-0" />}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

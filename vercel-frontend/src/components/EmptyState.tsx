import React from 'react';
import { Button } from './ui/Button';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center rounded-[10px] border border-[#292929] bg-[#111111]/40 px-6 py-14">
      <div className="h-10 w-10 rounded-[8px] border border-[#292929] bg-[#171717] flex items-center justify-center text-[#A1A1AA] mb-4">
        {icon}
      </div>
      <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#FAFAFA]">
        {title}
      </h3>
      <p className="text-[13px] text-[#85858D] mt-1.5 max-w-sm leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button onClick={onAction} variant="primary" className="mt-5">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

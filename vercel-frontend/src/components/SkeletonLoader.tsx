import React from 'react';
import { cn } from '../lib/utils';

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('animate-pulse rounded-[6px] bg-[#171717]', className)}
      {...props}
    />
  );
}

export function DeploymentTableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="w-full" aria-busy="true" aria-label="Loading deployments">
      <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_minmax(110px,1fr)_minmax(110px,1fr)_minmax(140px,1.1fr)_48px] items-center px-3 py-3 border-b border-[#292929] text-[13px] text-[#85858D]">
        <span>Project</span>
        <span>Status</span>
        <span>Deployment ID</span>
        <span>Deployed</span>
        <span />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="grid grid-cols-1 md:grid-cols-[minmax(0,2.2fr)_minmax(110px,1fr)_minmax(110px,1fr)_minmax(140px,1.1fr)_48px] items-center gap-3 md:gap-4 px-3 py-5 min-h-[84px] border-b border-[#292929]"
        >
          <div className="flex items-center gap-3.5">
            <Skeleton className="h-9 w-9 rounded-[8px] shrink-0" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-24" />
          <div className="flex justify-end">
            <Skeleton className="h-6 w-6 rounded-[6px]" />
          </div>
        </div>
      ))}
    </div>
  );
}

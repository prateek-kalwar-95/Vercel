import React from 'react';
import { DeploymentStatus as DeploymentStatusType } from '../store/useStore';
import { cn } from '../lib/utils';

interface DeploymentStatusProps {
  status: DeploymentStatusType;
  className?: string;
}

const STATUS_META: Record<
  DeploymentStatusType,
  { label: string; dotClass: string; textClass: string; pulse?: boolean }
> = {
  LIVE: {
    label: 'Live',
    dotClass: 'bg-[#4ADE80]',
    textClass: 'text-[#4ADE80]',
  },
  FAILED: {
    label: 'Failed',
    dotClass: 'bg-[#F87171]',
    textClass: 'text-[#F87171]',
  },
  BUILDING: {
    label: 'Building',
    dotClass: 'bg-[#FBBF24]',
    textClass: 'text-[#FBBF24]',
    pulse: true,
  },
  DEPLOYING: {
    label: 'Deploying',
    dotClass: 'bg-[#FBBF24]',
    textClass: 'text-[#FBBF24]',
    pulse: true,
  },
  UPLOADING: {
    label: 'Uploading',
    dotClass: 'bg-[#FBBF24]',
    textClass: 'text-[#FBBF24]',
    pulse: true,
  },
  CLONING: {
    label: 'Cloning',
    dotClass: 'bg-[#FBBF24]',
    textClass: 'text-[#FBBF24]',
    pulse: true,
  },
  QUEUED: {
    label: 'Queued',
    dotClass: 'bg-[#A1A1AA]',
    textClass: 'text-[#A1A1AA]',
  },
};

export function DeploymentStatus({ status, className }: DeploymentStatusProps) {
  const meta = STATUS_META[status] || STATUS_META.QUEUED;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 text-[13px] font-medium whitespace-nowrap',
        meta.textClass,
        className
      )}
    >
      <span
        className={cn(
          'h-2 w-2 rounded-full shrink-0',
          meta.dotClass,
          meta.pulse && 'animate-pulse'
        )}
        aria-hidden="true"
      />
      <span>{meta.label}</span>
    </span>
  );
}

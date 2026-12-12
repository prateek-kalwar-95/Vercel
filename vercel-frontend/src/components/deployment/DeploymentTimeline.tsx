import React from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { DeploymentStatus } from '../../store/useStore';
import { cn } from '../../lib/utils';

interface StageDef {
  status: DeploymentStatus;
  label: string;
}

const STAGES: StageDef[] = [
  { status: 'CLONING', label: 'Clone repository' },
  { status: 'UPLOADING', label: 'Upload to S3' },
  { status: 'QUEUED', label: 'Queue build' },
  { status: 'BUILDING', label: 'Build project' },
  { status: 'DEPLOYING', label: 'Deploy to edge' },
  { status: 'LIVE', label: 'Live' },
];

const STAGE_INDEX: Record<DeploymentStatus, number> = {
  CLONING: 0,
  UPLOADING: 1,
  QUEUED: 2,
  BUILDING: 3,
  DEPLOYING: 4,
  LIVE: 5,
  FAILED: -1,
};

function inferFailedIndex(logs: string[], lastActiveStatus?: DeploymentStatus | null): number {
  if (lastActiveStatus && STAGE_INDEX[lastActiveStatus] >= 0) {
    return STAGE_INDEX[lastActiveStatus];
  }
  const joined = logs.join('\n').toLowerCase();
  if (joined.includes('uploading static artifacts') || joined.includes('build succeeded')) return 4;
  if (joined.includes('starting build') || joined.includes('running "npm install')) return 3;
  if (joined.includes('queued for build')) return 2;
  if (joined.includes('uploading') && joined.includes('source files')) return 1;
  return 0;
}

interface DeploymentTimelineProps {
  status: DeploymentStatus;
  logs: string[];
  lastActiveStatus?: DeploymentStatus | null;
}

export function DeploymentTimeline({
  status,
  logs,
  lastActiveStatus,
}: DeploymentTimelineProps) {
  const isFailed = status === 'FAILED';
  const isLive = status === 'LIVE';
  const activeIndex = isFailed
    ? inferFailedIndex(logs, lastActiveStatus)
    : STAGE_INDEX[status];

  return (
    <div className="space-y-4">
      <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
        Deployment stages
      </h2>

      <ol className="relative space-y-0">
        {STAGES.map((stage, index) => {
          const isLast = index === STAGES.length - 1;
          const isCompleted = isLive
            ? true
            : isFailed
            ? index < activeIndex
            : index < activeIndex;
          const isCurrent = !isLive && !isFailed && index === activeIndex;
          const isStageFailed = isFailed && index === activeIndex;

          return (
            <li key={stage.status} className="relative flex items-start gap-3.5 pb-6 last:pb-0">
              {/* Connecting vertical line (stops cleanly at the final stage) */}
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute left-[9px] top-5 bottom-0 w-px',
                    isCompleted ? 'bg-[#4ADE80]/35' : 'bg-[#292929]'
                  )}
                />
              )}

              {/* Stage indicator */}
              <div
                className={cn(
                  'relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors duration-150',
                  isCompleted && 'bg-[#4ADE80] text-[#0A0A0A]',
                  isCurrent && 'border border-[#404040] bg-[#111111] text-[#FBBF24]',
                  isStageFailed && 'bg-[#F87171] text-[#0A0A0A]',
                  !isCompleted && !isCurrent && !isStageFailed && 'border border-[#292929] bg-[#0A0A0A]'
                )}
              >
                {isCompleted && <Check className="h-3 w-3 stroke-[2.75]" />}
                {isCurrent && <Loader2 className="h-3 w-3 animate-spin" />}
                {isStageFailed && <X className="h-3 w-3 stroke-[2.75]" />}
              </div>

              {/* Stage label */}
              <div className="min-w-0 pt-0.5">
                <div
                  className={cn(
                    'text-[13px] font-medium leading-tight',
                    isCompleted && 'text-[#FAFAFA]',
                    isCurrent && 'text-[#FAFAFA]',
                    isStageFailed && 'text-[#F87171]',
                    !isCompleted && !isCurrent && !isStageFailed && 'text-[#85858D]'
                  )}
                >
                  {stage.label}
                </div>
                {isCurrent && (
                  <div className="text-[12px] text-[#85858D] mt-0.5">In progress</div>
                )}
                {isStageFailed && (
                  <div className="text-[12px] text-[#F87171]/80 mt-0.5">Failed</div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

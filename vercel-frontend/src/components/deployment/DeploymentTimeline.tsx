import React from 'react';
import { Check, CheckCircle2, Clock, Loader2, Terminal, X, XCircle } from 'lucide-react';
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
  orientation?: 'vertical' | 'horizontal';
  logsExpired?: boolean;
}

export function DeploymentTimeline({
  status,
  logs,
  lastActiveStatus,
  orientation = 'vertical',
  logsExpired = false,
}: DeploymentTimelineProps) {
  const isFailed = status === 'FAILED';
  const isLive = status === 'LIVE';
  const activeIndex = isFailed
    ? inferFailedIndex(logs, lastActiveStatus)
    : STAGE_INDEX[status];

  const completedCount = isLive ? STAGES.length : Math.max(0, activeIndex);

  if (orientation === 'horizontal') {
    return (
      <section
        aria-label="Deployment stages"
        className="rounded-[10px] border border-[#292929] bg-[#0A0A0A] overflow-hidden"
      >
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
            Deployment stages
          </h2>

          {isLive ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4ADE80]/25 bg-[#4ADE80]/10 px-2.5 py-0.5 text-[12px] font-medium text-[#4ADE80]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>6 of 6 completed</span>
            </span>
          ) : isFailed ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F87171]/25 bg-[#F87171]/10 px-2.5 py-0.5 text-[12px] font-medium text-[#F87171]">
              <XCircle className="h-3.5 w-3.5" />
              <span>Failed ({completedCount} of 6 completed)</span>
            </span>
          ) : null}
        </div>

        {/* Desktop horizontal stepper */}
        <ol className="hidden md:grid grid-cols-6 px-5 pt-2 pb-6">
          {STAGES.map((stage, index) => {
            const isFirst = index === 0;
            const isLast = index === STAGES.length - 1;
            const isCompleted = isLive ? true : index < activeIndex;
            const isCurrent = !isLive && !isFailed && index === activeIndex;
            const isStageFailed = isFailed && index === activeIndex;

            const leftTrackComplete = !isFirst && (isLive || index <= activeIndex);
            const rightTrackComplete = !isLast && (isLive || isCompleted);

            return (
              <li key={stage.status} className="relative flex flex-col items-center text-center">
                <div className="relative flex w-full items-center justify-center h-6">
                  {!isFirst && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute left-0 right-1/2 top-1/2 -translate-y-1/2 h-[2px]',
                        leftTrackComplete ? 'bg-[#4ADE80]/55' : 'bg-[#292929]'
                      )}
                    />
                  )}
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute left-1/2 right-0 top-1/2 -translate-y-1/2 h-[2px]',
                        rightTrackComplete ? 'bg-[#4ADE80]/55' : 'bg-[#292929]'
                      )}
                    />
                  )}

                  <div
                    className={cn(
                      'relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors duration-150',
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
                </div>

                <span
                  className={cn(
                    'mt-2.5 px-1 text-[12px] font-medium leading-snug',
                    isCompleted || isCurrent ? 'text-[#FAFAFA]' : isStageFailed ? 'text-[#F87171]' : 'text-[#85858D]'
                  )}
                >
                  {stage.label}
                </span>
              </li>
            );
          })}
        </ol>

        {/* Mobile compact two-column grid */}
        <ol className="grid md:hidden grid-cols-2 gap-x-4 gap-y-3 px-5 pb-5">
          {STAGES.map((stage, index) => {
            const isCompleted = isLive ? true : index < activeIndex;
            const isCurrent = !isLive && !isFailed && index === activeIndex;
            const isStageFailed = isFailed && index === activeIndex;

            return (
              <li key={stage.status} className="flex items-center gap-2.5 min-w-0">
                <div
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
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
                <span
                  className={cn(
                    'text-[12px] font-medium truncate',
                    isCompleted || isCurrent ? 'text-[#FAFAFA]' : isStageFailed ? 'text-[#F87171]' : 'text-[#85858D]'
                  )}
                >
                  {stage.label}
                </span>
              </li>
            );
          })}
        </ol>

        {/* Bottom Build Logs / Logs Expired footer */}
        {logsExpired && (
          <div className="flex flex-wrap items-center gap-3 border-t border-[#292929] bg-[#111111]/60 px-5 py-3">
            <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#FAFAFA]">
              <Terminal className="h-3.5 w-3.5 text-[#85858D]" />
              <span>Build logs</span>
            </div>
            <span className="h-3.5 w-px bg-[#292929]" aria-hidden="true" />
            <div
              title="Build logs are retained in Redis for 24 hours after deployment"
              className="inline-flex items-center gap-1.5 text-[12px] text-[#85858D]"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Logs expired</span>
            </div>
          </div>
        )}
      </section>
    );
  }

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

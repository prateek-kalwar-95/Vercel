import React from 'react';
import {
  ArrowUpCircle,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Layers,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Deployment } from '../../store/useStore';
import { DeploymentStatus } from '../DeploymentStatus';
import { Button } from '../ui/Button';

interface BuildHistoryPanelProps {
  builds: Deployment[];
  currentDeploymentId: string;
  primaryAliasId: string;
  activeBuildId: string | null;
  updatingAliasId: string | null;
  onSelectBuild: (id: string) => void;
  onPromote: (
    deployment: Deployment,
    mode: 'rollback' | 'promote',
    targetAliasId: string
  ) => void;
  onRequestDeleteBuild: (deployment: Deployment) => void;
}

function formatBuildTime(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function BuildHistoryPanel({
  builds,
  currentDeploymentId,
  primaryAliasId,
  activeBuildId,
  updatingAliasId,
  onSelectBuild,
  onPromote,
  onRequestDeleteBuild,
}: BuildHistoryPanelProps) {
  if (builds.length <= 1) {
    return null;
  }

  const activeDeployment = activeBuildId
    ? builds.find((b) => b.id === activeBuildId)
    : undefined;

  return (
    <section
      aria-label="Build history"
      className="rounded-[10px] border border-[#292929] bg-[#0A0A0A] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#292929] bg-[#111111]/60 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#FAFAFA]">
            Build history
          </h2>
          <span className="font-mono text-[11px] rounded-[5px] border border-[#292929] bg-[#171717] px-1.5 py-0.5 text-[#A1A1AA] tabular-nums">
            {builds.length}
          </span>
        </div>

        <p className="text-[12px] text-[#85858D]">
          Pick any live build to inspect, roll back, or promote onto{' '}
          <span className="font-mono text-[#A1A1AA]">{primaryAliasId}</span>
        </p>
      </div>

      <div className="divide-y divide-[#222222]">
        {builds.map((build) => {
          const isBuildLive = build.status === 'LIVE';
          const isCurrent = build.id === currentDeploymentId;
          const isActive = isBuildLive && activeBuildId === build.id;
          const isOlder = Boolean(
            activeDeployment &&
              new Date(build.createdAt).getTime() <
                new Date(activeDeployment.createdAt).getTime()
          );
          const isSwitching = updatingAliasId === build.id;

          return (
            <div
              key={build.id}
              role="button"
              tabIndex={0}
              onClick={() => {
                if (!isCurrent) onSelectBuild(build.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (!isCurrent) onSelectBuild(build.id);
                }
              }}
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 transition-colors ${
                isCurrent
                  ? 'bg-[#141414]/80'
                  : 'hover:bg-[#141414]/60 cursor-pointer'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
                <DeploymentStatus status={build.status} />

                <span className="font-mono text-[13px] font-medium text-[#FAFAFA]">
                  {build.id}
                </span>

                {isActive && (
                  <span className="inline-flex items-center rounded-full border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-2 py-0.5 text-[11px] font-medium text-[#3B82F6]">
                    Production
                  </span>
                )}

                {isCurrent && (
                  <span className="inline-flex items-center rounded-full border border-[#292929] bg-[#1C1C1C] px-2 py-0.5 text-[11px] font-medium text-[#FAFAFA]">
                    Viewing
                  </span>
                )}

                {build.redeployOf ? (
                  <span className="font-mono text-[11px] text-[#85858D]">
                    Redeploy of {build.redeployOf}
                  </span>
                ) : (
                  <span className="text-[11px] text-[#85858D]">Initial deploy</span>
                )}

                {build.branch && (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#85858D]">
                    <GitBranch className="h-3 w-3" />
                    {build.branch}
                  </span>
                )}

                {build.commitHash && (
                  <span
                    title={build.commitMessage || build.commitHash}
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#85858D] max-w-[220px] truncate"
                  >
                    <GitCommitHorizontal className="h-3 w-3 shrink-0" />
                    <span>{build.commitHash}</span>
                  </span>
                )}

                {build.duration && (
                  <span className="font-mono text-[11px] text-[#85858D]">
                    {build.duration}s
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                <span className="text-[12px] text-[#85858D] whitespace-nowrap">
                  {formatBuildTime(build.createdAt)}
                </span>

                {isBuildLive && !isActive && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    isLoading={isSwitching}
                    disabled={Boolean(updatingAliasId)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPromote(
                        build,
                        isOlder ? 'rollback' : 'promote',
                        primaryAliasId
                      );
                    }}
                    className="h-7 px-2.5 text-[12px] gap-1"
                  >
                    {!isSwitching &&
                      (isOlder ? (
                        <RotateCcw className="h-3 w-3" />
                      ) : (
                        <ArrowUpCircle className="h-3 w-3" />
                      ))}
                    <span>{isOlder ? 'Rollback' : 'Promote'}</span>
                  </Button>
                )}

                {build.snapshotUrl && isBuildLive && (
                  <a
                    href={build.snapshotUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title={`Open snapshot ${build.id}`}
                    aria-label={`Open snapshot ${build.id}`}
                    className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestDeleteBuild(build);
                  }}
                  title={`Delete build ${build.id}`}
                  aria-label={`Delete build ${build.id}`}
                  className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#F87171] hover:bg-[#F87171]/10 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

import React, { useMemo, useState } from 'react';
import { ArrowUpCircle, ExternalLink, GitBranch, RotateCcw, Trash2 } from 'lucide-react';
import { Deployment } from '../store/useStore';
import { DeploymentRow } from './DeploymentRow';
import { DeploymentStatus } from './DeploymentStatus';
import { Button } from './ui/Button';

interface DeploymentTableProps {
  deployments: Deployment[];
  allDeployments: Deployment[];
  activeByAlias: Record<string, string>;
  redeployingId: string | null;
  updatingAliasId: string | null;
  onOpen: (id: string) => void;
  onCopyUrl: (url: string) => void;
  onRedeploy: (deployment: Deployment) => void;
  onPromote: (
    deployment: Deployment,
    mode: 'rollback' | 'promote',
    targetAliasId?: string
  ) => void;
  onAssignDomain: (deployment: Deployment) => void;
  onRequestDelete: (deployment: Deployment) => void;
}

interface ProjectGroup {
  key: string;
  builds: Deployment[];
  primary: Deployment;
  primaryAliasId: string;
  activeBuildId: string | null;
}

function getProjectGroupKey(d: Deployment): string {
  const cleanRepo = d.repoUrl.replace(/\.git$/i, '').trim().toLowerCase();
  const cleanDir = (d.rootDir || '').trim().toLowerCase();
  return `${cleanRepo}::${cleanDir}`;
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

export function DeploymentTable({
  deployments,
  allDeployments,
  activeByAlias,
  redeployingId,
  updatingAliasId,
  onOpen,
  onCopyUrl,
  onRedeploy,
  onPromote,
  onAssignDomain,
  onRequestDelete,
}: DeploymentTableProps) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const groups = useMemo<ProjectGroup[]>(() => {
    const groupedMap = new Map<string, Deployment[]>();
    for (const d of deployments) {
      const key = getProjectGroupKey(d);
      const list = groupedMap.get(key);
      if (list) {
        list.push(d);
      } else {
        groupedMap.set(key, [d]);
      }
    }

    const allByProject = new Map<string, Deployment[]>();
    for (const d of allDeployments) {
      const key = getProjectGroupKey(d);
      const list = allByProject.get(key);
      if (list) {
        list.push(d);
      } else {
        allByProject.set(key, [d]);
      }
    }

    const result: ProjectGroup[] = [];
    for (const [key, builds] of Array.from(groupedMap.entries())) {
      const projectAll = allByProject.get(key) || builds;
      // Pick the project's active alias across its builds (prefer newest live alias)
      let primaryAliasId = builds[0].aliasId || builds[0].id;
      let activeBuildId: string | null = activeByAlias[primaryAliasId] || null;

      for (const b of projectAll) {
        const alias = b.aliasId || b.id;
        const mapped = activeByAlias[alias];
        if (mapped && projectAll.some((item) => item.id === mapped && item.status === 'LIVE')) {
          primaryAliasId = alias;
          activeBuildId = mapped;
          break;
        }
      }

      if (!activeBuildId) {
        const newestLive = projectAll.find((b) => b.status === 'LIVE');
        if (newestLive) {
          activeBuildId = newestLive.id;
          primaryAliasId = newestLive.aliasId || newestLive.id;
        }
      }

      const primary =
        (activeBuildId && builds.find((b) => b.id === activeBuildId)) || builds[0];

      result.push({
        key,
        builds,
        primary,
        primaryAliasId,
        activeBuildId,
      });
    }

    return result;
  }, [deployments, allDeployments, activeByAlias]);

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <div className="w-full">
      <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_minmax(130px,1fr)_minmax(145px,1.1fr)_minmax(140px,1fr)_48px] items-center gap-4 px-3 py-3 border-b border-[#292929] text-[13px] font-medium text-[#85858D]">
        <span>Project</span>
        <span>Status</span>
        <span>Deployment ID</span>
        <span>Deployed</span>
        <span className="sr-only">Actions</span>
      </div>

      <div>
        {groups.map((group) => {
          const { primary, builds, primaryAliasId, activeBuildId } = group;
          const isExpanded = Boolean(expandedGroups[group.key]) && builds.length > 1;
          const isPrimaryActive =
            primary.status === 'LIVE' &&
            (activeBuildId ? activeBuildId === primary.id : true);
          const activeDeployment = activeBuildId
            ? allDeployments.find((d) => d.id === activeBuildId)
            : undefined;
          const isPrimaryOlder = Boolean(
            activeDeployment &&
              new Date(primary.createdAt).getTime() <
                new Date(activeDeployment.createdAt).getTime()
          );

          return (
            <div key={group.key}>
              <DeploymentRow
                deployment={primary}
                isActiveProduction={isPrimaryActive}
                isOlderThanActive={isPrimaryOlder}
                isRedeploying={redeployingId === primary.id}
                isUpdatingAlias={updatingAliasId === primary.id}
                buildCount={builds.length}
                isExpanded={isExpanded}
                onToggleExpand={() => toggleGroup(group.key)}
                onOpen={onOpen}
                onCopyUrl={onCopyUrl}
                onRedeploy={onRedeploy}
                onPromote={(d, mode) => onPromote(d, mode, primaryAliasId)}
                onAssignDomain={onAssignDomain}
                onRequestDelete={onRequestDelete}
              />

              {isExpanded && (
                <div className="border-b border-[#292929] bg-[#0D0D0D] px-3 sm:px-5 py-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#85858D]">
                    <span>
                      Build history ({builds.length}) — pick any live build to roll back or promote
                      onto <span className="font-mono text-[#A1A1AA]">{primaryAliasId}</span>
                    </span>
                  </div>

                  <div className="divide-y divide-[#292929] rounded-[8px] border border-[#292929] bg-[#111111] overflow-hidden">
                    {builds.map((build) => {
                      const isBuildLive = build.status === 'LIVE';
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
                          onClick={() => onOpen(build.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onOpen(build.id);
                            }
                          }}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 hover:bg-[#171717] transition-colors cursor-pointer"
                        >
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                            <DeploymentStatus status={build.status} />

                            <span className="font-mono text-[13px] font-medium text-[#FAFAFA]">
                              {build.id}
                            </span>

                            {isActive && (
                              <span className="inline-flex items-center rounded-full border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-2 py-0.5 text-[11px] font-medium text-[#3B82F6]">
                                Production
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
                                onRequestDelete(build);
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
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

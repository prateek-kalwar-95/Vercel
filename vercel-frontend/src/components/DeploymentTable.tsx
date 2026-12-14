import React, { useMemo } from 'react';
import { getProjectGroupKey, resolveProjectSummary } from '../lib/deploymentApi';
import { Deployment } from '../store/useStore';
import { DeploymentRow } from './DeploymentRow';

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
      const summary = resolveProjectSummary(builds, projectAll, activeByAlias);

      result.push({
        key,
        builds,
        primary: summary.primary,
        primaryAliasId: summary.primaryAliasId,
        activeBuildId: summary.activeBuildId,
      });
    }

    return result;
  }, [deployments, allDeployments, activeByAlias]);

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
            <DeploymentRow
              key={group.key}
              deployment={primary}
              isActiveProduction={isPrimaryActive}
              isOlderThanActive={isPrimaryOlder}
              isRedeploying={redeployingId === primary.id}
              isUpdatingAlias={updatingAliasId === primary.id}
              buildCount={builds.length}
              onOpen={onOpen}
              onCopyUrl={onCopyUrl}
              onRedeploy={onRedeploy}
              onPromote={(d, mode) => onPromote(d, mode, primaryAliasId)}
              onAssignDomain={onAssignDomain}
              onRequestDelete={onRequestDelete}
            />
          );
        })}
      </div>
    </div>
  );
}

import React from 'react';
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
  onPromote: (deployment: Deployment, mode: 'rollback' | 'promote') => void;
  onAssignDomain: (deployment: Deployment) => void;
  onRequestDelete: (deployment: Deployment) => void;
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
        {deployments.map((deployment) => {
          const aliasKey = deployment.aliasId || deployment.id;
          const activeId = activeByAlias[aliasKey] || aliasKey;
          const isActiveProduction =
            deployment.status === 'LIVE' && activeId === deployment.id;
          const activeDeployment = allDeployments.find((d) => d.id === activeId);
          const isOlderThanActive = Boolean(
            activeDeployment &&
              new Date(deployment.createdAt).getTime() <
                new Date(activeDeployment.createdAt).getTime()
          );

          return (
            <DeploymentRow
              key={deployment.id}
              deployment={deployment}
              isActiveProduction={isActiveProduction}
              isOlderThanActive={isOlderThanActive}
              isRedeploying={redeployingId === deployment.id}
              isUpdatingAlias={updatingAliasId === deployment.id}
              onOpen={onOpen}
              onCopyUrl={onCopyUrl}
              onRedeploy={onRedeploy}
              onPromote={onPromote}
              onAssignDomain={onAssignDomain}
              onRequestDelete={onRequestDelete}
            />
          );
        })}
      </div>
    </div>
  );
}

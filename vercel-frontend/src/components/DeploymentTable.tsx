import React from 'react';
import { Deployment } from '../store/useStore';
import { DeploymentRow } from './DeploymentRow';

interface DeploymentTableProps {
  deployments: Deployment[];
  redeployingId: string | null;
  onOpen: (id: string) => void;
  onCopyUrl: (url: string) => void;
  onRedeploy: (deployment: Deployment) => void;
  onRequestDelete: (deployment: Deployment) => void;
}

export function DeploymentTable({
  deployments,
  redeployingId,
  onOpen,
  onCopyUrl,
  onRedeploy,
  onRequestDelete,
}: DeploymentTableProps) {
  return (
    <div className="w-full">
      <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_minmax(115px,1fr)_minmax(115px,1fr)_minmax(150px,1.1fr)_48px] items-center gap-4 px-3 py-3 border-b border-[#292929] text-[13px] font-medium text-[#85858D]">
        <span>Project</span>
        <span>Status</span>
        <span>Deployment ID</span>
        <span>Deployed</span>
        <span className="sr-only">Actions</span>
      </div>

      <div>
        {deployments.map((deployment) => (
          <DeploymentRow
            key={deployment.id}
            deployment={deployment}
            isRedeploying={redeployingId === deployment.id}
            onOpen={onOpen}
            onCopyUrl={onCopyUrl}
            onRedeploy={onRedeploy}
            onRequestDelete={onRequestDelete}
          />
        ))}
      </div>
    </div>
  );
}

import React from 'react';
import {
  Copy,
  ExternalLink,
  Eye,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Deployment } from '../store/useStore';
import { ProjectIcon } from './ProjectIcon';
import { DeploymentStatus } from './DeploymentStatus';
import { ActionMenu, ActionMenuItem } from './ui/ActionMenu';

interface DeploymentRowProps {
  deployment: Deployment;
  isRedeploying?: boolean;
  onOpen: (id: string) => void;
  onCopyUrl: (url: string) => void;
  onRedeploy: (deployment: Deployment) => void;
  onRequestDelete: (deployment: Deployment) => void;
}

function formatDeployedDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function DeploymentRow({
  deployment,
  isRedeploying = false,
  onOpen,
  onCopyUrl,
  onRedeploy,
  onRequestDelete,
}: DeploymentRowProps) {
  const isLive = deployment.status === 'LIVE' && Boolean(deployment.url);
  const displayUrl = deployment.url
    ? deployment.url.replace(/^https?:\/\//, '')
    : null;

  const menuItems: ActionMenuItem[] = [
    {
      label: 'View deployment',
      icon: <Eye className="h-3.5 w-3.5" />,
      onClick: () => onOpen(deployment.id),
    },
    ...(isLive && deployment.url
      ? [
          {
            label: 'Visit site',
            icon: <ExternalLink className="h-3.5 w-3.5" />,
            onClick: () => window.open(deployment.url, '_blank', 'noopener,noreferrer'),
          },
          {
            label: 'Copy URL',
            icon: <Copy className="h-3.5 w-3.5" />,
            onClick: () => onCopyUrl(deployment.url!),
          },
        ]
      : []),
    {
      label: isRedeploying ? 'Redeploying...' : 'Redeploy',
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      disabled: isRedeploying,
      onClick: () => onRedeploy(deployment),
    },
    {
      label: 'Delete',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      variant: 'danger' as const,
      onClick: () => onRequestDelete(deployment),
    },
  ];

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen(deployment.id);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(deployment.id)}
      onKeyDown={handleRowKeyDown}
      className="group grid grid-cols-1 md:grid-cols-[minmax(0,2.2fr)_minmax(115px,1fr)_minmax(115px,1fr)_minmax(150px,1.1fr)_48px] items-center gap-3 md:gap-4 px-3 py-4 min-h-[84px] border-b border-[#292929] transition-colors duration-150 hover:bg-[#1C1C1C]/70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3B82F6]"
    >
      {/* Project + URL */}
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <ProjectIcon seed={deployment.repoName || deployment.id} />
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-[#FAFAFA] truncate">
              {deployment.repoName}
            </div>
            {isLive && deployment.url && displayUrl ? (
              <a
                href={deployment.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-[13px] text-[#85858D] hover:text-[#FAFAFA] transition-colors duration-150 max-w-full"
              >
                <span className="truncate">{displayUrl}</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            ) : (
              <div className="mt-0.5 font-mono text-[13px] text-[#85858D] truncate">
                {deployment.status === 'FAILED'
                  ? 'Deployment failed'
                  : 'Waiting for live URL...'}
              </div>
            )}
          </div>
        </div>

        {/* Mobile contextual menu */}
        <div className="md:hidden shrink-0">
          <ActionMenu items={menuItems} />
        </div>
      </div>

      {/* Mobile metadata strip / Desktop columns */}
      <div className="flex flex-wrap items-center justify-between gap-3 pl-[50px] md:pl-0 md:contents">
        <div>
          <DeploymentStatus status={deployment.status} />
        </div>

        <div className="font-mono text-[13px] text-[#A1A1AA] truncate">
          {deployment.id}
        </div>

        <div className="text-[13px] text-[#A1A1AA] whitespace-nowrap">
          {formatDeployedDate(deployment.createdAt)}
        </div>
      </div>

      {/* Desktop contextual menu */}
      <div className="hidden md:flex justify-end">
        <ActionMenu items={menuItems} />
      </div>
    </div>
  );
}

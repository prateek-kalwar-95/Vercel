import React from 'react';
import {
  ArrowUpCircle,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Layers,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { formatRemainingTtl } from '../lib/deploymentApi';
import { Deployment } from '../store/useStore';
import { ProjectIcon } from './ProjectIcon';
import { DeploymentStatus } from './DeploymentStatus';
import { ActionMenu, ActionMenuItem } from './ui/ActionMenu';
import { GitHubIcon } from './ui/GitHubIcon';

interface DeploymentRowProps {
  deployment: Deployment;
  isActiveProduction: boolean;
  isOlderThanActive: boolean;
  isRedeploying?: boolean;
  isUpdatingAlias?: boolean;
  buildCount?: number;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onOpen: (id: string) => void;
  onCopyUrl: (url: string) => void;
  onRedeploy: (deployment: Deployment) => void;
  onPromote: (deployment: Deployment, mode: 'rollback' | 'promote') => void;
  onAssignDomain: (deployment: Deployment) => void;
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
  isActiveProduction,
  isOlderThanActive,
  isRedeploying = false,
  isUpdatingAlias = false,
  buildCount = 1,
  isExpanded = false,
  onToggleExpand,
  onOpen,
  onCopyUrl,
  onRedeploy,
  onPromote,
  onAssignDomain,
  onRequestDelete,
}: DeploymentRowProps) {
  const isLive = deployment.status === 'LIVE' && Boolean(deployment.url);
  const displayUrl = deployment.url
    ? deployment.url.replace(/^https?:\/\//, '')
    : null;
  const canSwitchAlias = isLive && !isActiveProduction;
  const ttlText = formatRemainingTtl(deployment.expiresAt);

  const menuItems: ActionMenuItem[] = [
    ...(canSwitchAlias
      ? [
          ...(isOlderThanActive
            ? [
                {
                  label: isUpdatingAlias ? 'Rolling back...' : 'Instant Rollback',
                  icon: <RotateCcw className="h-3.5 w-3.5" />,
                  disabled: isUpdatingAlias,
                  onClick: () => onPromote(deployment, 'rollback'),
                },
              ]
            : []),
          {
            label: isUpdatingAlias ? 'Promoting...' : 'Promote',
            icon: <ArrowUpCircle className="h-3.5 w-3.5" />,
            disabled: isUpdatingAlias,
            onClick: () => onPromote(deployment, 'promote'),
          },
        ]
      : []),
    {
      label: isRedeploying ? 'Redeploying...' : 'Redeploy',
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      disabled: isRedeploying,
      dividerBefore: canSwitchAlias,
      onClick: () => onRedeploy(deployment),
    },
    {
      label: 'Inspect Deployment',
      icon: <Eye className="h-3.5 w-3.5" />,
      onClick: () => onOpen(deployment.id),
    },
    {
      label: 'View Source',
      icon: <Code2 className="h-3.5 w-3.5" />,
      onClick: () => window.open(deployment.repoUrl, '_blank', 'noopener,noreferrer'),
    },
    ...(isLive && deployment.url
      ? [
          {
            label: 'Copy URL',
            icon: <Copy className="h-3.5 w-3.5" />,
            onClick: () => onCopyUrl(deployment.url!),
          },
          {
            label: 'Assign Domain',
            icon: <Globe className="h-3.5 w-3.5" />,
            onClick: () => onAssignDomain(deployment),
          },
          {
            label: 'Visit',
            icon: <ExternalLink className="h-3.5 w-3.5" />,
            onClick: () =>
              window.open(deployment.url, '_blank', 'noopener,noreferrer'),
          },
        ]
      : []),
    {
      label: 'Delete',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      variant: 'danger' as const,
      dividerBefore: true,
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
      className="group grid grid-cols-1 md:grid-cols-[minmax(0,2.2fr)_minmax(130px,1fr)_minmax(145px,1.1fr)_minmax(140px,1fr)_48px] items-center gap-3 md:gap-4 px-3 py-4 min-h-[84px] border-b border-[#292929] transition-colors duration-150 hover:bg-[#1C1C1C]/70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3B82F6]"
    >
      {/* Project + URL */}
      <div className="flex items-center justify-between gap-3 min-w-0 overflow-hidden">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <ProjectIcon seed={deployment.repoName || deployment.id} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span className="text-[14px] font-medium text-[#FAFAFA] truncate max-w-full">
                {deployment.repoName}
              </span>
              <a
                href={deployment.repoUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                title="Open source code on GitHub"
                aria-label="Open source code on GitHub"
                className="inline-flex items-center justify-center p-1 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors duration-150 shrink-0"
              >
                <GitHubIcon size={14} />
              </a>
              {isActiveProduction && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-2 py-0.5 text-[11px] font-medium text-[#3B82F6] shrink-0">
                  Production
                </span>
              )}
              {buildCount > 1 && onToggleExpand && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleExpand();
                  }}
                  aria-expanded={isExpanded}
                  title={isExpanded ? 'Hide build history' : 'Show all builds & rollback options'}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors shrink-0 ${
                    isExpanded
                      ? 'border-[#FAFAFA]/40 bg-[#1C1C1C] text-[#FAFAFA]'
                      : 'border-[#292929] bg-[#171717] text-[#A1A1AA] hover:border-[#404040] hover:text-[#FAFAFA]'
                  }`}
                >
                  <Layers className="h-2.5 w-2.5" />
                  <span>{buildCount} builds</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform duration-150 ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              )}
              {ttlText && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#292929] bg-[#171717] px-2 py-0.5 text-[11px] font-mono text-[#A1A1AA] shrink-0">
                  <Clock className="h-2.5 w-2.5 text-[#FBBF24]" />
                  {ttlText}
                </span>
              )}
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
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pl-[44px] md:pl-0 md:contents min-w-0">
        <div className="flex items-center gap-2">
          <DeploymentStatus status={deployment.status} />
          {deployment.duration && (
            <span className="font-mono text-[12px] text-[#85858D]">
              {deployment.duration}s
            </span>
          )}
        </div>

        <div className="min-w-0">
          <div className="font-mono text-[13px] text-[#A1A1AA] truncate">
            {deployment.id}
          </div>
          {deployment.redeployOf && (
            <div className="font-mono text-[11px] text-[#85858D] truncate">
              Redeploy of {deployment.redeployOf}
            </div>
          )}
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

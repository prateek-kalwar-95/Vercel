import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpCircle,
  ArrowUpRight,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { formatRemainingTtl } from '../../lib/deploymentApi';
import { useAppNavigation } from '../../context/NavigationContext';
import { Deployment } from '../../store/useStore';
import { DeploymentStatus } from '../DeploymentStatus';
import { Button } from '../ui/Button';
import { ActionMenu, ActionMenuItem } from '../ui/ActionMenu';
import { GitHubIcon } from '../ui/GitHubIcon';
import { ProjectIcon } from '../ProjectIcon';

interface DeploymentHeaderProps {
  deployment: Deployment;
  isActiveProduction: boolean;
  isOlderThanActive: boolean;
  isRedeploying: boolean;
  isUpdatingAlias: boolean;
  onCopyUrl: (url: string) => void;
  onRedeploy: () => void;
  onPromote: (mode: 'rollback' | 'promote') => void;
  onAssignDomain: () => void;
  onRequestDelete: () => void;
}

export function DeploymentHeader({
  deployment,
  isActiveProduction,
  isOlderThanActive,
  isRedeploying,
  isUpdatingAlias,
  onCopyUrl,
  onRedeploy,
  onPromote,
  onAssignDomain,
  onRequestDelete,
}: DeploymentHeaderProps) {
  const { goToDashboard } = useAppNavigation();

  const isLive = deployment.status === 'LIVE' && Boolean(deployment.url);
  const canSwitchAlias = isLive && !isActiveProduction;
  const ttlText = formatRemainingTtl(deployment.expiresAt);

  const handleCopy = () => {
    if (!deployment.url) return;
    onCopyUrl(deployment.url);
  };

  const menuItems: ActionMenuItem[] = [
    ...(canSwitchAlias
      ? [
          ...(isOlderThanActive
            ? [
                {
                  label: isUpdatingAlias ? 'Rolling back...' : 'Instant Rollback',
                  icon: <RotateCcw className="h-3.5 w-3.5" />,
                  disabled: isUpdatingAlias,
                  onClick: () => onPromote('rollback'),
                },
              ]
            : []),
          {
            label: isUpdatingAlias ? 'Promoting...' : 'Promote',
            icon: <ArrowUpCircle className="h-3.5 w-3.5" />,
            disabled: isUpdatingAlias,
            onClick: () => onPromote('promote'),
          },
        ]
      : []),
    {
      label: isRedeploying ? 'Redeploying...' : 'Redeploy',
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      disabled: isRedeploying,
      dividerBefore: canSwitchAlias,
      onClick: onRedeploy,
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
            onClick: handleCopy,
          },
          {
            label: 'Assign Domain',
            icon: <Globe className="h-3.5 w-3.5" />,
            onClick: onAssignDomain,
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
      onClick: onRequestDelete,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px]">
        <Link
          to="/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            goToDashboard();
          }}
          className="text-[#85858D] hover:text-[#FAFAFA] transition-colors duration-150"
        >
          Deployments
        </Link>
        <span className="text-[#85858D]" aria-hidden="true">
          /
        </span>
        <span className="font-mono text-[#A1A1AA]">{deployment.id}</span>
      </nav>

      {/* Main Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <ProjectIcon seed={deployment.repoName} />
            <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.025em] text-[#FAFAFA] leading-tight break-words">
              {deployment.repoName}
            </h1>
            <DeploymentStatus status={deployment.status} />
            {isActiveProduction && (
              <span className="inline-flex items-center rounded-full border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#3B82F6]">
                Production
              </span>
            )}
            {ttlText && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#292929] bg-[#171717] px-2.5 py-0.5 text-[11px] font-mono text-[#A1A1AA]">
                <Clock className="h-3 w-3 text-[#FBBF24]" />
                {deployment.userId ? ttlText : `Guest · ${ttlText}`}
              </span>
            )}
          </div>

          {!isLive && (
            <p className="font-mono text-[13px] text-[#85858D] pl-12">
              {deployment.status === 'FAILED'
                ? 'Deployment failed — inspect build logs below'
                : 'URL will appear once deployment is live'}
            </p>
          )}
        </div>

        {/* Right-aligned actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <a
            href={deployment.repoUrl}
            target="_blank"
            rel="noreferrer"
            title="Open source code on GitHub"
            aria-label="Open source code on GitHub"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#292929] bg-[#111111] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#404040] hover:bg-[#171717] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            <GitHubIcon size={16} />
          </a>

          <Button
            type="button"
            variant="outline"
            onClick={onRedeploy}
            isLoading={isRedeploying}
            className="gap-1.5"
          >
            {!isRedeploying && <RotateCcw className="h-3.5 w-3.5" />}
            <span>Redeploy</span>
          </Button>

          <Button
            type="button"
            variant="primary"
            disabled={!isLive || !deployment.url}
            onClick={() => {
              if (deployment.url) {
                window.open(deployment.url, '_blank', 'noopener,noreferrer');
              }
            }}
            title={isLive ? 'Open live site' : 'Site available once deployment is live'}
            className="gap-1.5"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            <span>Visit site</span>
          </Button>

          <ActionMenu items={menuItems} buttonVariant="outline" />
        </div>
      </div>
    </div>
  );
}

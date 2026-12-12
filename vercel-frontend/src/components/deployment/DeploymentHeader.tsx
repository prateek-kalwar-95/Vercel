import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppNavigation } from '../../context/NavigationContext';
import {
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Deployment } from '../../store/useStore';
import { DeploymentStatus } from '../DeploymentStatus';
import { Button } from '../ui/Button';
import { ActionMenu, ActionMenuItem } from '../ui/ActionMenu';

interface DeploymentHeaderProps {
  deployment: Deployment;
  isRedeploying: boolean;
  onCopyUrl: (url: string) => void;
  onRedeploy: () => void;
  onRequestDelete: () => void;
}

export function DeploymentHeader({
  deployment,
  isRedeploying,
  onCopyUrl,
  onRedeploy,
  onRequestDelete,
}: DeploymentHeaderProps) {
  const [copied, setCopied] = useState(false);
  const { goToDashboard } = useAppNavigation();

  const isLive = deployment.status === 'LIVE' && Boolean(deployment.url);
  const displayUrl = deployment.url
    ? deployment.url.replace(/^https?:\/\//, '')
    : null;

  const handleCopy = () => {
    if (!deployment.url) return;
    onCopyUrl(deployment.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const menuItems: ActionMenuItem[] = [
    ...(isLive && deployment.url
      ? [
          {
            label: 'Copy URL',
            icon: <Copy className="h-3.5 w-3.5" />,
            onClick: handleCopy,
          },
        ]
      : []),
    {
      label: 'View repository',
      icon: <ExternalLink className="h-3.5 w-3.5" />,
      onClick: () => window.open(deployment.repoUrl, '_blank', 'noopener,noreferrer'),
    },
    {
      label: isRedeploying ? 'Redeploying...' : 'Redeploy',
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      disabled: isRedeploying,
      onClick: onRedeploy,
    },
    {
      label: 'Delete',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      variant: 'danger' as const,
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
            <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em] text-[#FAFAFA] leading-tight break-words">
              {deployment.repoName}
            </h1>
            <DeploymentStatus status={deployment.status} />
          </div>

          {isLive && deployment.url && displayUrl ? (
            <div className="flex items-center gap-2 min-w-0">
              <a
                href={deployment.url}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[13px] text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors duration-150 truncate"
              >
                {displayUrl}
              </a>
              <button
                type="button"
                onClick={handleCopy}
                title="Copy URL"
                aria-label="Copy deployment URL"
                className="p-1 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ) : (
            <p className="font-mono text-[13px] text-[#85858D]">
              {deployment.status === 'FAILED'
                ? 'Deployment failed — inspect build logs below'
                : 'URL will appear once deployment is live'}
            </p>
          )}
        </div>

        {/* Right-aligned actions */}
        <div className="flex items-center gap-2.5 shrink-0">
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

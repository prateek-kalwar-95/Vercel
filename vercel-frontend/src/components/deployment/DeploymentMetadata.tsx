import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Folder,
  GitBranch,
  Globe,
  Loader2,
  Plus,
  XCircle,
} from 'lucide-react';
import { Deployment } from '../../store/useStore';
import { GitHubIcon } from '../ui/GitHubIcon';

interface DeploymentMetadataProps {
  deployment: Deployment;
  isActiveProduction?: boolean;
  onCopyUrl?: (url: string) => void;
  onAssignDomain?: () => void;
}

function formatCreatedAt(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function DeploymentMetadata({
  deployment,
  isActiveProduction = false,
  onCopyUrl,
  onAssignDomain,
}: DeploymentMetadataProps) {
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(0.24);
  const [copied, setCopied] = useState(false);

  const isLive = deployment.status === 'LIVE' && Boolean(deployment.url);
  const isFailed = deployment.status === 'FAILED';
  const shortRepo = deployment.repoUrl
    .replace(/^https?:\/\/github\.com\//, '')
    .replace(/\.git$/, '');
  const repoOwner = shortRepo.split('/')[0] || '';
  const creatorLabel = deployment.userEmail || repoOwner || 'guest';
  const displayUrl = deployment.url ? deployment.url.replace(/^https?:\/\//, '') : null;

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const updateScale = () => {
      const width = el.clientWidth;
      if (width > 0) {
        setPreviewScale(width / 1280);
      }
    };
    updateScale();

    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleCopy = () => {
    if (!deployment.url || !onCopyUrl) return;
    onCopyUrl(deployment.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const statusLabel = isLive
    ? 'Ready'
    : isFailed
    ? 'Failed'
    : deployment.status.charAt(0) + deployment.status.slice(1).toLowerCase();

  return (
    <section
      aria-label="Deployment summary"
      className="rounded-[10px] border border-[#292929] bg-[#0A0A0A] overflow-hidden"
    >
      {/* Card top header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#292929] bg-[#111111]/60 px-5 py-3">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[#FAFAFA]">
            {isActiveProduction ? 'Production Deployment' : 'Deployment Preview'}
          </span>
          <span className="font-mono text-[11px] rounded-[5px] border border-[#292929] bg-[#171717] px-1.5 py-0.5 text-[#A1A1AA]">
            {deployment.id}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[12px] text-[#85858D]">
          {deployment.duration && (
            <span className="font-mono">Built in {deployment.duration}s</span>
          )}
          {deployment.redeployOf && (
            <span className="font-mono">Redeploy of {deployment.redeployOf}</span>
          )}
        </div>
      </div>

      {/* Main content grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-5 sm:gap-6 p-5">
        {/* Live site thumbnail */}
        <div
          ref={previewContainerRef}
          className="relative aspect-[16/10] w-full rounded-[8px] border border-[#292929] bg-[#050505] overflow-hidden group"
        >
          {isLive && deployment.url ? (
            <>
              <div className="absolute inset-0 bg-gradient-to-br from-[#141414] via-[#0B0B0B] to-[#050505]" />
              <iframe
                src={deployment.url}
                title={`Live preview of ${deployment.repoName}`}
                tabIndex={-1}
                aria-hidden="true"
                loading="lazy"
                sandbox="allow-scripts allow-same-origin"
                style={{
                  width: '1280px',
                  height: '800px',
                  transform: `scale(${previewScale})`,
                }}
                className="relative z-10 origin-top-left border-0 pointer-events-none select-none bg-[#0A0A0A]"
              />
              <a
                href={deployment.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${displayUrl || 'live site'} in new tab`}
                className="absolute inset-0 z-20 flex items-center justify-center bg-black/0 opacity-0 group-hover:bg-black/45 group-hover:opacity-100 transition-all duration-150"
              >
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#404040] bg-[#111111]/95 px-3 py-1.5 text-[12px] font-medium text-[#FAFAFA] shadow-lg">
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open site</span>
                </span>
              </a>
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center bg-gradient-to-br from-[#111111] to-[#070707]">
              {isFailed ? (
                <>
                  <XCircle className="h-5 w-5 text-[#F87171]" />
                  <span className="text-[12px] text-[#85858D]">
                    Deployment failed before preview
                  </span>
                </>
              ) : (
                <>
                  <Loader2 className="h-5 w-5 animate-spin text-[#FBBF24]" />
                  <span className="text-[12px] text-[#85858D]">
                    Preview available once live...
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Metadata fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 content-between min-w-0">
          {/* Deployment URL */}
          <div className="space-y-1 min-w-0 sm:col-span-2">
            <div className="text-[12px] font-medium text-[#85858D]">Deployment</div>
            {isLive && deployment.url && displayUrl ? (
              <div className="flex items-center gap-2 min-w-0">
                <a
                  href={deployment.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[13px] font-medium text-[#FAFAFA] hover:text-[#A1A1AA] transition-colors truncate"
                >
                  {displayUrl}
                </a>
                {onCopyUrl && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    title="Copy deployment URL"
                    aria-label="Copy deployment URL"
                    className="p-1 rounded-[5px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#171717] transition-colors shrink-0"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>
            ) : (
              <div className="font-mono text-[13px] text-[#A1A1AA] truncate">
                {deployment.id} ({statusLabel})
              </div>
            )}
          </div>

          {/* Domains */}
          <div className="space-y-1 min-w-0 sm:col-span-2">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#85858D]">
              <span>Domains</span>
              {onAssignDomain && isLive && (
                <button
                  type="button"
                  onClick={onAssignDomain}
                  title="Assign custom subdomain"
                  aria-label="Assign custom subdomain"
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#292929] bg-[#171717] text-[#A1A1AA] hover:border-[#404040] hover:text-[#FAFAFA] transition-colors"
                >
                  <Plus className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
            {isLive && deployment.url && displayUrl ? (
              <a
                href={deployment.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-mono text-[13px] font-medium text-[#FAFAFA] hover:text-[#A1A1AA] transition-colors max-w-full"
              >
                <Globe className="h-3.5 w-3.5 text-[#85858D] shrink-0" />
                <span className="truncate">{displayUrl}</span>
                <ExternalLink className="h-3 w-3 text-[#85858D] shrink-0" />
              </a>
            ) : (
              <span className="text-[13px] text-[#85858D]">
                Assigned once live
              </span>
            )}
          </div>

          {/* Status */}
          <div className="space-y-1 min-w-0">
            <div className="text-[12px] font-medium text-[#85858D]">Status</div>
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#FAFAFA]">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  isLive
                    ? 'bg-[#4ADE80]'
                    : isFailed
                    ? 'bg-[#F87171]'
                    : 'bg-[#FBBF24] animate-pulse'
                }`}
              />
              <span>{statusLabel}</span>
            </div>
          </div>

          {/* Created */}
          <div className="space-y-1 min-w-0">
            <div className="text-[12px] font-medium text-[#85858D]">Created</div>
            <div className="text-[13px] text-[#FAFAFA] truncate">
              {formatCreatedAt(deployment.createdAt)}{' '}
              <span className="text-[#85858D]">by {creatorLabel}</span>
            </div>
          </div>

          {/* Source */}
          <div className="space-y-1 min-w-0 sm:col-span-2">
            <div className="text-[12px] font-medium text-[#85858D]">Source</div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#FAFAFA]">
              <a
                href={deployment.repoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-[#A1A1AA] transition-colors min-w-0 max-w-full"
              >
                <GitHubIcon size={14} className="text-[#A1A1AA] shrink-0" />
                <span className="truncate">{shortRepo}</span>
              </a>
              <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[#A1A1AA]">
                <GitBranch className="h-3.5 w-3.5 text-[#85858D]" />
                <span>{deployment.branch || 'main'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[#A1A1AA]">
                <Folder className="h-3.5 w-3.5 text-[#85858D]" />
                <span>{deployment.rootDir || '.'}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

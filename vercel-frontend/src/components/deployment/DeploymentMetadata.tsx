import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Folder,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Maximize2,
  Plus,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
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
  const { user } = useAuth();
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(0.28);
  const [copied, setCopied] = useState(false);

  const isLive = deployment.status === 'LIVE' && Boolean(deployment.url);
  const isFailed = deployment.status === 'FAILED';
  const shortRepo = deployment.repoUrl
    .replace(/^https?:\/\/github\.com\//, '')
    .replace(/\.git$/, '');
  const repoOwner = shortRepo.split('/')[0] || '';
  const creatorLabel = deployment.userEmail || repoOwner || 'Guest';
  const creatorInitial = creatorLabel.charAt(0).toUpperCase() || 'G';
  const matchingAvatarUrl =
    user &&
    deployment.userEmail &&
    user.email?.toLowerCase() === deployment.userEmail.toLowerCase() &&
    typeof user.user_metadata?.avatar_url === 'string'
      ? user.user_metadata.avatar_url
      : null;

  const displayUrl = deployment.url ? deployment.url.replace(/^https?:\/\//, '') : null;
  const rootDirDisplay =
    !deployment.rootDir || deployment.rootDir === '.' ? './' : deployment.rootDir;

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

  return (
    <section
      aria-label="Deployment summary"
      className="rounded-[12px] border border-[#292929] bg-[#0A0A0A] p-5 sm:p-6"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 items-stretch">
        {/* Left: Website Preview Card */}
        <div
          ref={previewContainerRef}
          className="relative aspect-[16/10] w-full rounded-[10px] border border-[#292929] bg-[#050505] overflow-hidden group"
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
                title={`Open ${displayUrl || 'live site'}`}
                aria-label={`Open ${displayUrl || 'live site'} in new tab`}
                className="absolute inset-0 z-20"
              >
                <span className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/70 text-[#FAFAFA] backdrop-blur-sm transition-all duration-150 group-hover:scale-105 group-hover:border-white/30 group-hover:bg-black/85">
                  <Maximize2 className="h-3.5 w-3.5" />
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

        {/* Right: Structured 3-band Metadata */}
        <div className="flex flex-col justify-between min-w-0 divide-y divide-[#222222]">
          {/* Band 1: Domain + Add domain action */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4">
            <div className="space-y-1 min-w-0">
              <div className="text-[12px] font-medium text-[#85858D]">
                {isActiveProduction ? 'Production domain' : 'Deployment domain'}
              </div>
              {isLive && deployment.url && displayUrl ? (
                <div className="flex items-center gap-2 min-w-0">
                  <a
                    href={deployment.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-[18px] sm:text-[20px] font-semibold tracking-[-0.015em] text-[#FAFAFA] hover:text-[#D4D4D8] transition-colors truncate"
                  >
                    {displayUrl}
                  </a>
                  {onCopyUrl && (
                    <button
                      type="button"
                      onClick={handleCopy}
                      title="Copy domain URL"
                      aria-label="Copy domain URL"
                      className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#171717] transition-colors shrink-0"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  <a
                    href={deployment.url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open live site"
                    aria-label="Open live site"
                    className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#171717] transition-colors shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              ) : (
                <div className="font-mono text-[16px] font-medium text-[#A1A1AA] truncate">
                  {deployment.id} ·{' '}
                  {isFailed
                    ? 'Failed'
                    : deployment.status.charAt(0) + deployment.status.slice(1).toLowerCase()}
                </div>
              )}
            </div>

            {onAssignDomain && isLive && (
              <button
                type="button"
                onClick={onAssignDomain}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#292929] bg-[#111111] px-3 text-[12px] font-medium text-[#FAFAFA] hover:border-[#404040] hover:bg-[#171717] transition-colors shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add domain</span>
              </button>
            )}
          </div>

          {/* Band 2: Repository & Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4">
            <div className="space-y-1.5 min-w-0">
              <div className="text-[12px] font-medium text-[#85858D]">Repository</div>
              <a
                href={deployment.repoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-[13px] font-medium text-[#FAFAFA] hover:text-[#A1A1AA] transition-colors max-w-full"
              >
                <GitHubIcon size={15} className="text-[#FAFAFA] shrink-0" />
                <span className="truncate">{shortRepo}</span>
              </a>
            </div>

            <div className="space-y-1.5 min-w-0 sm:border-l sm:border-[#222222] sm:pl-5">
              <div className="text-[12px] font-medium text-[#85858D]">Source</div>
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#292929] bg-[#141414] px-2 py-0.5 font-mono text-[12px] text-[#FAFAFA]">
                    <GitBranch className="h-3 w-3 text-[#85858D]" />
                    <span>{deployment.branch || 'main'}</span>
                  </span>
                  {deployment.redeployOf && (
                    <span className="font-mono text-[11px] text-[#85858D]">
                      redeploy of {deployment.redeployOf}
                    </span>
                  )}
                </div>

                {deployment.commitHash ? (
                  <a
                    href={`${deployment.repoUrl.replace(/\.git$/, '')}/commit/${deployment.commitHash}`}
                    target="_blank"
                    rel="noreferrer"
                    title={deployment.commitMessage || deployment.commitHash}
                    className="flex items-center gap-1.5 text-[12px] text-[#FAFAFA] hover:text-[#A1A1AA] transition-colors min-w-0"
                  >
                    <GitCommitHorizontal className="h-3.5 w-3.5 text-[#85858D] shrink-0" />
                    <span className="font-mono text-[#A1A1AA] shrink-0">
                      {deployment.commitHash}
                    </span>
                    {deployment.commitMessage && (
                      <span className="truncate text-[#FAFAFA]">
                        {deployment.commitMessage}
                      </span>
                    )}
                  </a>
                ) : (
                  <div className="flex items-center gap-1.5 text-[12px] text-[#85858D] min-w-0">
                    <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-mono">{deployment.id}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Band 3: Created, Build time, Root directory */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4">
            <div className="space-y-1.5 min-w-0 col-span-2 sm:col-span-1">
              <div className="text-[12px] font-medium text-[#85858D]">Created</div>
              <div className="text-[14px] font-medium text-[#FAFAFA] truncate">
                {formatCreatedAt(deployment.createdAt)}
              </div>
              <div className="flex items-center gap-2 min-w-0 pt-0.5">
                {matchingAvatarUrl ? (
                  <img
                    src={matchingAvatarUrl}
                    alt={creatorLabel}
                    className="h-4 w-4 rounded-full object-cover border border-[#292929] shrink-0"
                  />
                ) : (
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#222222] text-[10px] font-semibold text-[#FAFAFA] shrink-0">
                    {creatorInitial}
                  </span>
                )}
                <span className="text-[12px] text-[#85858D] truncate">{creatorLabel}</span>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="text-[12px] font-medium text-[#85858D]">Build time</div>
              <div className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#FAFAFA] tabular-nums">
                <Clock className="h-3.5 w-3.5 text-[#85858D] shrink-0" />
                <span>
                  {deployment.duration
                    ? `${deployment.duration}s`
                    : isFailed
                    ? 'Failed'
                    : 'Building...'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="text-[12px] font-medium text-[#85858D]">Root directory</div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[14px] font-medium text-[#FAFAFA] max-w-full">
                <Folder className="h-3.5 w-3.5 text-[#85858D] shrink-0" />
                <span className="truncate">{rootDirDisplay}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, FolderGit2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppNavigation } from '../context/NavigationContext';
import { DeploymentStatus, useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { API_BASE, getDeploymentUrl } from '../lib/config';
import { getAccessToken } from '../lib/supabase';
import { deleteDeploymentRemote, promoteDeployment, triggerRedeploy } from '../lib/deploymentApi';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { AssignDomainModal } from '../components/AssignDomainModal';
import { EmptyState } from '../components/EmptyState';
import { DeploymentHeader } from '../components/deployment/DeploymentHeader';
import { DeploymentMetadata } from '../components/deployment/DeploymentMetadata';
import { DeploymentTimeline } from '../components/deployment/DeploymentTimeline';
import { EnvironmentVariablesPanel } from '../components/deployment/EnvironmentVariablesPanel';
import { BuildLogViewer } from '../components/deployment/BuildLogViewer';
import { Skeleton } from '../components/SkeletonLoader';

interface StreamLogEntry {
  id: string;
  seq: number;
  stream: 'stdout' | 'stderr' | 'system';
  message: string;
  timestamp: string;
}

interface StreamInitEvent {
  status: string | null;
  rootDir?: string;
  branch?: string;
  aliasId?: string;
  activeDeploymentId?: string | null;
  redeployOf?: string | null;
  expiresAt?: string | null;
  duration?: number | null;
  error?: string | null;
  url?: string | null;
  snapshotUrl?: string | null;
  logs: StreamLogEntry[];
}

interface StreamStatusEvent {
  status: string;
  error?: string;
  url?: string;
  snapshotUrl?: string;
  aliasId?: string;
  activeDeploymentId?: string;
  duration?: number;
}

function mapApiStatus(raw: string | null | undefined): DeploymentStatus {
  switch (raw) {
    case 'live':
      return 'LIVE';
    case 'deploying':
      return 'DEPLOYING';
    case 'building':
      return 'BUILDING';
    case 'queued':
      return 'QUEUED';
    case 'uploading':
      return 'UPLOADING';
    case 'cloning':
      return 'CLONING';
    case 'failed':
      return 'FAILED';
    default:
      return 'CLONING';
  }
}

function formatLogEntry(entry: StreamLogEntry): string {
  const time = new Date(entry.timestamp).toLocaleTimeString('en-US', { hour12: false });
  const tag =
    entry.stream === 'stderr'
      ? '[stderr]'
      : entry.stream === 'system'
      ? '[system]'
      : '[build]';
  return `[${time}] ${tag} ${entry.message}`;
}

export function DeploymentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { goToDashboard } = useAppNavigation();
  const { user, openAuthModal } = useAuth();

  const hasHydrated = useStore((state) => state.hasHydrated);
  const deployments = useStore((state) => state.deployments);
  const activeByAlias = useStore((state) => state.activeByAlias);
  const deployment = deployments.find((d) => d.id === id);

  const updateStatus = useStore((state) => state.updateDeploymentStatus);
  const updateDeploymentMeta = useStore((state) => state.updateDeploymentMeta);
  const setAliasActive = useStore((state) => state.setAliasActive);
  const appendLog = useStore((state) => state.appendLog);
  const setLogs = useStore((state) => state.setLogs);
  const addDeployment = useStore((state) => state.addDeployment);
  const deleteDeployment = useStore((state) => state.deleteDeployment);
  const showToast = useToast((state) => state.showToast);

  const [isRedeploying, setIsRedeploying] = useState(false);
  const [isUpdatingAlias, setIsUpdatingAlias] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [assignDomainOpen, setAssignDomainOpen] = useState(false);
  const [lastActiveStatus, setLastActiveStatus] = useState<DeploymentStatus | null>(null);
  const [logsResolved, setLogsResolved] = useState(false);
  const isTerminalRef = useRef(false);

  useEffect(() => {
    isTerminalRef.current =
      deployment?.status === 'LIVE' || deployment?.status === 'FAILED';
    if (deployment?.status && deployment.status !== 'FAILED') {
      setLastActiveStatus(deployment.status);
    }
  }, [deployment?.status]);

  // Connect to SSE stream for real-time logs and status updates
  useEffect(() => {
    if (!id || !deployment?.id) return;

    let closed = false;
    let eventSource: EventSource | null = null;
    setLogsResolved(false);

    const connect = async () => {
      const token = await getAccessToken();
      if (closed) return;

      const streamUrl = token
        ? `${API_BASE}/logs/${id}/stream?token=${encodeURIComponent(token)}`
        : `${API_BASE}/logs/${id}/stream`;

      eventSource = new EventSource(streamUrl);
      setIsStreaming(true);
      setStreamError(null);

      eventSource.onopen = () => {
        setStreamError(null);
        setIsStreaming(true);
      };

      eventSource.addEventListener('init', (event) => {
        setStreamError(null);
        try {
          const data = JSON.parse((event as MessageEvent).data) as StreamInitEvent;
          const uiStatus = mapApiStatus(data.status);
          const aliasKey = data.aliasId || id;
          const deployUrl =
            uiStatus === 'LIVE' ? data.url || getDeploymentUrl(aliasKey) : undefined;

          if (uiStatus !== 'FAILED') {
            setLastActiveStatus(uiStatus);
          }

          updateStatus(id, uiStatus, undefined, deployUrl, {
            aliasId: aliasKey,
            snapshotUrl: data.snapshotUrl || getDeploymentUrl(id),
            redeployOf: data.redeployOf || undefined,
            expiresAt: data.expiresAt ?? undefined,
            duration: typeof data.duration === 'number' ? data.duration : undefined,
          });

          if (data.activeDeploymentId) {
            setAliasActive(aliasKey, data.activeDeploymentId);
          } else if (uiStatus === 'LIVE') {
            setAliasActive(aliasKey, id);
          }

          if (Array.isArray(data.logs) && data.logs.length > 0) {
            setLogs(id, data.logs.map(formatLogEntry));
          }
          setLogsResolved(true);

          if (uiStatus === 'LIVE' || uiStatus === 'FAILED') {
            setIsStreaming(false);
            eventSource?.close();
          }
        } catch (err) {
          console.error('[SSE init parse error]', err);
        }
      });

      eventSource.addEventListener('log', (event) => {
        try {
          const entry = JSON.parse((event as MessageEvent).data) as StreamLogEntry;
          appendLog(id, formatLogEntry(entry));
        } catch (err) {
          console.error('[SSE log parse error]', err);
        }
      });

      eventSource.addEventListener('status', (event) => {
        try {
          const data = JSON.parse((event as MessageEvent).data) as StreamStatusEvent;
          const uiStatus = mapApiStatus(data.status);
          const aliasKey = data.aliasId || id;
          const deployUrl =
            uiStatus === 'LIVE' ? data.url || getDeploymentUrl(aliasKey) : undefined;

          if (uiStatus !== 'FAILED') {
            setLastActiveStatus(uiStatus);
          }

          updateStatus(id, uiStatus, undefined, deployUrl, {
            aliasId: aliasKey,
            snapshotUrl: data.snapshotUrl || getDeploymentUrl(id),
            duration: typeof data.duration === 'number' ? data.duration : undefined,
          });

          if (data.activeDeploymentId) {
            setAliasActive(aliasKey, data.activeDeploymentId);
          } else if (uiStatus === 'LIVE') {
            setAliasActive(aliasKey, id);
          }
        } catch (err) {
          console.error('[SSE status parse error]', err);
        }
      });

      eventSource.addEventListener('done', () => {
        setIsStreaming(false);
        eventSource?.close();
      });

      eventSource.onerror = () => {
        if (eventSource?.readyState === EventSource.CLOSED || isTerminalRef.current) {
          eventSource?.close();
          setIsStreaming(false);
          setLogsResolved(true);
        } else {
          setStreamError('Live log stream disconnected. Attempting to reconnect...');
        }
      };
    };

    void connect();

    return () => {
      closed = true;
      setIsStreaming(false);
      eventSource?.close();
    };
  }, [id, deployment?.id, user?.id, appendLog, setAliasActive, setLogs, updateStatus]);

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Copied URL to clipboard', 'success');
    } catch {
      showToast('Failed to copy URL', 'error');
    }
  };

  const handleRedeploy = async () => {
    if (!deployment) return;
    setIsRedeploying(true);

    try {
      const result = await triggerRedeploy(deployment);
      addDeployment({
        id: result.id,
        userId: user?.id || null,
        repoUrl: deployment.repoUrl,
        repoName: deployment.repoName,
        rootDir: deployment.rootDir,
        branch: deployment.branch,
        aliasId: result.aliasId,
        redeployOf: result.redeployOf,
        expiresAt: result.expiresAt || null,
        status: 'CLONING',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Redeployment initiated — ID: ${result.id} (alias: ${result.aliasId})`,
          `[System] Connecting to live log stream...`,
        ],
      });

      showToast(`Redeployment ${result.id} started`, 'success');
      navigate(`/deployments/${result.id}`, { replace: true });
    } catch (err: any) {
      showToast(err.message || 'Failed to redeploy', 'error');
    } finally {
      setIsRedeploying(false);
    }
  };

  const handlePromoteOrRollback = async (mode: 'rollback' | 'promote') => {
    if (!deployment) return;
    if (!user) {
      showToast('Sign in to unlock Instant Rollback and Promote', 'info');
      openAuthModal('signin');
      return;
    }
    setIsUpdatingAlias(true);
    try {
      const aliasKey = deployment.aliasId || deployment.id;
      const result = await promoteDeployment(deployment.id, aliasKey);
      setAliasActive(result.aliasId, result.activeDeploymentId);
      updateDeploymentMeta(deployment.id, {
        aliasId: result.aliasId,
        url: result.url,
      });
      showToast(
        mode === 'rollback'
          ? `Rolled back ${result.aliasId} to ${deployment.id}`
          : `Promoted ${deployment.id} to Production`,
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Failed to update active deployment', 'error');
    } finally {
      setIsUpdatingAlias(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!id || isDeleting) return;
    setIsDeleting(true);
    try {
      const result = await deleteDeploymentRemote(id);
      deleteDeployment(id);
      showToast(`Deleted ${id} (${result.deletedObjects} files removed)`, 'info');
      setConfirmDeleteOpen(false);
      goToDashboard();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete deployment', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  if (!hasHydrated) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-4 w-32" />
        <div className="flex justify-between items-center">
          <div className="space-y-2">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-4 w-40" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
          </div>
        </div>
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-96 lg:col-span-3 w-full" />
        </div>
      </div>
    );
  }

  if (!deployment) {
    return (
      <EmptyState
        icon={<FolderGit2 className="h-5 w-5" />}
        title="Deployment not found"
        description="This deployment ID does not exist in your local workspace or may have been deleted."
        actionLabel="Back to deployments"
        onAction={goToDashboard}
      />
    );
  }

  const isTerminal = deployment.status === 'LIVE' || deployment.status === 'FAILED';
  const showExpiredLogsView =
    isTerminal && !isStreaming && logsResolved && deployment.logs.length === 0;
  const aliasKey = deployment.aliasId || deployment.id;
  const activeId = activeByAlias[aliasKey] || aliasKey;
  const isActiveProduction =
    deployment.status === 'LIVE' && activeId === deployment.id;
  const activeDeployment = deployments.find((d) => d.id === activeId);
  const isOlderThanActive = Boolean(
    activeDeployment &&
      new Date(deployment.createdAt).getTime() <
        new Date(activeDeployment.createdAt).getTime()
  );

  const handleOpenAssignDomain = () => {
    if (!user) {
      showToast('Sign in to assign custom domains', 'info');
      openAuthModal('signin');
      return;
    }
    setAssignDomainOpen(true);
  };

  return (
    <div className="space-y-6">
      <DeploymentHeader
        deployment={deployment}
        isActiveProduction={isActiveProduction}
        isOlderThanActive={isOlderThanActive}
        isRedeploying={isRedeploying}
        isUpdatingAlias={isUpdatingAlias}
        onCopyUrl={(url) => void handleCopyUrl(url)}
        onRedeploy={() => void handleRedeploy()}
        onPromote={(mode) => void handlePromoteOrRollback(mode)}
        onAssignDomain={handleOpenAssignDomain}
        onRequestDelete={() => setConfirmDeleteOpen(true)}
      />

      <DeploymentMetadata
        deployment={deployment}
        isActiveProduction={isActiveProduction}
        onCopyUrl={(url) => void handleCopyUrl(url)}
        onAssignDomain={handleOpenAssignDomain}
      />

      {streamError && !isTerminal && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-[8px] border border-[#FBBF24]/25 bg-[#FBBF24]/10 px-4 py-2.5 text-[13px] text-[#FBBF24]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{streamError}</span>
        </div>
      )}

      {showExpiredLogsView ? (
        <DeploymentTimeline
          status={deployment.status}
          logs={deployment.logs}
          lastActiveStatus={lastActiveStatus}
          orientation="horizontal"
          logsExpired
        />
      ) : (
        /* Two-column main content: ~25% timeline / ~75% build logs */
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(220px,1fr)_minmax(0,3fr)] gap-8 pt-1 items-start">
          <DeploymentTimeline
            status={deployment.status}
            logs={deployment.logs}
            lastActiveStatus={lastActiveStatus}
          />

          <BuildLogViewer
            deploymentId={deployment.id}
            logs={deployment.logs}
            isStreaming={isStreaming}
            isTerminal={isTerminal}
          />
        </div>
      )}

      <EnvironmentVariablesPanel
        deploymentId={deployment.id}
        onRedeploy={() => void handleRedeploy()}
        isRedeploying={isRedeploying}
      />

      <AssignDomainModal
        deployment={assignDomainOpen ? deployment : null}
        onClose={() => setAssignDomainOpen(false)}
      />

      <ConfirmationDialog
        open={confirmDeleteOpen}
        title="Delete deployment"
        description={`Are you sure you want to permanently delete "${deployment.repoName}" (${deployment.id})? This will remove its files from R2 storage and take down its snapshot URL.`}
        confirmLabel={isDeleting ? 'Deleting...' : 'Delete'}
        isLoading={isDeleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}

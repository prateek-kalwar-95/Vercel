import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, FolderGit2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppNavigation } from '../context/NavigationContext';
import { Deployment, DeploymentStatus, useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { API_BASE, getDeploymentUrl } from '../lib/config';
import { getAccessToken } from '../lib/supabase';
import {
  deleteDeploymentRemote,
  getProjectGroupKey,
  promoteDeployment,
  resolveProjectSummary,
  triggerRedeploy,
} from '../lib/deploymentApi';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { AssignDomainModal } from '../components/AssignDomainModal';
import { EmptyState } from '../components/EmptyState';
import { DeploymentHeader } from '../components/deployment/DeploymentHeader';
import { DeploymentMetadata } from '../components/deployment/DeploymentMetadata';
import { BuildHistoryPanel } from '../components/deployment/BuildHistoryPanel';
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
  commitHash?: string | null;
  commitMessage?: string | null;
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
  branch?: string;
  commitHash?: string;
  commitMessage?: string;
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
  const deleteDeployments = useStore((state) => state.deleteDeployments);
  const showToast = useToast((state) => state.showToast);

  const [isRedeploying, setIsRedeploying] = useState(false);
  const [updatingAliasId, setUpdatingAliasId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [deleteDialogState, setDeleteDialogState] = useState<{
    mode: 'project' | 'build';
    target: Deployment;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [assignDomainOpen, setAssignDomainOpen] = useState(false);
  const [logsResolved, setLogsResolved] = useState(false);
  const isTerminalRef = useRef(false);

  useEffect(() => {
    isTerminalRef.current =
      deployment?.status === 'LIVE' || deployment?.status === 'FAILED';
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

          updateStatus(id, uiStatus, undefined, deployUrl, {
            aliasId: aliasKey,
            snapshotUrl: data.snapshotUrl || getDeploymentUrl(id),
            branch: data.branch || undefined,
            commitHash: data.commitHash || undefined,
            commitMessage: data.commitMessage || undefined,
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

          updateStatus(id, uiStatus, undefined, deployUrl, {
            aliasId: aliasKey,
            snapshotUrl: data.snapshotUrl || getDeploymentUrl(id),
            branch: data.branch || undefined,
            commitHash: data.commitHash || undefined,
            commitMessage: data.commitMessage || undefined,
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

  const projectBuilds = useMemo(() => {
    if (!deployment) return [];
    const targetKey = getProjectGroupKey(deployment);
    return deployments
      .filter((d) => getProjectGroupKey(d) === targetKey)
      .sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [deployment, deployments]);

  const handlePromoteOrRollback = async (
    targetDeployment: Deployment,
    mode: 'rollback' | 'promote',
    explicitAliasId?: string
  ) => {
    if (!user) {
      showToast('Sign in to unlock Instant Rollback and Promote', 'info');
      openAuthModal('signin');
      return;
    }
    setUpdatingAliasId(targetDeployment.id);
    try {
      const aliasKey =
        explicitAliasId || targetDeployment.aliasId || targetDeployment.id;
      const result = await promoteDeployment(targetDeployment.id, aliasKey);
      setAliasActive(result.aliasId, result.activeDeploymentId);
      updateDeploymentMeta(targetDeployment.id, {
        aliasId: result.aliasId,
        url: result.url,
      });
      showToast(
        mode === 'rollback'
          ? `Rolled back ${result.aliasId} to ${targetDeployment.id}`
          : `Promoted ${targetDeployment.id} to Production`,
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Failed to update active deployment', 'error');
    } finally {
      setUpdatingAliasId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteDialogState || isDeleting) return;
    const { mode, target } = deleteDialogState;
    setIsDeleting(true);
    try {
      if (mode === 'project') {
        const relatedIds = projectBuilds.map((b) => b.id);
        const result = await deleteDeploymentRemote(target.id, {
          scope: 'project',
          relatedIds,
        });
        const removedIds =
          result.deletedIds && result.deletedIds.length > 0
            ? result.deletedIds
            : relatedIds.length > 0
            ? relatedIds
            : [target.id];
        deleteDeployments(removedIds);
        showToast(
          `Deleted ${target.repoName} (${removedIds.length} build${removedIds.length === 1 ? '' : 's'}, ${result.deletedObjects} R2 files removed)`,
          'info'
        );
        setDeleteDialogState(null);
        goToDashboard();
      } else {
        const result = await deleteDeploymentRemote(target.id);
        const remaining = projectBuilds.filter((b) => b.id !== target.id);
        deleteDeployment(target.id);
        showToast(
          `Deleted build ${target.id} (${result.deletedObjects} R2 files removed)`,
          'info'
        );
        setDeleteDialogState(null);
        if (target.id === id) {
          if (remaining.length > 0) {
            navigate(`/deployments/${remaining[0].id}`, { replace: true });
          } else {
            goToDashboard();
          }
        }
      }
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
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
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
  const projectSummary =
    projectBuilds.length > 0
      ? resolveProjectSummary(projectBuilds, projectBuilds, activeByAlias)
      : null;
  const aliasKey = projectSummary?.primaryAliasId || deployment.aliasId || deployment.id;
  const activeId = projectSummary?.activeBuildId || activeByAlias[aliasKey] || aliasKey;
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
        isUpdatingAlias={updatingAliasId === deployment.id}
        onCopyUrl={(url) => void handleCopyUrl(url)}
        onRedeploy={() => void handleRedeploy()}
        onPromote={(mode) => void handlePromoteOrRollback(deployment, mode, aliasKey)}
        onAssignDomain={handleOpenAssignDomain}
        onRequestDelete={() =>
          setDeleteDialogState({ mode: 'project', target: deployment })
        }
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

      <BuildLogViewer
        deploymentId={deployment.id}
        logs={deployment.logs}
        isStreaming={isStreaming}
        isTerminal={isTerminal}
        logsExpired={showExpiredLogsView}
        logsLoading={isTerminal && !logsResolved && deployment.logs.length === 0}
      />

      <BuildHistoryPanel
        builds={projectBuilds}
        currentDeploymentId={deployment.id}
        primaryAliasId={aliasKey}
        activeBuildId={activeId}
        updatingAliasId={updatingAliasId}
        onSelectBuild={(targetId) => navigate(`/deployments/${targetId}`)}
        onPromote={(targetBuild, mode, targetAlias) =>
          void handlePromoteOrRollback(targetBuild, mode, targetAlias)
        }
        onRequestDeleteBuild={(targetBuild) =>
          setDeleteDialogState({ mode: 'build', target: targetBuild })
        }
      />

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
        open={Boolean(deleteDialogState)}
        title={
          deleteDialogState?.mode === 'project' && projectBuilds.length > 1
            ? 'Delete project & all builds'
            : deleteDialogState?.mode === 'build'
            ? 'Delete build'
            : 'Delete deployment'
        }
        description={
          deleteDialogState
            ? deleteDialogState.mode === 'project' && projectBuilds.length > 1
              ? `Are you sure you want to permanently delete "${deleteDialogState.target.repoName}" and all ${projectBuilds.length} builds (${projectBuilds.map((b) => b.id).join(', ')})? This will remove every previous build, all stored R2 files, environment variables, and live URLs.`
              : `Are you sure you want to permanently delete build "${deleteDialogState.target.id}" of "${deleteDialogState.target.repoName}"? This will remove its files from R2 storage.`
            : ''
        }
        confirmLabel={isDeleting ? 'Deleting...' : 'Delete'}
        isLoading={isDeleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteDialogState(null)}
      />
    </div>
  );
}

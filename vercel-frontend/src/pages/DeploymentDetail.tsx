import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, FolderGit2 } from 'lucide-react';
import { useAppNavigation } from '../context/NavigationContext';
import { DeploymentStatus, useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { EmptyState } from '../components/EmptyState';
import { DeploymentHeader } from '../components/deployment/DeploymentHeader';
import { DeploymentMetadata } from '../components/deployment/DeploymentMetadata';
import { DeploymentTimeline } from '../components/deployment/DeploymentTimeline';
import { BuildLogViewer } from '../components/deployment/BuildLogViewer';
import { Skeleton } from '../components/SkeletonLoader';

import { API_BASE, getDeploymentUrl } from '../lib/config';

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
  error?: string | null;
  url?: string | null;
  logs: StreamLogEntry[];
}

interface StreamStatusEvent {
  status: string;
  error?: string;
  url?: string;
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

  const hasHydrated = useStore((state) => state.hasHydrated);
  const deployment = useStore((state) => state.deployments.find((d) => d.id === id));
  const updateStatus = useStore((state) => state.updateDeploymentStatus);
  const appendLog = useStore((state) => state.appendLog);
  const setLogs = useStore((state) => state.setLogs);
  const addDeployment = useStore((state) => state.addDeployment);
  const deleteDeployment = useStore((state) => state.deleteDeployment);
  const showToast = useToast((state) => state.showToast);

  const [isRedeploying, setIsRedeploying] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [lastActiveStatus, setLastActiveStatus] = useState<DeploymentStatus | null>(null);

  // Track last non-failed stage so timeline highlights the exact failed step
  useEffect(() => {
    if (deployment?.status && deployment.status !== 'FAILED') {
      setLastActiveStatus(deployment.status);
    }
  }, [deployment?.status]);

  // Connect to SSE stream for real-time logs and status updates
  useEffect(() => {
    if (!id || !deployment?.id) return;

    const eventSource = new EventSource(`${API_BASE}/logs/${id}/stream`);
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
        const deployUrl =
          uiStatus === 'LIVE' ? data.url || getDeploymentUrl(id) : undefined;

        if (uiStatus !== 'FAILED') {
          setLastActiveStatus(uiStatus);
        }

        updateStatus(id, uiStatus, undefined, deployUrl);

        if (Array.isArray(data.logs) && data.logs.length > 0) {
          setLogs(id, data.logs.map(formatLogEntry));
        }

        if (uiStatus === 'LIVE' || uiStatus === 'FAILED') {
          setIsStreaming(false);
          eventSource.close();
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
        const deployUrl =
          uiStatus === 'LIVE' ? data.url || getDeploymentUrl(id) : undefined;

        if (uiStatus !== 'FAILED') {
          setLastActiveStatus(uiStatus);
        }
        updateStatus(id, uiStatus, undefined, deployUrl);
      } catch (err) {
        console.error('[SSE status parse error]', err);
      }
    });

    eventSource.addEventListener('done', () => {
      setIsStreaming(false);
      eventSource.close();
    });

    eventSource.onerror = () => {
      if (eventSource.readyState === EventSource.CLOSED) {
        setIsStreaming(false);
      } else {
        setStreamError('Live log stream disconnected. Attempting to reconnect...');
      }
    };

    return () => {
      setIsStreaming(false);
      eventSource.close();
    };
  }, [id, deployment?.id, appendLog, setLogs, updateStatus]);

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
      const res = await fetch(`${API_BASE}/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl: deployment.repoUrl,
          rootDir: deployment.rootDir || '',
          branch: deployment.branch || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to redeploy');
      }

      const newId: string = data.id;
      addDeployment({
        id: newId,
        repoUrl: deployment.repoUrl,
        repoName: deployment.repoName,
        rootDir: deployment.rootDir,
        branch: deployment.branch,
        status: 'CLONING',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Redeployment initiated — ID: ${newId}`,
          `[System] Connecting to live log stream...`,
        ],
      });

      showToast(`Redeployment ${newId} started`, 'success');
      navigate(`/deployments/${newId}`, { replace: true });
    } catch (err: any) {
      showToast(err.message || 'Failed to redeploy', 'error');
    } finally {
      setIsRedeploying(false);
    }
  };

  const handleConfirmDelete = () => {
    if (!id) return;
    deleteDeployment(id);
    showToast(`Deleted deployment ${id}`, 'info');
    setConfirmDeleteOpen(false);
    goToDashboard();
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

  return (
    <div className="space-y-6">
      <DeploymentHeader
        deployment={deployment}
        isRedeploying={isRedeploying}
        onCopyUrl={(url) => void handleCopyUrl(url)}
        onRedeploy={() => void handleRedeploy()}
        onRequestDelete={() => setConfirmDeleteOpen(true)}
      />

      <DeploymentMetadata deployment={deployment} />

      {streamError && !isTerminal && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-[8px] border border-[#FBBF24]/25 bg-[#FBBF24]/10 px-4 py-2.5 text-[13px] text-[#FBBF24]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{streamError}</span>
        </div>
      )}

      {/* Two-column main content: ~25% timeline / ~75% build logs */}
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

      <ConfirmationDialog
        open={confirmDeleteOpen}
        title="Delete deployment"
        description={`Are you sure you want to remove "${deployment.repoName}" (${deployment.id}) from your dashboard? This action cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}

import React, { useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ExternalLink,
  CheckCircle2,
  Loader2,
  XCircle,
  ArrowLeft,
  Terminal,
  Copy,
  Check,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useStore, DeploymentStatus } from '../store/useStore';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';

const API_BASE = 'http://localhost:3000';
const POLL_INTERVAL_MS = 2000;

/**
 * Maps the raw Redis status string returned by the server
 * to the richer UI DeploymentStatus enum.
 */
function mapApiStatus(raw: string | null | undefined): DeploymentStatus {
  switch (raw) {
    case 'success':
      return 'LIVE';
    case 'uploaded':
      return 'UPLOADING';
    default:
      return 'CLONING';
  }
}

const STAGES: { status: DeploymentStatus; label: string }[] = [
  { status: 'QUEUED', label: 'Queued' },
  { status: 'CLONING', label: 'Cloning Repository' },
  { status: 'UPLOADING', label: 'Uploading to S3' },
  { status: 'BUILDING', label: 'Building Project' },
  { status: 'DEPLOYING', label: 'Deploying to Edge' },
  { status: 'LIVE', label: 'Live' },
];

/** Stage order used for progress comparison */
const STAGE_ORDER: Record<DeploymentStatus, number> = {
  QUEUED: 0,
  CLONING: 1,
  UPLOADING: 2,
  BUILDING: 3,
  DEPLOYING: 4,
  LIVE: 5,
  FAILED: -1,
};

function timestamp() {
  return new Date().toLocaleTimeString('en-US', { hour12: false });
}

export function DeploymentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const deployment = useStore((state) => state.deployments.find((d) => d.id === id));
  const updateStatus = useStore((state) => state.updateDeploymentStatus);
  const appendLog = useStore((state) => state.appendLog);
  const addDeployment = useStore((state) => state.addDeployment);
  const deleteDeployment = useStore((state) => state.deleteDeployment);

  const logsEndRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = React.useState(false);
  const [isRedeploying, setIsRedeploying] = React.useState(false);

  // Track last status so we only log on change
  const lastStatusRef = useRef<DeploymentStatus | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [deployment?.logs]);

  const stopPolling = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(async () => {
    if (!id) return;

    try {
      const res = await fetch(`${API_BASE}/status?id=${id}`);
      const data = await res.json();
      const rawStatus: string | null = data.status;
      const uiStatus = mapApiStatus(rawStatus);

      // Only update store if status changed
      if (uiStatus !== lastStatusRef.current) {
        const prevOrder = lastStatusRef.current ? STAGE_ORDER[lastStatusRef.current] : -1;
        const newOrder = STAGE_ORDER[uiStatus];

        // Log stage transitions
        if (newOrder > prevOrder) {
          const stageLabel = STAGES.find((s) => s.status === uiStatus)?.label || uiStatus;
          appendLog(id, `[${timestamp()}] Stage: ${stageLabel}`);
        }

        // When LIVE, set the deployment URL
        if (uiStatus === 'LIVE') {
          const deployUrl = `http://${id}.prtk.in`;
          updateStatus(id, uiStatus, `[${timestamp()}] Deployment is live at ${deployUrl}`, deployUrl);
          stopPolling();
        } else {
          updateStatus(id, uiStatus);
        }

        lastStatusRef.current = uiStatus;
      }
    } catch (err) {
      console.error('[Polling error]', err);
    }
  }, [id, appendLog, updateStatus, stopPolling]);

  // Start polling when component mounts for non-terminal deployments
  useEffect(() => {
    if (!deployment) return;
    if (deployment.status === 'LIVE' || deployment.status === 'FAILED') return;

    // Immediately poll once
    pollStatus();

    pollingRef.current = setInterval(pollStatus, POLL_INTERVAL_MS);
    return () => stopPolling();
  }, [deployment?.id, pollStatus, stopPolling]);

  const handleRedeploy = async () => {
    if (!deployment) return;
    setIsRedeploying(true);

    try {
      const res = await fetch(`${API_BASE}/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl: deployment.repoUrl }),
      });

      if (!res.ok) throw new Error('Failed to redeploy');

      const data = await res.json();
      const newId: string = data.id;

      addDeployment({
        id: newId,
        repoUrl: deployment.repoUrl,
        repoName: deployment.repoName,
        status: 'QUEUED',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Redeployment initiated — ID: ${newId}`,
          `[System] Repository queued for cloning and upload...`,
        ],
      });

      navigate(`/deployments/${newId}`);
    } catch (err) {
      console.error(err);
      alert('Failed to redeploy. Is the server running?');
    } finally {
      setIsRedeploying(false);
    }
  };

  const handleDelete = () => {
    if (!id) return;
    if (window.confirm('Are you sure you want to delete this deployment?')) {
      deleteDeployment(id);
      navigate('/');
    }
  };

  if (!deployment) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh]">
        <h2 className="text-2xl font-bold">Deployment not found</h2>
        <Button variant="ghost" onClick={() => navigate('/')} className="mt-4">
          Return to Dashboard
        </Button>
      </div>
    );
  }

  const currentStageIndex = STAGES.findIndex((s) => s.status === deployment.status);
  const isFailed = deployment.status === 'FAILED';
  const isLive = deployment.status === 'LIVE';

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in duration-500">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => navigate('/')}
        className="gap-2 -ml-4 text-muted-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Dashboard
      </Button>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">{deployment.repoName}</h1>
            <Badge status={deployment.status} />
          </div>
          <p className="text-muted-foreground mt-1 flex items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground/70">{deployment.id}</span>
            <span>·</span>
            <a
              href={deployment.repoUrl}
              target="_blank"
              rel="noreferrer"
              className="text-foreground hover:underline text-sm"
            >
              {deployment.repoUrl.replace('https://github.com/', '')}
            </a>
          </p>
        </div>

        <div className="flex gap-3">
          {isLive && deployment.url && (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(deployment.url!);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="gap-2"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-emerald-500" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copied ? 'Copied!' : 'Copy URL'}
              </Button>
              <Button
                onClick={() => window.open(deployment.url, '_blank')}
                className="gap-2"
              >
                Visit Site <ExternalLink className="h-4 w-4" />
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            onClick={handleRedeploy}
            isLoading={isRedeploying}
            className="gap-2"
          >
            <RotateCcw className="h-4 w-4" /> Redeploy
          </Button>
          <Button
            variant="ghost"
            onClick={handleDelete}
            className="gap-2 text-red-500 hover:text-red-600 hover:bg-red-500/10"
          >
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </div>
      </div>

      {/* Live URL banner */}
      {isLive && deployment.url && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3"
        >
          <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-sm text-emerald-400 font-medium">Your site is live at</span>
          <a
            href={deployment.url}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-mono text-emerald-300 hover:text-emerald-200 hover:underline"
          >
            {deployment.url}
          </a>
        </motion.div>
      )}

      <div className="grid md:grid-cols-3 gap-8">
        {/* Stage tracker */}
        <div className="md:col-span-1 border-l border-border pl-6 space-y-8 relative">
          {STAGES.map((stage, index) => {
            const isCompleted = isFailed
              ? index < currentStageIndex
              : index <= currentStageIndex;
            const isCurrent = index === currentStageIndex && !isFailed;
            const isStageFailed = isFailed && index === currentStageIndex;

            return (
              <div key={stage.status} className="relative">
                <div
                  className={`absolute -left-[35px] top-1 h-5 w-5 rounded-full border-2 bg-background flex items-center justify-center transition-colors duration-300
                    ${isCompleted && (!isCurrent || (stage.status === 'LIVE' && isLive)) ? 'border-emerald-500' : ''}
                    ${isCurrent && !(stage.status === 'LIVE' && isLive) ? 'border-accent text-accent' : ''}
                    ${!isCompleted && !isCurrent && !isStageFailed ? 'border-border text-muted-foreground' : ''}
                    ${isStageFailed ? 'border-red-500 text-red-500' : ''}
                  `}
                >
                  {isCompleted && (stage.status !== 'LIVE' || isLive) && (
                    <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                  )}
                  {isCurrent && !isLive && <Loader2 className="h-3 w-3 animate-spin" />}
                  {isStageFailed && <XCircle className="h-3 w-3" />}
                  {!isCompleted && !isCurrent && !isStageFailed && (
                    <div className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                  )}
                </div>
                <div>
                  <p
                    className={`font-medium ${
                      isCurrent
                        ? 'text-foreground'
                        : isStageFailed
                        ? 'text-red-500'
                        : isCompleted
                        ? 'text-foreground'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {stage.label}
                  </p>
                  {isCurrent && !isLive && (
                    <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                      <Loader2 className="h-2.5 w-2.5 animate-spin" /> In progress...
                    </p>
                  )}
                  {isStageFailed && (
                    <p className="text-xs text-red-500 mt-1">Failed</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Logs terminal */}
        <div className="md:col-span-2">
          <div className="rounded-xl bg-[#0d0d0d] border border-border overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-[#111111]">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-muted-foreground">
                  Build Logs
                </span>
              </div>
              {!isLive && !isFailed && (
                <span className="flex items-center gap-1.5 text-xs text-amber-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                  Polling...
                </span>
              )}
            </div>
            <div className="p-4 h-[400px] overflow-y-auto font-mono text-sm space-y-1.5">
              {deployment.logs.length === 0 && (
                <p className="text-muted-foreground/50 text-xs">Waiting for logs...</p>
              )}
              {deployment.logs.map((log, i) => (
                <motion.div
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  key={i}
                  className={`leading-relaxed ${
                    log.includes('[Error]') || log.includes('error')
                      ? 'text-red-400'
                      : log.includes('live') || log.includes('success')
                      ? 'text-emerald-400'
                      : 'text-gray-300'
                  }`}
                >
                  {log}
                </motion.div>
              ))}
              <div ref={logsEndRef} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
